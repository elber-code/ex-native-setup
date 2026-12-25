import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { CAMERA, SELF, createApp, libraryRoot, removeApps } from './helpers.mjs';

const { scanProject, formatReport } = createRequire(import.meta.url)('../lib/index.js');
const cli = path.join(libraryRoot, 'lib', 'cli.js');

after(removeApps);

describe('comando', { concurrency: 3 }, () => {
  const run = (root, ...args) => spawnSync(process.execPath, [cli, root, ...args], { encoding: 'utf8' });

  test('códigos de salida, JSON e idiomas', () => {
    const review = createApp('cli-review', { expo: { plugins: ['cam-a'] }, libraries: { 'cam-a': CAMERA } });
    assert.equal(run(review).status, 0);
    assert.equal(run(review, '--strict').status, 1);
    assert.ok(JSON.parse(run(review, '--json').stdout).permissions.length > 0);
    assert.match(run(review, '--lang', 'es').stdout, /Permisos nativos/);
    const spanish = { encoding: 'utf8', env: { ...process.env, LC_ALL: 'es_MX.UTF-8', LANG: 'es_MX.UTF-8' } };
    assert.match(spawnSync(process.execPath, [cli, review], spanish).stdout, /Native permissions/, 'inglés aunque el sistema esté en español');

    const broken = createApp('cli-error', { libraries: { 'cam-a': CAMERA } });
    assert.equal(run(broken).status, 1);
    assert.equal(run(path.join(broken, 'nada')).status, 2);
  });

  test('explica los errores con claridad', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'no-expo-'));
    fs.writeFileSync(path.join(outside, 'package.json'), '{"name":"x"}');
    const result = run(outside);
    fs.rmSync(outside, { recursive: true });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /^ex-native-setup: Expo is not installed in/);

    const misspelled = createApp('cli-misspelled', { expo: { plugins: [[SELF, { removePermissions: ['fotos'] }]] } });
    assert.match(run(misspelled).stderr, /^ex-native-setup: Unknown permission "fotos"/);
  });

  test('no cambia ningún archivo del proyecto', () => {
    const root = createApp('readonly', { expo: { plugins: ['cam-a'] }, libraries: { 'cam-a': CAMERA } });
    const list = () => execFileSync('find', [root, '-type', 'f', '-newer', path.join(root, 'package.json')], { encoding: 'utf8' }).split('\n').length;
    const before = list();
    run(root);
    assert.equal(list(), before);
  });

  test('sin nada que revisar lo dice', async () => {
    const root = createApp('clean', { expo: { plugins: [[SELF, { removePermissions: ['overlay'] }]] } });
    assert.match(formatReport(await scanProject(root), { lang: 'es' }), /Todo está en orden/);
  });
});
