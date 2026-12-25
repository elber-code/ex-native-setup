import fs from 'node:fs';
import path from 'node:path';

export interface NativePackage {
  name: string;
  dir: string;
  /** Listed in the app's own package.json, not brought by another library. */
  direct: boolean;
  hasPlugin: boolean;
}

interface PackageJson {
  dependencies?: Record<string, string>;
}

export function readJson<T>(file: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

/** Finds a package the way Node does: next to the one that needs it, then upwards. */
function findPackage(name: string, from: string): string | undefined {
  for (let dir = from; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules', name);
    if (fs.existsSync(path.join(candidate, 'package.json'))) return fs.realpathSync(candidate);
    if (path.dirname(dir) === dir) return undefined;
  }
}

/** Every installed library with native code or a config plugin, including the ones other libraries bring. */
export function findNativePackages(projectRoot: string): NativePackage[] {
  const app = readJson<PackageJson>(path.join(projectRoot, 'package.json'));
  if (!app) throw new Error(`No package.json in ${projectRoot}`);

  const direct = Object.keys(app.dependencies ?? {});
  const pending = direct.map(name => ({ name, from: projectRoot }));
  const seen = new Set<string>();
  const found = new Map<string, NativePackage>();

  for (let item = pending.shift(); item; item = pending.shift()) {
    const dir = findPackage(item.name, item.from);
    if (!dir || seen.has(dir)) continue;
    seen.add(dir);

    const hasPlugin = fs.existsSync(path.join(dir, 'app.plugin.js'));
    const isNative = hasPlugin || ['android', 'ios'].some(folder => fs.existsSync(path.join(dir, folder)));
    if (isNative && item.name !== 'react-native' && !found.has(item.name)) {
      found.set(item.name, { name: item.name, dir, direct: direct.includes(item.name), hasPlugin });
    }

    const manifest = readJson<PackageJson>(path.join(dir, 'package.json'));
    for (const name of Object.keys(manifest?.dependencies ?? {})) pending.push({ name, from: dir });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Files under a folder, skipping the ones in `skip`. */
export function* walk(dir: string, skip: ReadonlySet<string>, depth = 12): Generator<string> {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (depth > 0) yield* walk(full, skip, depth - 1);
    } else if (entry.isFile()) {
      yield full;
    }
  }
}
