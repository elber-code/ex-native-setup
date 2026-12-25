import path from 'node:path';
import { styleText } from 'node:util';
import { CATALOG, shortName } from './catalog';
import { TEXT, describeIssue, detectLang, list, quote, sourceLabel, type Lang } from './messages';
import { isDefaultText, scanProject, suggestOptions, type Issue, type PermissionReport, type ScanResult } from './scan/scan';

type Style = Parameters<typeof styleText>[0];
type Cell = [text: string, style?: Style];

function paint(style: Style | undefined, text: string, color: boolean): string {
  return color && style ? styleText(style, text, { validateStream: false }) : text;
}

function wrap(text: string, width: number, indent: string): string {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1]!;
    if (last !== '' && last.length + word.length + 1 > width) lines.push(word);
    else lines[lines.length - 1] = last === '' ? word : `${last} ${word}`;
  }
  return lines.join(`\n${indent}`);
}

function toRow(report: PermissionReport, lang: Lang): Cell[] {
  const text = TEXT[lang];
  const android: Cell = report.android.length > 0
    ? [text.yes]
    : report.removed.length > 0 ? [text.removed, 'green'] : [text.no, 'dim'];
  const ios: Cell = report.iosTexts.length === 0
    ? [text.no, 'dim']
    : report.iosTexts.some(item => isDefaultText(item.text)) ? [text.textDefault, 'yellow'] : [text.textOwn, 'green'];
  return [[CATALOG[report.name].label[lang], 'bold'], android, ios, [report.sources.map(name => sourceLabel(name, lang)).join(', ') || 'app.json', 'dim']];
}

/** The final text of every permission, who wrote it and which ones it replaces. */
function textLines(result: ScanResult, lang: Lang, color: boolean, width: number): string[] {
  const text = TEXT[lang];
  const reports = result.permissions.filter(report => report.iosTexts.length > 0);
  if (reports.length === 0) return [];
  const column = Math.max(...reports.map(report => CATALOG[report.name].label[lang].length));
  const indent = ' '.repeat(column + 4);
  const who = (names: string[]) => list(names.map(name => sourceLabel(name, lang)), lang);
  // Se corta en líneas antes de pintar, para que el color no cuente en el ancho.
  const block = (value: string, style?: Style) =>
    wrap(value, width - column - 4, '').split('\n').map(line => paint(style, line, color)).join(`\n${indent}`);

  const lines = ['', `  ${paint('bold', text.texts, color)}`];
  for (const report of reports) {
    const label = CATALOG[report.name].label[lang];
    report.iosTexts.forEach((item, index) => {
      const head = index === 0 ? `  ${paint('bold', label, color)}${' '.repeat(column - label.length)}  ` : indent;
      lines.push(head + block(quote(item.text, lang), isDefaultText(item.text) ? 'yellow' : undefined));
      const origin = [
        ...(report.iosTexts.length > 1 ? [item.keys.join(', ')] : []),
        ...(item.from.length > 0 ? [`${text.from} ${who(item.from)}`] : []),
        ...item.replaced.map(other => `${text.insteadOf} ${quote(other.text, lang)} (${who(other.from)})`),
      ];
      if (origin.length > 0) lines.push(indent + block(origin.join(', '), 'dim'));
      for (const [language, value] of Object.entries(item.translations)) {
        lines.push(indent + block(`${language}: ${quote(value, lang)}`));
      }
    });
  }
  return lines;
}

export function formatReport(result: ScanResult, options: { lang?: Lang; color?: boolean; width?: number } = {}): string {
  const { lang = detectLang(), color = false, width = 88 } = options;
  const text = TEXT[lang];
  const lines: string[] = ['', `  ${paint('bold', text.title, color)}  ${paint('dim', path.basename(result.projectRoot), color)}`, ''];

  const rows = [text.columns.map((column): Cell => [column, 'dim']), ...result.permissions.map(report => toRow(report, lang))];
  const widths = [0, 1, 2].map(index => Math.max(...rows.map(row => row[index]![0].length)));
  const indent = 2 + widths.reduce((sum, size) => sum + size + 2, 0);
  for (const row of rows) {
    const cells = row.map(([value, style], index) => {
      if (index === 3) return wrap(value, Math.max(24, width - indent), ' '.repeat(indent)).split('\n').map(line => paint(style, line, color)).join('\n');
      return paint(style, value, color) + ' '.repeat(widths[index]! - value.length);
    });
    lines.push(`  ${cells.join('  ')}`);
  }

  const { android, ios } = result.backgroundAudio;
  const both = android && ios ? text.on : android ? 'Android' : ios ? 'iOS' : text.off;
  lines.push('');
  lines.push(`  ${text.backgroundAudio}: ${both}`);
  lines.push(`  ${text.audioCapture}: ${result.audioCaptureBlocked ? text.on : text.off}`);
  if (result.other.length > 0) {
    lines.push(`  ${text.other}: ${paint('dim', wrap(result.other.map(shortName).join(', '), width - 4, '    '), color)}`);
  }

  lines.push(...textLines(result, lang, color, width));

  const section = (title: string, level: Issue['level'], mark: string, style: Style) => {
    const issues = result.issues.filter(issue => issue.level === level);
    if (issues.length === 0) return;
    lines.push('', `  ${paint(style, `${title} (${issues.length})`, color)}`);
    for (const issue of issues) lines.push(`  ${paint(style, mark, color)} ${wrap(describeIssue(issue, lang), width - 4, '    ')}`);
  };
  section(text.problems, 'error', '✖', 'red');
  section(text.review, 'warning', '!', 'yellow');
  section(text.notes, 'info', 'i', 'cyan');

  if (result.issues.every(issue => issue.level === 'info')) lines.push('', `  ${paint('green', `✔ ${text.clean}`, color)}`);

  const suggestion = suggestOptions(result);
  if (Object.keys(suggestion).length > 0) {
    lines.push('', `  ${wrap(result.configured ? text.startConfigured : text.start, width - 2, '  ')}`, '');
    const json = JSON.stringify(result.configured ? suggestion : ['@elberpg/ex-native-setup', suggestion], null, 2);
    lines.push(...json.split('\n').map(line => paint('cyan', `    ${line}`, color)));
  }

  lines.push('');
  if (result.unread.length > 0) lines.push(`  ${paint('yellow', wrap(text.unread(result.unread), width - 2, '  '), color)}`);
  if (result.nativeFolders.length > 0) lines.push(`  ${paint('dim', wrap(text.nativeFolders(result.nativeFolders), width - 2, '  '), color)}`);
  lines.push(`  ${paint('dim', wrap(text.limit, width - 2, '  '), color)}`, '');
  return lines.join('\n');
}

let printed = false;

/** One line during `expo prebuild`. A scan must never stop a build, so errors are only shown. */
export async function printPrebuildSummary(projectRoot: string): Promise<void> {
  if (printed) return;
  printed = true;
  try {
    const result = await scanProject(projectRoot);
    const count = (level: Issue['level']) => result.issues.filter(issue => issue.level === level).length;
    const errors = count('error');
    const warnings = count('warning');
    const text = TEXT[detectLang()];
    if (errors + warnings === 0) console.log(`\nex-native-setup: ${text.clean}`);
    else console.log(`\nex-native-setup: ${text.summary(errors, warnings)}. ${text.more}`);
  } catch (error) {
    console.warn(`\nex-native-setup: ${(error as Error).message}`);
  }
}
