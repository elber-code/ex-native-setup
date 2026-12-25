import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, describe, test } from 'node:test';
import { CAMERA, RECORDER, SELF, createApp, find, issues, removeApps, writeIn } from './helpers.mjs';

const { formatReport, scanProject, suggestOptions } = createRequire(import.meta.url)('../lib/index.js');

const DEFAULT_TEXT = CAMERA.plugin.ios.NSCameraUsageDescription;

after(removeApps);

describe('escaneo', { concurrency: 4 }, () => {
  test('dice qué librerías agregan cada permiso, por plugin y por manifest', async () => {
    const root = createApp('sources', {
      expo: { plugins: ['cam-a', 'cam-b'] },
      libraries: { 'cam-a': CAMERA, 'cam-b': CAMERA, recorder: RECORDER },
    });
    const result = await scanProject(root);
    assert.deepEqual(find(result, 'camera').sources, ['cam-a', 'cam-b']);
    assert.deepEqual(find(result, 'microphone').sources, ['recorder']);
    assert.equal(find(result, 'contacts'), undefined, 'un permiso comentado no cuenta');
    assert.deepEqual(issues(result, 'review').find(issue => issue.permission === 'camera').libraries, ['cam-a', 'cam-b']);
  });

  test('encuentra permisos de librerías que trae otra librería', async () => {
    const root = createApp('nested', {
      libraries: { wrapper: { dependencies: ['recorder'] }, recorder: RECORDER },
      direct: ['wrapper'],
    });
    assert.deepEqual(find(await scanProject(root), 'microphone').sources, ['recorder']);
  });

  test('avisa si una librería instalada no tiene su plugin en app.json', async () => {
    const root = createApp('idle', { libraries: { 'cam-a': CAMERA } });
    const [issue] = issues(await scanProject(root), 'ios-text-missing');
    assert.equal(issue.permission, 'camera');
    assert.deepEqual(issue.missingPlugins, ['cam-a']);
  });

  test('avisa si el código de iPhone pide un permiso sin texto, y el texto lo arregla', async () => {
    const libraries = {
      geo: { swift: 'let manager = CLLocationManager()' },
      quiet: { swift: '// CNContactStore\n/* PHPhotoLibrary */' },
    };
    const before = await scanProject(createApp('swift', { libraries }));
    assert.deepEqual(issues(before, 'ios-text-missing').map(issue => issue.permission), ['location']);

    const plugins = [[SELF, { permissionTexts: { location: 'Para mostrarte tiendas cercanas' } }]];
    const after = await scanProject(createApp('swift-fixed', { libraries, expo: { plugins } }));
    assert.deepEqual(issues(after, 'ios-text-missing'), []);
    assert.equal(find(after, 'location').iosTexts[0].text, 'Para mostrarte tiendas cercanas');
  });

  test('un texto propio cuenta como permiso revisado', async () => {
    const root = createApp('reviewed', {
      expo: { plugins: [[SELF, { permissionTexts: { camera: 'Para tu foto de perfil' } }], 'cam-a'] },
      libraries: { 'cam-a': CAMERA },
      code: `import Camera from 'cam-a';`,
    });
    const result = await scanProject(root);
    assert.equal(issues(result, 'review').some(issue => issue.permission === 'camera'), false);
    assert.deepEqual(issues(result, 'unused-library'), []);
  });

  test('avisa si la app no importa una librería, y sugiere quitar lo que agrega', async () => {
    const libraries = { 'cam-a': CAMERA, recorder: RECORDER };
    const root = createApp('unused', { expo: { plugins: ['cam-a'] }, libraries, code: `require('cam-a/web')` });
    const result = await scanProject(root);
    assert.deepEqual(issues(result, 'unused-library').map(issue => issue.library), ['recorder']);
    const suggestion = suggestOptions(result);
    assert.ok(suggestion.removePermissions.includes('microphone'));
    assert.ok('camera' in suggestion.permissionTexts);
  });

  test('dice qué texto queda, quién lo puso, a cuáles reemplaza y sus traducciones', async () => {
    const plugins = ['cam-a', 'cam-b', [SELF, { permissionTexts: { camera: 'Para tu foto' } }]];
    const root = createApp('texts', {
      expo: { plugins, locales: { en: './en.json', fr: { ios: { NSCameraUsageDescription: 'Pour ta photo' } }, de: './nada.json' } },
      libraries: { 'cam-a': CAMERA, 'cam-b': CAMERA },
    });
    writeIn(root, 'en.json', { NSCameraUsageDescription: 'For your photo' });
    const result = await scanProject(root);
    assert.deepEqual(find(result, 'camera').iosTexts, [{
      keys: ['NSCameraUsageDescription'],
      text: 'Para tu foto',
      from: [SELF],
      replaced: [{ text: DEFAULT_TEXT, from: ['cam-a', 'cam-b'] }],
      translations: { en: 'For your photo', fr: 'Pour ta photo' },
    }]);
    assert.deepEqual(issues(result, 'text-conflict'), [], 'reemplazar un texto de fábrica no es un problema');
    const report = formatReport(result, { lang: 'es', width: 300 });
    assert.match(report, /agrega esto a las opciones de @elberpg\/ex-native-setup/);
    assert.match(report, /Cámara +«Para tu foto»\n +de permissionTexts, en lugar de «Allow .*» \(cam-a y cam-b\)\n +en: «For your photo»/);
  });

  test('avisa si dos librerías ponen textos distintos y dice cuál queda', async () => {
    const libraries = { 'cam-a': CAMERA, 'cam-b': CAMERA };
    const both = [['cam-a', { NSCameraUsageDescription: 'Para A' }], ['cam-b', { NSCameraUsageDescription: 'Para B' }]];
    const result = await scanProject(createApp('conflict', { expo: { plugins: both }, libraries }));
    const [issue] = issues(result, 'text-conflict');
    const [{ text }] = find(result, 'camera').iosTexts;
    assert.equal(issue.text, text);
    assert.deepEqual([text, issue.replaced[0].text].sort(), ['Para A', 'Para B']);
    assert.notDeepEqual(issue.from, issue.replaced[0].from);
    assert.equal(suggestOptions(result).permissionTexts.camera, text);
    assert.match(formatReport(result, { lang: 'es' }), /"@elberpg\/ex-native-setup",/);

    const chosen = [[SELF, { permissionTexts: { camera: 'Uno' } }], ...both];
    const fixed = await scanProject(createApp('conflict-fixed', { expo: { plugins: chosen }, libraries }));
    assert.equal(find(fixed, 'camera').iosTexts[0].text, 'Uno');
    assert.deepEqual(issues(fixed, 'text-conflict'), []);
  });

  test('avisa si el texto también está en app.json', async () => {
    const root = createApp('conflict-app', {
      expo: {
        ios: { infoPlist: { NSCameraUsageDescription: 'El viejo' } },
        plugins: [[SELF, { permissionTexts: { camera: 'El nuevo' } }]],
      },
    });
    const [issue] = issues(await scanProject(root), 'text-conflict');
    assert.equal(issue.text, 'El nuevo');
    assert.match(formatReport(await scanProject(root), { lang: 'es', width: 300 }), /Borra el de app\.json/);
    assert.deepEqual(issue.replaced, [{ text: 'El viejo', from: ['app.json'] }]);
  });

  test('avisa si un plugin está repetido, y usa el primero como Expo', async () => {
    const plugins = [['cam-a', { NSCameraUsageDescription: 'Primero' }], ['cam-a', { NSCameraUsageDescription: 'Segundo' }]];
    const root = createApp('duplicate', { expo: { plugins }, libraries: { 'cam-a': CAMERA } });
    writeIn(root, 'node_modules/cam-a/app.plugin.js', `
      const { IOSConfig, createRunOncePlugin } = require('expo/config-plugins');
      module.exports = createRunOncePlugin(
        (config, options) => IOSConfig.Permissions.createPermissionsPlugin(require('./effects.json').ios)(config, options || {}), 'cam-a', '1.0.0');`);
    const result = await scanProject(root);
    assert.deepEqual(issues(result, 'duplicate-plugin').map(({ library, count }) => [library, count]), [['cam-a', 2]]);
    assert.equal(find(result, 'camera').iosTexts[0].text, 'Primero');
    assert.deepEqual(find(result, 'camera').iosTexts[0].from, ['cam-a']);
  });

  test('avisa si un permiso se pide y se quita a la vez', async () => {
    const root = createApp('contradiction', {
      expo: { android: { permissions: ['CAMERA'] }, plugins: [[SELF, { removePermissions: ['camera'] }]] },
    });
    const result = await scanProject(root);
    assert.deepEqual(issues(result, 'declared-and-removed')[0].permissions, ['android.permission.CAMERA']);
    assert.deepEqual(find(result, 'camera').android, []);
  });

  test('una carpeta android/ ya generada no esconde quién agrega qué', async () => {
    const root = createApp('generated', { expo: { plugins: ['cam-a'] }, libraries: { 'cam-a': CAMERA } });
    writeIn(root, 'android/app/src/main/AndroidManifest.xml', `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
      <uses-permission android:name="android.permission.CAMERA"/>
      <application android:name=".MainApplication"><activity android:name=".MainActivity"/></application></manifest>`);
    writeIn(root, 'android/app/src/main/java/com/x/MainActivity.kt', 'package com.x\nclass MainActivity');
    writeIn(root, 'android/app/build.gradle', 'android { namespace "com.x" }');
    const result = await scanProject(root);
    assert.deepEqual(find(result, 'camera').sources, ['cam-a']);
    assert.deepEqual(result.nativeFolders, ['android']);
  });

  test('un plugin que falla no detiene el escaneo', async () => {
    const root = createApp('broken', { libraries: { odd: CAMERA } });
    writeIn(root, 'node_modules/odd/app.plugin.js', `throw new Error('no');`);
    await assert.doesNotReject(scanProject(root));
  });
});
