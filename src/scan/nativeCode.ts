import fs from 'node:fs';
import path from 'node:path';
import type { PermissionName } from '../catalog';
import { androidName } from '../catalog';
import { walk } from './packages';

const SKIP_ANDROID = new Set(['build', 'example', 'node_modules', 'debug', 'test', 'androidTest']);
const SKIP_IOS = new Set(['build', 'Pods', 'example', 'Example', 'node_modules', 'Tests', 'Frameworks']);

/** Permissions written in an AndroidManifest.xml. */
export function readManifestPermissions(xml: string): string[] {
  const clean = xml.replace(/<!--[\s\S]*?-->/g, '');
  const permissions = new Set<string>();
  for (const [tag] of clean.matchAll(/<uses-permission(?:-sdk-23)?\s[^>]*>/g)) {
    const name = /android:name\s*=\s*["']([^"']+)["']/.exec(tag)?.[1];
    if (name && !/tools:node\s*=\s*["']remove/.test(tag)) permissions.add(androidName(name));
  }
  return [...permissions];
}

export function androidPermissionsOf(packageDir: string): string[] {
  const permissions = new Set<string>();
  for (const file of walk(path.join(packageDir, 'android'), SKIP_ANDROID, 6)) {
    if (!file.endsWith(path.join('src', 'main', 'AndroidManifest.xml'))) continue;
    for (const permission of readManifestPermissions(fs.readFileSync(file, 'utf8'))) permissions.add(permission);
  }
  return [...permissions];
}

/** iOS classes that need a text in Info.plist. */
const IOS_APIS: [PermissionName, RegExp][] = [
  ['camera', /\bAVCaptureDevice\b|\bUIImagePickerControllerSourceTypeCamera\b/],
  ['microphone', /\brequestRecordPermission\b|\bAVAudioRecorder\b|\bAVMediaTypeAudio\b/],
  ['photos', /\bPHPhotoLibrary\b/],
  ['location', /\bCLLocationManager\b/],
  ['contacts', /\bCNContactStore\b/],
  ['calendar', /\bEKEventStore\b/],
  ['motion', /\bCMMotionActivityManager\b|\bCMPedometer\b/],
  ['bluetooth', /\bCBCentralManager\b|\bCBPeripheralManager\b/],
  ['faceId', /\bLAContext\b/],
  ['speech', /\bSFSpeechRecognizer\b/],
  ['tracking', /\bATTrackingManager\b/],
];

/** Permissions the iOS code of a library uses, for libraries that have no config plugin. */
export function iosPermissionsOf(packageDir: string): PermissionName[] {
  const found = new Set<PermissionName>();
  for (const file of walk(path.join(packageDir, 'ios'), SKIP_IOS)) {
    if (!/\.(swift|m|mm)$/.test(file)) continue;
    const code = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    for (const [name, pattern] of IOS_APIS) if (pattern.test(code)) found.add(name);
  }
  return [...found];
}

const SKIP_APP = new Set(['node_modules', 'android', 'ios', 'dist', 'build', 'coverage', '.expo', '.git', '.claude']);

/** Which of the given libraries the app's own code imports. */
export function findImported(projectRoot: string, names: string[]): Set<string> {
  const imported = new Set<string>();
  for (const file of walk(projectRoot, SKIP_APP)) {
    if (!/\.(jsx?|tsx?|mjs|cjs)$/.test(file)) continue;
    const code = fs.readFileSync(file, 'utf8');
    for (const [, module] of code.matchAll(/(?:from|import|require\(|import\()\s*['"]([^'"]+)['"]/g)) {
      const name = names.find(candidate => module === candidate || module?.startsWith(`${candidate}/`));
      if (name) imported.add(name);
    }
  }
  return imported;
}
