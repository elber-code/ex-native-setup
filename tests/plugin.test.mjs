import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, describe, test } from 'node:test';
import { CAMERA, RECORDER, SELF, createApp, find, issues, removeApps } from './helpers.mjs';

const { scanProject } = createRequire(import.meta.url)('../lib/index.js');

after(removeApps);

describe('opciones aplicadas', { concurrency: 4 }, () => {
  const options = { removePermissions: ['microphone', 'overlay'], permissionTexts: { camera: 'Para tu foto' } };
  const libraries = { 'cam-a': CAMERA, recorder: RECORDER };

  for (const [label, plugins] of [['primero', [[SELF, options], 'cam-a']], ['al final', ['cam-a', [SELF, options]]]]) {
    test(`funcionan con el plugin ${label}`, async () => {
      const root = createApp(`order-${plugins.indexOf('cam-a')}`, { expo: { plugins }, libraries });
      const result = await scanProject(root);
      assert.deepEqual(find(result, 'microphone').android, []);
      assert.ok(find(result, 'microphone').removed.includes('android.permission.RECORD_AUDIO'));
      assert.deepEqual(find(result, 'overlay').android, []);
      assert.equal(find(result, 'camera').iosTexts[0].text, 'Para tu foto');
      assert.deepEqual(issues(result, 'text-not-applied'), []);
    });
  }

  test('avisa si otro plugin cambia el texto', async () => {
    const plugins = [['cam-a', { NSCameraUsageDescription: 'Otro texto' }], [SELF, options]];
    const [issue] = issues(await scanProject(createApp('overwritten', { expo: { plugins }, libraries })), 'text-not-applied');
    assert.equal(issue.current, 'Otro texto');
  });

  test('audio en segundo plano y bloqueo de captura', async () => {
    const plugins = [[SELF, { backgroundAudio: true, blockAudioCapture: true }]];
    const result = await scanProject(createApp('audio', { expo: { plugins } }));
    assert.equal(result.backgroundAudio.android && result.backgroundAudio.ios, true);
    assert.equal(result.audioCaptureBlocked, true);
    assert.deepEqual(issues(result, 'background-audio'), []);
  });

  test('avisa si el audio en segundo plano solo está en una plataforma', async () => {
    const root = createApp('half', { expo: { ios: { infoPlist: { UIBackgroundModes: ['audio'] } } } });
    assert.equal(issues(await scanProject(root), 'half-background-audio')[0].missing, 'android');
  });

  for (const [label, bad, message] of [
    ['un permiso mal escrito', { removePermissions: ['microfono'] }, /Unknown permission "microfono"/],
    ['quitar algo que Android no tiene', { removePermissions: ['speech'] }, /has no Android permission/],
    ['un texto vacío', { permissionTexts: { camera: ' ' } }, /is empty/],
    ['una opción mal escrita', { backgroundaudio: true }, /Unknown option "backgroundaudio"/],
    ['pedir y quitar lo mismo', { backgroundAudio: true, removePermissions: ['WAKE_LOCK'] }, /but removePermissions removes it/],
  ]) {
    test(`detiene el build con ${label}`, () => {
      const plugin = createRequire(import.meta.url)('../app.plugin.js');
      assert.throws(() => plugin({ name: 'x', slug: 'x' }, bad), message);
    });
  }
});
