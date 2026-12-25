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
import { pluginName, readFinalConfig, readOwnConfig, readPluginEffects } from './expo';
import { androidPermissionsOf, findImported, iosPermissionsOf } from './nativeCode';
import { findNativePackages } from './packages';

const SELF = '@elberpg/ex-native-setup';
const MEDIA_PLAYBACK = androidName('FOREGROUND_SERVICE_MEDIA_PLAYBACK');

export interface PermissionReport {
  name: PermissionName;
  /** Android permissions of this group that end up in the app. */
  android: string[];
  /** Android permissions of this group the app removes. */
  removed: string[];
  /** Text iOS shows, if the app has one. */
  iosText?: string;
  /** Libraries (or `app.json`, `Expo template`) that add it. */
  sources: string[];
}

export type Issue =
  | { type: 'ios-text-missing'; level: 'error'; permission: PermissionName; libraries: string[]; missingPlugins: string[] }
  | { type: 'text-not-applied'; level: 'error'; permission: PermissionName; current?: string }
  | { type: 'review'; level: 'warning'; permission: PermissionName; libraries: string[]; removable: boolean; hasText: boolean }
  | { type: 'unused-library'; level: 'warning'; library: string; permissions: PermissionName[] }
  | { type: 'background-audio'; level: 'warning'; libraries: string[] }
  | { type: 'half-background-audio'; level: 'warning'; missing: 'android' | 'ios' }
  | { type: 'play-form'; level: 'info'; permissions: string[] };

export interface ScanResult {
  projectRoot: string;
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
function isDefaultText(text: string): boolean {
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
  const iosSources = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string, source: string) =>
    map.set(key, (map.get(key) ?? new Set()).add(source));

  for (const permission of own.permissions) add(androidSources, androidName(permission), 'app.json');
  for (const permission of active.template) add(androidSources, permission, 'Expo template');
  for (const [name, effect] of active.effects) {
    for (const permission of effect.permissions) add(androidSources, permission, name);
    for (const key of effect.infoPlist) add(iosSources, key, name);
  }
  for (const item of packages) {
    for (const permission of androidPermissionsOf(item.dir)) add(androidSources, permission, item.name);
  }

  // --- Lo que la app termina teniendo ---
  const removed = new Set(final.removed);
  const inApp = new Set([...final.permissions, ...androidSources.keys()].filter(permission => !removed.has(permission)));
  const textOf = (name: PermissionName): string | undefined => {
    const texts = CATALOG[name].ios.map(key => final.infoPlist[key]);
    return texts.find((text): text is string => typeof text === 'string' && text.trim() !== '');
  };

  const permissions: PermissionReport[] = [];
  for (const name of PERMISSION_NAMES) {
    const { android, ios } = CATALOG[name];
    const full = android.map(androidName);
    const sources = new Set<string>();
    for (const permission of full) androidSources.get(permission)?.forEach(source => sources.add(source));
    for (const key of ios) iosSources.get(key)?.forEach(source => sources.add(source));
    const report: PermissionReport = {
      name,
      android: full.filter(permission => inApp.has(permission)),
      removed: full.filter(permission => removed.has(permission)),
      sources: [...sources].filter(source => source !== SELF),
    };
    const iosText = textOf(name);
    if (iosText !== undefined) report.iosText = iosText;
    if (report.android.length || report.removed.length || iosText !== undefined) permissions.push(report);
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
    if (CATALOG[name].ios.length === 0 || textOf(name) !== undefined) continue;
    const missingPlugins = [...inactive.effects]
      .filter(([, effect]) => CATALOG[name].ios.some(key => effect.infoPlist.includes(key)))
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

  // --- Permisos delicados que nadie ha confirmado ---
  const declared = new Set(own.permissions.map(androidName));
  for (const report of permissions) {
    if (!CATALOG[report.name].sensitive) continue;
    const isRemoved = report.removed.length > 0 && report.android.length === 0;
    const isDeclared = report.android.some(permission => declared.has(permission));
    const hasOwnText = report.iosText !== undefined && !isDefaultText(report.iosText);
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
      .filter(report => report.android.length > 0 || report.iosText !== undefined)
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
    permissions,
    other: [...inApp].filter(permission => !catalogNameOf(permission)).sort(),
    backgroundAudio,
    audioCaptureBlocked: final.application['android:allowAudioPlaybackCapture'] === 'false',
    issues,
    unread: active.failed.filter(name => name !== SELF),
    nativeFolders: ['android', 'ios'].filter(folder => fs.existsSync(path.join(projectRoot, folder))),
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
    }
  }
  return {
    ...(remove.length > 0 ? { removePermissions: remove } : {}),
    ...(Object.keys(texts).length > 0 ? { permissionTexts: texts } : {}),
  };
}
