import { CATALOG, shortName } from './catalog';
import { SELF, type Issue } from './scan/scan';

export type Lang = 'en' | 'es';

export function detectLang(): Lang {
  const locale = process.env.LC_ALL || process.env.LC_MESSAGES || Intl.DateTimeFormat().resolvedOptions().locale;
  return locale.toLowerCase().startsWith('es') ? 'es' : 'en';
}

/** Names of the libraries stay as they are; only Expo's template is translated. */
export function sourceLabel(name: string, lang: Lang): string {
  if (name === SELF) return 'permissionTexts';
  return lang === 'es' && name === 'Expo template' ? 'plantilla de Expo' : name;
}

export function quote(text: string, lang: Lang): string {
  return lang === 'es' ? `«${text}»` : `"${text}"`;
}

export function list(items: string[], lang: Lang): string {
  return new Intl.ListFormat(lang, { type: 'conjunction' }).format(items);
}

export const TEXT = {
  en: {
    title: 'Native permissions',
    columns: ['Permission', 'Android', 'iOS', 'Added by'],
    yes: 'yes',
    no: '–',
    removed: 'removed',
    textOwn: 'your text',
    textDefault: 'default text',
    texts: 'Texts on iPhone',
    from: 'from',
    insteadOf: 'instead of',
    other: 'Other Android permissions',
    backgroundAudio: 'Background audio',
    audioCapture: 'Audio capture blocked',
    on: 'on',
    off: 'off',
    problems: 'Problems',
    review: 'To review',
    notes: 'Good to know',
    clean: 'Everything is in order.',
    start: 'A place to start, in app.json (adjust it to what your app does):',
    startConfigured: 'A place to start: add this to the options of @elberpg/ex-native-setup (adjust it to what your app does):',
    summary: (errors: number, warnings: number) =>
      `${errors} ${errors === 1 ? 'problem' : 'problems'}, ${warnings} to review`,
    unread: (names: string[]) => `Could not run the plugin of ${list(names, 'en')}, so what it adds may be missing here.`,
    nativeFolders: (names: string[]) =>
      `Values already written in ${list(names.map(name => `${name}/`), 'en')} are included. If Expo generates those folders, run "npx expo prebuild --clean" to refresh them.`,
    limit: 'Permissions that arrive inside Android dependencies downloaded by Gradle are only visible after a build.',
    more: 'See the details with: npx @elberpg/ex-native-setup',
  },
  es: {
    title: 'Permisos nativos',
    columns: ['Permiso', 'Android', 'iOS', 'Lo agrega'],
    yes: 'sí',
    no: '–',
    removed: 'quitado',
    textOwn: 'tu texto',
    textDefault: 'texto genérico',
    texts: 'Textos en iPhone',
    from: 'de',
    insteadOf: 'en lugar de',
    other: 'Otros permisos de Android',
    backgroundAudio: 'Audio en segundo plano',
    audioCapture: 'Captura de audio bloqueada',
    on: 'sí',
    off: 'no',
    problems: 'Problemas',
    review: 'Por revisar',
    notes: 'Para tener en cuenta',
    clean: 'Todo está en orden.',
    start: 'Por dónde empezar, en app.json (ajústalo a lo que hace tu app):',
    startConfigured: 'Por dónde empezar: agrega esto a las opciones de @elberpg/ex-native-setup (ajústalo a lo que hace tu app):',
    summary: (errors: number, warnings: number) =>
      `${errors} ${errors === 1 ? 'problema' : 'problemas'}, ${warnings} por revisar`,
    unread: (names: string[]) => `No se pudo ejecutar el plugin de ${list(names, 'es')}; puede faltar aquí lo que agrega.`,
    nativeFolders: (names: string[]) =>
      `Se incluye lo que ya está escrito en ${list(names.map(name => `${name}/`), 'es')}. Si Expo genera esas carpetas, actualízalas con "npx expo prebuild --clean".`,
    limit: 'Los permisos que vienen dentro de dependencias de Android que descarga Gradle solo se ven al compilar.',
    more: 'Mira el detalle con: npx @elberpg/ex-native-setup',
  },
};

