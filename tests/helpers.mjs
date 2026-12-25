import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const libraryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Cada archivo de pruebas usa su carpeta: corren al mismo tiempo.
const fixturesRoot = path.join(libraryRoot, 'tests', '.tmp', String(process.pid));
export const SELF = '@elberpg/ex-native-setup';

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
}

const PLUGIN = `
const { AndroidConfig, IOSConfig } = require('expo/config-plugins');
module.exports = (config, options) => {
  const { android = [], ios = {} } = require('./effects.json');
  IOSConfig.Permissions.createPermissionsPlugin(ios)(config, options || {});
  return AndroidConfig.Permissions.withPermissions(config, android);
};
`;

/**
 * Crea una app de prueba dentro de la librería, para que encuentre el expo instalado aquí.
 * libraries: { nombre: { plugin: {android, ios}, manifest: xml, swift: código, dependencies: [] } }
 */
export function createApp(name, { expo = {}, libraries = {}, direct = Object.keys(libraries), code = '' } = {}) {
  const root = path.join(fixturesRoot, name);
  fs.rmSync(root, { recursive: true, force: true });
  const dependencies = Object.fromEntries(['expo', ...direct].map(item => [item, '*']));
  write(path.join(root, 'package.json'), { name, version: '1.0.0', dependencies });
  write(path.join(root, 'app.json'), { expo: { name, slug: name, ...expo } });
  write(path.join(root, 'App.js'), code);

  for (const [library, { plugin, manifest, swift, dependencies: own = [] }] of Object.entries(libraries)) {
    const dir = path.join(root, 'node_modules', library);
    write(path.join(dir, 'package.json'), {
      name: library,
      version: '1.0.0',
      dependencies: Object.fromEntries(own.map(item => [item, '*'])),
    });
    if (plugin) {
      write(path.join(dir, 'app.plugin.js'), PLUGIN);
      write(path.join(dir, 'effects.json'), plugin);
    }
    if (manifest) write(path.join(dir, 'android/src/main/AndroidManifest.xml'), manifest);
    if (swift) write(path.join(dir, 'ios/Module.swift'), swift);
  }
  fs.mkdirSync(path.join(root, 'node_modules/@elberpg'), { recursive: true });
  fs.symlinkSync(libraryRoot, path.join(root, 'node_modules', SELF));
  return root;
}

export function writeIn(root, file, content) {
  write(path.join(root, file), content);
}

export function removeApps() {
  fs.rmSync(fixturesRoot, { recursive: true, force: true });
}

export const CAMERA = {
  plugin: {
    android: ['android.permission.CAMERA'],
    ios: { NSCameraUsageDescription: 'Allow $(PRODUCT_NAME) to access your camera' },
  },
};
export const RECORDER = {
  manifest: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <!-- <uses-permission android:name="android.permission.READ_CONTACTS" /> -->
    <uses-permission
      android:name="android.permission.RECORD_AUDIO" />
  </manifest>`,
};
export const find = (result, name) => result.permissions.find(item => item.name === name);
export const issues = (result, type) => result.issues.filter(issue => issue.type === type);
