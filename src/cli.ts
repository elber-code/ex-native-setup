#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { detectLang, type Lang } from './messages';
import { formatReport } from './report';
import { scanProject } from './scan/scan';

const HELP = `
  npx @elberpg/ex-native-setup [folder]

  Scans an Expo project and shows which library adds each native permission.
  It only reads: it does not change any file.

  --json         Print the result as JSON
  --strict       Exit with an error if there is something to review too
  --lang en|es   Language of the report (your system language by default)
  --help         Show this help
`;

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean', default: false },
      strict: { type: 'boolean', default: false },
      lang: { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    console.log(HELP);
    return;
  }
  if (values.lang !== undefined && values.lang !== 'en' && values.lang !== 'es') {
    throw new Error('--lang must be en or es');
  }

  const result = await scanProject(positionals[0] ?? process.cwd());
  if (values.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const color = !process.env.NO_COLOR && (process.stdout.isTTY || Boolean(process.env.FORCE_COLOR));
    const width = Math.min(process.stdout.columns || 88, 100);
    console.log(formatReport(result, { lang: (values.lang as Lang | undefined) ?? detectLang(), color, width }));
  }

  const failing = values.strict ? ['error', 'warning'] : ['error'];
  if (result.issues.some(issue => failing.includes(issue.level))) process.exitCode = 1;
}

main().catch((error: Error) => {
  // Los avisos del plugin ya traen su nombre.
  console.error(`ex-native-setup: ${error.message.replace('[ex-native-setup] ', '')}`);
  process.exitCode = 2;
});
