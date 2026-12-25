import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

type ConfigPlugins = typeof import('expo/config-plugins');
type ExpoConfigModule = typeof import('expo/config');
type Config = ReturnType<ExpoConfigModule['getConfig']>['exp'];
export type PluginItem = NonNullable<Config['plugins']>[number];

/** The native values an Expo project ends up with. */
export interface NativeConfig {
  permissions: string[];
  removed: string[];
  application: Record<string, string>;
  infoPlist: Record<string, unknown>;
}

interface ModResults {
  android?: {
    manifest?: {
      manifest?: {
        'uses-permission'?: { $: Record<string, string> }[];
        application?: { $: Record<string, string> }[];
      };
    };
  };
  ios?: { infoPlist?: Record<string, unknown> };
}

function toNativeConfig(results: ModResults | undefined): NativeConfig {
  const manifest = results?.android?.manifest?.manifest;
  const entries = manifest?.['uses-permission'] ?? [];
  const isRemoved = (entry: { $: Record<string, string> }) => entry.$['tools:node'] === 'remove';
  const names = (list: typeof entries) => list.map(entry => entry.$['android:name']).filter(name => name !== undefined);
  return {
    permissions: names(entries.filter(entry => !isRemoved(entry))),
    removed: names(entries.filter(isRemoved)),
    application: manifest?.application?.[0]?.$ ?? {},
    infoPlist: results?.ios?.infoPlist ?? {},
  };
}

/** Finds a file of the Expo installed in the app, not of any other copy. */
function resolveFromApp(projectRoot: string, request: string): string {
  try {
    return require.resolve(request, { paths: [projectRoot] });
  } catch {
    throw new Error(`Expo is not installed in ${projectRoot}. Run this inside an Expo project, after installing its packages.`);
  }
}

/** Asks Expo itself for the final configuration. Nothing is written. */
export async function readFinalConfig(projectRoot: string): Promise<NativeConfig & { applied: string[] }> {
  const cli = resolveFromApp(projectRoot, 'expo/bin/cli');
  try {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [cli, 'config', '--type', 'introspect', '--json'],
      { cwd: projectRoot, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, EXPO_NO_TELEMETRY: '1' } },
    );
    const internal = JSON.parse(stdout.slice(stdout.indexOf('{')))._internal as {
      modResults?: ModResults;
      pluginHistory?: Record<string, { version: string }>;
    };
    const history = Object.entries(internal.pluginHistory ?? {});
    return {
      ...toNativeConfig(internal.modResults),
      applied: history.filter(([, entry]) => entry.version !== 'UNVERSIONED').map(([name]) => name),
    };
  } catch (error) {
    const detail = (error as { stderr?: string }).stderr?.trim() || (error as Error).message;
    throw new Error(`Expo could not read the app config:\n${detail}`);
  }
}

/** The app config as it is written, before any plugin runs. */
export function readOwnConfig(projectRoot: string): {
  plugins: PluginItem[];
  permissions: string[];
  infoPlist: Record<string, unknown>;
  /** Texts of `locales` by language, which replace the ones in Info.plist. */
  translations: Record<string, Record<string, unknown>>;
} {
  const { getConfig } = require(resolveFromApp(projectRoot, 'expo/config')) as ExpoConfigModule;
  // Con skipPlugins Expo quita la lista de plugins, y sin él los plugins ya
  // agregaron sus permisos: hacen falta las dos lecturas.
  const { exp } = getConfig(projectRoot, { skipSDKVersionRequirement: true });
  const { exp: written } = getConfig(projectRoot, { skipPlugins: true, skipSDKVersionRequirement: true });
  return {
    plugins: exp.plugins ?? [],
    permissions: written.android?.permissions ?? [],
    infoPlist: written.ios?.infoPlist ?? {},
    translations: readTranslations(projectRoot, written.locales ?? {}),
  };
}

function readTranslations(projectRoot: string, locales: Record<string, unknown>): Record<string, Record<string, unknown>> {
  const result: Record<string, Record<string, unknown>> = {};
  for (const [language, value] of Object.entries(locales)) {
    try {
      const content = typeof value === 'string'
        ? JSON.parse(fs.readFileSync(path.join(projectRoot, value), 'utf8'))
        : value;
      result[language] = { ...content, ...content.ios };
    } catch {
      // Expo ya avisa en el prebuild cuando no puede leer un archivo de idioma.
    }
  }
  return result;
}

/** Plugins written as functions in `app.config.js` have no name. */
export const INLINE_PLUGIN = 'app.config';

export function pluginName(item: PluginItem): string {
  const name = Array.isArray(item) ? item[0] : item;
  return typeof name === 'string' ? name : INLINE_PLUGIN;
}

export interface PluginEffect {
  permissions: string[];
  /** Info.plist texts, by key. */
  texts: Record<string, string>;
  backgroundAudio: boolean;
}

/**
 * Runs each plugin alone, in memory, and compares with an empty app.
 * That tells what every plugin adds, with the options this app gives it.
 */
export async function readPluginEffects(
  projectRoot: string,
  items: PluginItem[],
): Promise<{ template: string[]; effects: Map<string, PluginEffect>; failed: string[] }> {
  const plugins = require(resolveFromApp(projectRoot, 'expo/config-plugins')) as ConfigPlugins;
  // Carpeta vacía: si se usara la del proyecto, Expo leería android/ e ios/ ya
  // generadas y parecería que ningún plugin agrega nada.
  const emptyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ex-native-setup-'));

  const run = async (item?: PluginItem): Promise<NativeConfig> => {
    let config = {
      name: 'scan',
      slug: 'scan',
      ios: { bundleIdentifier: 'com.example.scan' },
      android: { package: 'com.example.scan' },
      _internal: { projectRoot },
    } as Config;
    if (item !== undefined) {
      const [plugin, props] = (Array.isArray(item) ? item : [item]) as [string, unknown];
      config = plugins.withStaticPlugin(config, { plugin: [plugin, props], projectRoot } as never);
    }
    config = plugins.withAndroidManifest(config, mod => mod);
    config = plugins.withInfoPlist(config, mod => mod);
    const result = await plugins.compileModsAsync(config as never, {
      projectRoot: emptyRoot,
      platforms: ['android', 'ios'],
      introspect: true,
      assertMissingModProviders: false,
    });
    return toNativeConfig((result as { _internal?: { modResults?: ModResults } })._internal?.modResults);
  };

  try {
    const base = await run();
    const effects = new Map<string, PluginEffect>();
    const failed: string[] = [];
    for (const item of items) {
      const name = pluginName(item);
      // Si un plugin está repetido, Expo solo aplica el primero.
      if (effects.has(name) && name !== INLINE_PLUGIN) continue;
      try {
        const { permissions, infoPlist } = await run(item);
        const previous = effects.get(name);
        const modes = infoPlist.UIBackgroundModes;
        effects.set(name, {
          permissions: [
            ...(previous?.permissions ?? []),
            ...permissions.filter(permission => !base.permissions.includes(permission)),
          ],
          texts: {
            ...previous?.texts,
            ...Object.fromEntries(
              Object.entries(infoPlist).filter(
                (entry): entry is [string, string] => typeof entry[1] === 'string' && !(entry[0] in base.infoPlist),
              ),
            ),
          },
          backgroundAudio: previous?.backgroundAudio || (Array.isArray(modes) && modes.includes('audio')),
        });
      } catch {
        failed.push(name);
      }
    }
    return { template: base.permissions, effects, failed };
  } finally {
    fs.rmSync(emptyRoot, { recursive: true, force: true });
  }
}
