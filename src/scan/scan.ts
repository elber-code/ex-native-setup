import fs from 'node:fs';
import path from 'node:path';
import {
  CATALOG,
  PERMISSION_NAMES,
  androidName,
  catalogNameOf,
  isPlayForm,
  type PermissionName,
} from '../catalog';
import { INLINE_PLUGIN, pluginName, readFinalConfig, readOwnConfig, readPluginEffects } from './expo';
import { androidPermissionsOf, findImported, iosPermissionsOf } from './nativeCode';
import { findNativePackages } from './packages';

export const SELF = '@elberpg/ex-native-setup';
const MEDIA_PLAYBACK = androidName('FOREGROUND_SERVICE_MEDIA_PLAYBACK');

/** A text iOS shows, and where it comes from. */
export interface IosText {
  /** Info.plist keys with this text. */
  keys: string[];
  /** The text the app ends up with. */
  text: string;
  /** Who wrote it: libraries, `app.json` or this plugin. */
  from: string[];
  /** Texts others wanted for the same permission, which are not used. */
  replaced: { text: string; from: string[] }[];
  /** Texts of `locales`, by language. They replace `text` in that language. */
  translations: Record<string, string>;
}

export interface PermissionReport {
  name: PermissionName;
  /** Android permissions of this group that end up in the app. */
  android: string[];
  /** Android permissions of this group the app removes. */
  removed: string[];
  /** Texts iOS shows. Usually one; empty if the app has none. */
  iosTexts: IosText[];
  /** Libraries (or `app.json`, `Expo template`) that add it. */
  sources: string[];
}

export type Issue =
  | { type: 'ios-text-missing'; level: 'error'; permission: PermissionName; libraries: string[]; missingPlugins: string[] }
  | { type: 'text-not-applied'; level: 'error'; permission: PermissionName; current?: string }
  | { type: 'text-conflict'; level: 'warning'; permission: PermissionName; text: string; from: string[]; replaced: IosText['replaced'] }
  | { type: 'duplicate-plugin'; level: 'warning'; library: string; count: number }
  | { type: 'declared-and-removed'; level: 'warning'; permissions: string[] }
  | { type: 'review'; level: 'warning'; permission: PermissionName; libraries: string[]; removable: boolean; hasText: boolean }
  | { type: 'unused-library'; level: 'warning'; library: string; permissions: PermissionName[] }
  | { type: 'background-audio'; level: 'warning'; libraries: string[] }
  | { type: 'half-background-audio'; level: 'warning'; missing: 'android' | 'ios' }
  | { type: 'play-form'; level: 'info'; permissions: string[] };

export interface ScanResult {
  projectRoot: string;
  /** The app already lists this plugin. */
  configured: boolean;
  permissions: PermissionReport[];
  /** Other Android permissions, such as INTERNET. */
  other: string[];
  backgroundAudio: { android: boolean; ios: boolean; libraries: string[] };
  audioCaptureBlocked: boolean;
  issues: Issue[];
  /** Libraries whose config plugin could not run, so their part may be missing. */
  unread: string[];
  /** The project has its own android/ or ios/ folder, and Expo reads its values from there. */
  nativeFolders: string[];
}

/** The text Expo libraries bring, the same for every app. */
export function isDefaultText(text: string): boolean {
  return /^Allow \$\(PRODUCT_NAME\)/.test(text);
}

