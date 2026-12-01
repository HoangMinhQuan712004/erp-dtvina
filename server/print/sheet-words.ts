import { print as en } from '../../client/locales/print/en-US.js';
import { print as vi } from '../../client/locales/print/vi-VN.js';
import { print as zh } from '../../client/locales/print/zh-CN.js';

import { DOCUMENT_WORDS } from './document-words.js';
import { ENGINE_LANGUAGE, type PrintLanguage } from './language.js';

/**
 * The words of the shipped templates, by language, for the engine's `{t(key)}` marker: every `print.sheet.*` key (written in the client's
 * locale files, which the browser also reads) and the field titles the standard print formats name (`document-words.ts`, written by
 * `scripts/print/build-document-templates.ts` from the same locale files). The engine looks a marker's key up in the language of the
 * print and writes the key itself when no word is found, so a template an accountant wrote with its own Vietnamese text in `{t(...)}`
 * still prints.
 */

const sheet = { 'en-US': en.sheet, 'vi-VN': vi.sheet, 'zh-CN': zh.sheet } as const;

let built: Record<string, Record<string, string>> | undefined;

/** The translations the engine takes, keyed by its short language codes (`en`, `vi`, `zh`). */
export function sheetTranslations(): Record<string, Record<string, string>> {
  if (built) return built;
  const out: Record<string, Record<string, string>> = {};
  for (const language of Object.keys(sheet) as PrintLanguage[]) {
    const words: Record<string, string> = {};
    for (const [key, value] of Object.entries(sheet[language]))
      words[`print.sheet.${key}`] = value;
    Object.assign(words, DOCUMENT_WORDS[language]);
    out[ENGINE_LANGUAGE[language]] = words;
  }
  built = out;
  return out;
}

/** One `print.sheet` word in a language (the title the invoice falls back to, for example). */
export function sheetWord(
  language: PrintLanguage,
  key: keyof typeof en.sheet,
): string {
  return sheet[language][key] ?? en.sheet[key];
}