export function describeIssue(issue: Issue, lang: Lang): string {
  const es = lang === 'es';
  const label = 'permission' in issue ? CATALOG[issue.permission].label[lang] : '';
  switch (issue.type) {
    case 'ios-text-missing': {
      const libraries = list(issue.libraries, lang);
      const fix = issue.missingPlugins.length > 0
        ? es
          ? `Agrega ${list(issue.missingPlugins, lang)} a "plugins" o escribe permissionTexts.${issue.permission}.`
          : `Add ${list(issue.missingPlugins, lang)} to "plugins" or write permissionTexts.${issue.permission}.`
        : es
          ? `Escribe permissionTexts.${issue.permission}.`
          : `Write permissionTexts.${issue.permission}.`;
      return es
        ? `${label}: ${libraries} ${issue.libraries.length === 1 ? 'puede' : 'pueden'} pedirlo en iPhone y no hay texto. iOS cierra la app al pedir un permiso sin texto. ${fix}`
        : `${label}: ${libraries} can ask for it on iPhone and there is no text. iOS closes the app when it asks without one. ${fix}`;
    }
    case 'text-not-applied':
      return es
        ? `${label}: otro plugin cambió tu texto${issue.current ? ` por «${issue.current}»` : ''}. Quita ese texto del otro plugin o pon @elberpg/ex-native-setup primero en "plugins".`
        : `${label}: another plugin replaced your text${issue.current ? ` with "${issue.current}"` : ''}. Remove it from that plugin, or put @elberpg/ex-native-setup first in "plugins".`;
    case 'text-conflict': {
      const who = (names: string[]) => list(names.map(name => sourceLabel(name, lang)), lang);
      const lost = list(issue.replaced.map(item => `${quote(item.text, lang)} (${who(item.from)})`), lang);
      const kept = `${quote(issue.text, lang)}${issue.from.length > 0 ? ` (${who(issue.from)})` : ''}`;
      const fix = issue.from.includes(SELF)
        ? es ? 'Borra el de app.json.' : 'Delete the one in app.json.'
        : es ? `Elige uno en permissionTexts.${issue.permission}.` : `Choose one in permissionTexts.${issue.permission}.`;
      return es
        ? `${label}: hay textos distintos. iPhone muestra ${kept} y no se usa ${lost}. ${fix}`
        : `${label}: there are different texts. iPhone shows ${kept} and ${lost} is not used. ${fix}`;
    }
    case 'duplicate-plugin':
      return es
        ? `${issue.library} está ${issue.count} veces en "plugins". Normalmente Expo solo aplica la primera, y las opciones de las demás se pierden. Deja una.`
        : `${issue.library} is ${issue.count} times in "plugins". Expo normally applies only the first one, and the options of the others are lost. Keep one.`;
    case 'declared-and-removed': {
      const names = issue.permissions.map(shortName).join(', ');
      return es
        ? `${names}: está en android.permissions y también se quita, así que la app no lo tendrá. Deja solo una de las dos cosas.`
        : `${names}: listed in android.permissions and removed too, so the app will not have it. Keep only one of the two.`;
    }
    case 'review': {
      const { use } = CATALOG[issue.permission];
      const keep = issue.hasText
        ? es
          ? ` Si sí, explica para qué en permissionTexts.${issue.permission}.`
          : ` If it does, say why in permissionTexts.${issue.permission}.`
        : es
          ? ` Si sí, ponlo en android.permissions.`
          : ` If it does, list it in android.permissions.`;
      const drop = issue.removable
        ? es
          ? `Si tu app no ${use.es}, agrega "${issue.permission}" a removePermissions.`
          : `If your app does not ${use.en}, add "${issue.permission}" to removePermissions.`
        : es
          ? `Si tu app no ${use.es}, apágalo en las opciones de esa librería.`
          : `If your app does not ${use.en}, turn it off in that library's options.`;
      const sources = list(issue.libraries.map(name => sourceLabel(name, lang)), lang);
      const count = issue.libraries.length;
      const who = es
        ? `viene de ${count === 1 ? '' : `${count} lugares: `}${sources}.`
        : `comes from ${count === 1 ? '' : `${count} places: `}${sources}.`;
      return `${label}: ${who} ${drop}${keep}`;
    }
    case 'unused-library': {
      const names = list(issue.permissions.map(name => CATALOG[name].label[lang]), lang);
      return es
        ? `${issue.library} agrega permisos (${names}) y tu código no la importa. Si ya no la usas, desinstálala.`
        : `${issue.library} adds permissions (${names}) and your code does not import it. If you no longer use it, uninstall it.`;
    }
    case 'background-audio':
      return es
        ? `Audio en segundo plano: lo activa ${list(issue.libraries, lang)}. Si tu app no lo usa, apágalo en las opciones de esa librería: Apple puede rechazarla. Si lo usa, pon backgroundAudio: true.`
        : `Background audio: turned on by ${list(issue.libraries, lang)}. If your app does not use it, turn it off in that library's options: Apple may reject it. If it does, set backgroundAudio: true.`;
    case 'half-background-audio': {
      const platform = issue.missing === 'ios' ? 'iOS' : 'Android';
      return es
        ? `Audio en segundo plano: falta en ${platform}. Con backgroundAudio: true queda en los dos.`
        : `Background audio: missing on ${platform}. backgroundAudio: true sets both.`;
    }
    case 'play-form': {
      const names = issue.permissions.map(shortName).join(', ');
      return es
        ? `Google Play pide llenar un formulario por: ${names}.`
        : `Google Play asks for a declaration form for: ${names}.`;
    }
  }
}
