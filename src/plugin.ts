import {
  AndroidConfig,
  createRunOncePlugin,
  withAndroidManifest,
  withDangerousMod,
  withInfoPlist,
  type ConfigPlugin,
} from 'expo/config-plugins';
import { CATALOG, PERMISSION_NAMES, TEXT_NAMES, androidName, type PermissionName } from './catalog';
import { printPrebuildSummary } from './report';

export interface NativeSetupOptions {
  /** Keeps audio playing in the background: iOS background mode and Android permissions. */
  backgroundAudio?: boolean;
  /** Stops other Android apps from recording the audio your app plays (Android 10+). */
  blockAudioCapture?: boolean;
  /**
   * Android permissions to remove even if a library adds them.
   * Short names (`microphone`) or full ones (`android.permission.RECORD_AUDIO`).
   */
  removePermissions?: (PermissionName | (string & {}))[];
  /** Texts iOS shows when it asks for a permission. */
  permissionTexts?: Partial<Record<PermissionName, string>>;
  /** Prints a short scan during `expo prebuild`. On by default. */
  scan?: boolean;
}

const BACKGROUND_AUDIO = ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'WAKE_LOCK'].map(androidName);

const OPTIONS = ['backgroundAudio', 'blockAudioCapture', 'removePermissions', 'permissionTexts', 'scan'];

/** Turns the names in `removePermissions` into full Android permission names. */
export function toAndroidPermissions(names: string[]): string[] {
  const permissions = names.flatMap(name => {
    if (name in CATALOG) {
      const { android } = CATALOG[name as PermissionName];
      if (android.length > 0) return android.map(androidName);
      throw new Error(`[ex-native-setup] "${name}" has no Android permission, so removePermissions cannot remove it.`);
    }
    // Un nombre mal escrito no debe pasar sin aviso: el permiso seguiría en la app.
    if (name.includes('.') || /^[A-Z][A-Z0-9_]+$/.test(name)) return [androidName(name)];
    const valid = PERMISSION_NAMES.filter(key => CATALOG[key].android.length > 0).join(', ');
    throw new Error(`[ex-native-setup] Unknown permission "${name}" in removePermissions. Use one of: ${valid}; or a full name such as android.permission.CAMERA.`);
  });
  return [...new Set(permissions)];
}

/** Turns `permissionTexts` into Info.plist keys. */
export function toInfoPlistTexts(texts: Record<string, string | undefined>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, text] of Object.entries(texts)) {
    if (text === undefined) continue;
    const keys = TEXT_NAMES.includes(name as PermissionName) ? CATALOG[name as PermissionName].ios : undefined;
    if (!keys) {
      throw new Error(`[ex-native-setup] Unknown permission "${name}" in permissionTexts. Use one of: ${TEXT_NAMES.join(', ')}.`);
    }
    if (typeof text !== 'string' || text.trim() === '') {
      throw new Error(`[ex-native-setup] The text for "${name}" in permissionTexts is empty. iOS needs a reason to show.`);
    }
    for (const key of keys) result[key] = text;
  }
  return result;
}

const withNativeSetup: ConfigPlugin<NativeSetupOptions | void> = (config, options) => {
  const {
    backgroundAudio = false,
    blockAudioCapture = false,
    removePermissions = [],
    permissionTexts = {},
    scan = true,
  } = options ?? {};

  const unknown = Object.keys(options ?? {}).filter(key => !OPTIONS.includes(key));
  if (unknown.length > 0) {
    throw new Error(`[ex-native-setup] Unknown option "${unknown[0]}". Use one of: ${OPTIONS.join(', ')}.`);
  }

  const removed = toAndroidPermissions(removePermissions);
  const texts = toInfoPlistTexts(permissionTexts);

  if (backgroundAudio) {
    const clash = BACKGROUND_AUDIO.find(permission => removed.includes(permission));
    if (clash) {
      throw new Error(`[ex-native-setup] backgroundAudio needs ${clash}, but removePermissions removes it.`);
    }
    config = AndroidConfig.Permissions.withPermissions(config, BACKGROUND_AUDIO);
  }

  if (backgroundAudio || Object.keys(texts).length > 0) {
    // En la configuración fija ganan a los textos de fábrica de otros plugins,
    // sin importar en qué orden estén.
    config.ios = { ...config.ios, infoPlist: { ...config.ios?.infoPlist, ...texts } };
    config = withInfoPlist(config, mod => {
      Object.assign(mod.modResults, texts);
      if (backgroundAudio) {
        const modes = mod.modResults.UIBackgroundModes ?? [];
        if (!modes.includes('audio')) mod.modResults.UIBackgroundModes = [...modes, 'audio'];
      }
      return mod;
    });
  }

  if (removed.length > 0) {
    config = AndroidConfig.Permissions.withBlockedPermissions(config, removed);
  }

  if (blockAudioCapture) {
    config = withAndroidManifest(config, mod => {
      const application = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
      (application.$ as Record<string, string>)['android:allowAudioPlaybackCapture'] = 'false';
      return mod;
    });
  }

  if (scan) {
    // Los mods "dangerous" solo corren en un prebuild de verdad, no en `expo start`.
    for (const platform of ['android', 'ios'] as const) {
      config = withDangerousMod(config, [
        platform,
        async mod => {
          await printPrebuildSummary(mod.modRequest.projectRoot);
          return mod;
        },
      ]);
    }
  }

  return config;
};

export default createRunOncePlugin(withNativeSetup, '@elberpg/ex-native-setup');
