/**
 * The language of a print (`.agents/rules/print.md`, "Ngôn ngữ in"). Frappe prints a document in `doc.language`, else the print
 * format's `default_print_language`, else the language of the person (printing/page/print/print.js `set_default_print_language`);
 * the words a template writes with `{t(...)}` and the labels the browser sends follow it.
 */

export const PRINT_LANGUAGES = ['en-US', 'vi-VN', 'zh-CN'] as const;
export type PrintLanguage = (typeof PRINT_LANGUAGES)[number];

/** The language a print falls back to when nothing names one (the application's own). */
export const FALLBACK_PRINT_LANGUAGE: PrintLanguage = 'vi-VN';

/**
 * A language code (`en`, `vi`, `zh-CN`, `en_US`; the id of a Language record is its code) as one of the three the application has words
 * for, or `null` when it has none.
 */
export function printLanguage(code: unknown): PrintLanguage | null {
  if (typeof code !== 'string') return null;
  const [head, tail] = code.trim().toLowerCase().replace(/^language-/u, '').split(/[-_]/u);
  if (head === 'en') return 'en-US';
  if (head === 'vi') return 'vi-VN';
  // Simplified Chinese only: `zh-TW` is written with other characters.
  if (head === 'zh' && (!tail || tail === 'cn' || tail === 'hans')) return 'zh-CN';
  return null;
}

/** The short code the engine's own date names use. */
export const ENGINE_LANGUAGE: Readonly<Record<PrintLanguage, string>> = {
  'en-US': 'en',
  'vi-VN': 'vi',
  'zh-CN': 'zh',
};

/**
 * Frappe's order: the document's language, then the template's default, then the person's own, then the application's. A value that is
 * not one of the three the application has words for is passed over.
 */
export function resolvePrintLanguage(
  ...candidates: readonly unknown[]
): PrintLanguage {
  for (const candidate of candidates) {
    const found = printLanguage(candidate);
    if (found) return found;
  }
  return FALLBACK_PRINT_LANGUAGE;
}