/** Scans an Expo project. Reads only: it does not change any file. */
export async function scanProject(root: string): Promise<ScanResult> {
  const projectRoot = path.resolve(root);
  const packages = findNativePackages(projectRoot).filter(item => item.name !== SELF);
  const own = readOwnConfig(projectRoot);
  const final = await readFinalConfig(projectRoot);

  const listed = new Set(own.plugins.map(pluginName));
  // Plugins de app.json, más los que Expo aplica solo por estar instalados.
  const automatic = packages.filter(item => item.hasPlugin && !listed.has(item.name) && final.applied.includes(item.name));
  // Instalados con plugin, pero sin aplicar: se corren para saber qué les falta.
  const idle = packages.filter(item => item.hasPlugin && !listed.has(item.name) && !final.applied.includes(item.name));

  const active = await readPluginEffects(projectRoot, [...own.plugins, ...automatic.map(item => item.name)]);
  const inactive = await readPluginEffects(projectRoot, idle.map(item => item.name));

  // --- Quién agrega cada permiso ---
  const androidSources = new Map<string, Set<string>>();
  const iosTexts = new Map<string, { text: string; source: string }[]>();
  const add = (map: Map<string, Set<string>>, key: string, source: string) =>
    map.set(key, (map.get(key) ?? new Set()).add(source));
  const addText = (key: string, text: unknown, source: string) => {
    if (typeof text === 'string') iosTexts.set(key, [...(iosTexts.get(key) ?? []), { text, source }]);
  };

  for (const permission of own.permissions) add(androidSources, androidName(permission), 'app.json');
  for (const [key, text] of Object.entries(own.infoPlist)) addText(key, text, 'app.json');
  for (const permission of active.template) add(androidSources, permission, 'Expo template');
  for (const [name, effect] of active.effects) {
    for (const permission of effect.permissions) add(androidSources, permission, name);
    for (const [key, text] of Object.entries(effect.texts)) addText(key, text, name);
  }
  for (const item of packages) {
    for (const permission of androidPermissionsOf(item.dir)) add(androidSources, permission, item.name);
  }

  // --- Lo que la app termina teniendo ---
  const removed = new Set(final.removed);
  const inApp = new Set([...final.permissions, ...androidSources.keys()].filter(permission => !removed.has(permission)));
  const nativeFolders = ['android', 'ios'].filter(folder => fs.existsSync(path.join(projectRoot, folder)));
  const textsOf = (name: PermissionName): IosText[] => {
    const result: IosText[] = [];
    for (const key of CATALOG[name].ios) {
      const text = final.infoPlist[key];
      if (typeof text !== 'string' || text.trim() === '') continue;
      const from: string[] = [];
      const replaced: IosText['replaced'] = [];
      for (const wanted of iosTexts.get(key) ?? []) {
        const same = replaced.find(item => item.text === wanted.text);
        if (wanted.text === text) from.push(wanted.source);
        else if (same) same.from.push(wanted.source);
        else replaced.push({ text: wanted.text, from: [wanted.source] });
      }
      // Nadie lo pone ahora: quedó escrito en la carpeta nativa.
      if (from.length === 0 && nativeFolders.includes('ios')) from.push('ios/');
      const translations = Object.fromEntries(
        Object.entries(own.translations).flatMap(([language, texts]) =>
          typeof texts[key] === 'string' ? [[language, texts[key]]] : [],
        ),
      );
      const entry = { text, from, replaced, translations };
      const twin = result.find(({ keys, ...rest }) => JSON.stringify(rest) === JSON.stringify(entry));
      if (twin) twin.keys.push(key);
      else result.push({ keys: [key], ...entry });
    }
    return result;
  };

  const permissions: PermissionReport[] = [];
  for (const name of PERMISSION_NAMES) {
    const { android, ios } = CATALOG[name];
    const full = android.map(androidName);
    const sources = new Set<string>();
    for (const permission of full) androidSources.get(permission)?.forEach(source => sources.add(source));
    for (const key of ios) iosTexts.get(key)?.forEach(({ source }) => sources.add(source));
    const report: PermissionReport = {
      name,
      android: full.filter(permission => inApp.has(permission)),
      removed: full.filter(permission => removed.has(permission)),
      iosTexts: textsOf(name),
      sources: [...sources].filter(source => source !== SELF),
    };
    if (report.android.length || report.removed.length || report.iosTexts.length) permissions.push(report);
  }

  const issues: Issue[] = [];
  const ownOptions = (() => {
    const item = own.plugins.find(plugin => pluginName(plugin) === SELF);
    return (Array.isArray(item) ? item[1] : undefined) as
      | { permissionTexts?: Partial<Record<PermissionName, string>>; backgroundAudio?: boolean }
      | undefined;
  })();

  // --- Textos de iPhone que faltan ---
  for (const name of PERMISSION_NAMES) {
    if (CATALOG[name].ios.length === 0 || textsOf(name).length > 0) continue;
    const missingPlugins = [...inactive.effects]
      .filter(([, effect]) => CATALOG[name].ios.some(key => key in effect.texts))
      .map(([library]) => library);
    const fromCode = packages
      .filter(item => !item.hasPlugin && iosPermissionsOf(item.dir).includes(name))
      .map(item => item.name);
    const libraries = [...new Set([...missingPlugins, ...fromCode])];
    if (libraries.length > 0) {
      issues.push({ type: 'ios-text-missing', level: 'error', permission: name, libraries, missingPlugins });
    }
  }

  // --- Textos pedidos que otro plugin cambió ---
  for (const [name, text] of Object.entries(ownOptions?.permissionTexts ?? {}) as [PermissionName, string][]) {
    const current = CATALOG[name]?.ios.map(key => final.infoPlist[key]).find(value => value !== text);
    if (CATALOG[name] && CATALOG[name].ios.some(key => final.infoPlist[key] !== text)) {
      issues.push({
        type: 'text-not-applied',
        level: 'error',
        permission: name,
        ...(typeof current === 'string' ? { current } : {}),
      });
    }
  }

  // --- Cosas que se enciman ---
  for (const report of permissions) {
    for (const { text, from, replaced } of report.iosTexts) {
      // Perder un texto de fábrica no importa; perder uno escrito para la app, sí.
      // Si el que queda es de permissionTexts, ya se eligió: solo avisa del que sobra en app.json.
      const lost = replaced
        .map(item => ({ ...item, from: item.from.filter(source => (from.includes(SELF) ? source === 'app.json' : source !== SELF)) }))
        .filter(item => item.from.length > 0 && !isDefaultText(item.text));
      if (lost.length > 0) {
        issues.push({ type: 'text-conflict', level: 'warning', permission: report.name, text, from, replaced: lost });
      }
    }
  }
  for (const library of listed) {
    const count = own.plugins.filter(plugin => pluginName(plugin) === library).length;
    if (count > 1 && library !== INLINE_PLUGIN) issues.push({ type: 'duplicate-plugin', level: 'warning', library, count });
  }
  const declared = new Set(own.permissions.map(androidName));
  const contradictory = [...declared].filter(permission => removed.has(permission));
  if (contradictory.length > 0) issues.push({ type: 'declared-and-removed', level: 'warning', permissions: contradictory });

  // --- Permisos delicados que nadie ha confirmado ---
  for (const report of permissions) {
    if (!CATALOG[report.name].sensitive) continue;
    const isRemoved = report.removed.length > 0 && report.android.length === 0;
    const isDeclared = report.android.some(permission => declared.has(permission));
    const hasOwnText = report.iosTexts.length > 0 && !report.iosTexts.some(item => isDefaultText(item.text));
    if (isRemoved || isDeclared || hasOwnText) continue;
    if (report.sources.length === 0) continue;
    issues.push({
      type: 'review',
      level: 'warning',
      permission: report.name,
      libraries: report.sources,
      removable: report.android.length > 0,
      hasText: CATALOG[report.name].ios.length > 0,
    });
  }

  // --- Librerías que agregan permisos y la app no importa ---
  const direct = packages.filter(item => item.direct);
  const imported = findImported(projectRoot, direct.map(item => item.name));
  for (const item of direct) {
    if (imported.has(item.name)) continue;
    const added = permissions
      .filter(report => CATALOG[report.name].sensitive && report.sources.includes(item.name))
      .filter(report => report.android.length > 0 || report.iosTexts.length > 0)
      .map(report => report.name);
    if (added.length > 0) issues.push({ type: 'unused-library', level: 'warning', library: item.name, permissions: added });
  }

  // --- Audio en segundo plano ---
  const modes = final.infoPlist.UIBackgroundModes;
  const backgroundAudio = {
    android: inApp.has(MEDIA_PLAYBACK),
    ios: Array.isArray(modes) && modes.includes('audio'),
    libraries: [...active.effects]
      .filter(([name, effect]) => name !== SELF && (effect.backgroundAudio || effect.permissions.includes(MEDIA_PLAYBACK)))
      .map(([name]) => name),
  };
  if (backgroundAudio.android !== backgroundAudio.ios) {
    issues.push({ type: 'half-background-audio', level: 'warning', missing: backgroundAudio.ios ? 'android' : 'ios' });
  } else if (backgroundAudio.ios && !ownOptions?.backgroundAudio && backgroundAudio.libraries.length > 0) {
    issues.push({ type: 'background-audio', level: 'warning', libraries: backgroundAudio.libraries });
  }

  const forms = [...inApp].filter(isPlayForm).sort();
  if (forms.length > 0) issues.push({ type: 'play-form', level: 'info', permissions: forms });

  return {
    projectRoot,
    configured: listed.has(SELF),
    permissions,
    other: [...inApp].filter(permission => !catalogNameOf(permission)).sort(),
    backgroundAudio,
    audioCaptureBlocked: final.application['android:allowAudioPlaybackCapture'] === 'false',
    issues,
    unread: active.failed.filter(name => name !== SELF),
    nativeFolders,
  };
}

/** Options to start from: what looks unused is removed, the rest gets a text to fill in. */
export function suggestOptions(result: ScanResult): {
  removePermissions?: PermissionName[];
  permissionTexts?: Partial<Record<PermissionName, string>>;
} {
  const unused = new Set(result.issues.flatMap(issue => (issue.type === 'unused-library' ? [issue.library] : [])));
  const remove: PermissionName[] = [];
  const texts: Partial<Record<PermissionName, string>> = {};
  for (const issue of result.issues) {
    if (issue.type === 'review') {
      const nobodyUsesIt = issue.libraries.every(library => unused.has(library) || library === 'Expo template');
      if (nobodyUsesIt && issue.removable) remove.push(issue.permission);
      else if (issue.hasText && !nobodyUsesIt) texts[issue.permission] = '…';
    } else if (issue.type === 'ios-text-missing') {
      texts[issue.permission] = '…';
    } else if (issue.type === 'text-conflict' && !issue.from.includes(SELF)) {
      texts[issue.permission] = issue.text;
    }
  }
  return {
    ...(remove.length > 0 ? { removePermissions: remove } : {}),
    ...(Object.keys(texts).length > 0 ? { permissionTexts: texts } : {}),
  };
}
