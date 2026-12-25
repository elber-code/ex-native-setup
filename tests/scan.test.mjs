import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, describe, test } from 'node:test';
import { CAMERA, RECORDER, SELF, createApp, find, issues, removeApps, writeIn } from './helpers.mjs';

const { scanProject, suggestOptions } = createRequire(import.meta.url)('../lib/index.js');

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
    assert.equal(find(after, 'location').iosText, 'Para mostrarte tiendas cercanas');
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
