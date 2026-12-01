/**
 * The words of the shipped print templates (`.agents/rules/print.md`, "Ngôn ngữ in"). A template's label is written as a key of the
 * client's locale files (`print.sheet.number`, or the title a document type already has), never as text:
 *
 * - in a template that follows the language of the print the label becomes the engine's marker `{t(key)}`, and the engine writes the
 *   word of the chosen language (`server/print/sheet-words.ts`);
 * - in a template the law fixes in Vietnamese (the Ministry's forms: B01 to B03, Phiếu thu, Phiếu chi) the label is the Vietnamese word
 *   itself, written into the file.
 *
 * Both come from the same key, so a label cannot differ between the two kinds of file. `used()` is every key a translated template
 * names, which `build-document-templates.ts` writes with its three words into `server/print/document-words.ts`.
 */
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';

const marked = new Set<string>();
let translating = false;

/** Template files built inside `run` follow the language of the print; the rest are written in Vietnamese. */
export async function translated<T>(run: () => Promise<T>): Promise<T> {
  translating = true;
  try {
    return await run();
  } finally {
    translating = false;
  }
}

export function lookup(locale: unknown, key: string): string {
  let node: unknown = locale;
  for (const part of key.split('.')) {
    if (node && typeof node === 'object' && part in (node as object))
      node = (node as Record<string, unknown>)[part];
    else return '';
  }
  return typeof node === 'string' ? node : '';
}

/** The label of `key`: the engine's marker in a translated template, the Vietnamese word otherwise. */
export function word(key: string): string {
  const vi = lookup(viVN, key);
  if (!vi) throw new Error(`No Vietnamese word for the key ${key}.`);
  if (!translating) return vi;
  marked.add(key);
  return `{t(${key})}`;
}

/** A `print.sheet` word. */
export const sheet = (name: string): string => word(`print.sheet.${name}`);

/** Every key a translated template names, outside `print.sheet` (those are read from the locale files at run time). */
export function usedOutsideSheet(): string[] {
  return [...marked].filter((key) => !key.startsWith('print.sheet.')).sort();
}

/** The three words of each key, for `server/print/document-words.ts`. */
export function wordsOf(keys: readonly string[]): Record<'en-US' | 'vi-VN' | 'zh-CN', Record<string, string>> {
  const out = { 'en-US': {}, 'vi-VN': {}, 'zh-CN': {} } as Record<'en-US' | 'vi-VN' | 'zh-CN', Record<string, string>>;
  for (const key of keys) {
    for (const [name, locale] of [['en-US', enUS], ['vi-VN', viVN], ['zh-CN', zhCN]] as const) {
      const value = lookup(locale, key);
      if (!value) throw new Error(`No ${name} word for the key ${key}.`);
      out[name][key] = value;
    }
  }
  return out;
}
