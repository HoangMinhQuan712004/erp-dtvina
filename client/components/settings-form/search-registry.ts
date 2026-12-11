import type { useTranslation } from '@nocobase/i18n/client';

import type { SettingSearchEntry } from './search-model.js';

/**
 * A module's catalogue of searchable settings, registered once at start-up so the command palette (Ctrl K) can offer
 * "Cài đặt" from any page (docs/design/accounting-ui.md, "Tìm cài đặt"). Entries are built with the viewer's language
 * when the palette needs them; a module the viewer may not open (its page is not in the menu they can reach) adds nothing.
 */
export interface SettingsIndexSource {
  readonly id: string;
  readonly build: (
    t: Translate,
    exists: (key: string) => boolean,
  ) => readonly SettingSearchEntry[];
  /** The address of the page an entry opens, without the `#<id>`. */
  readonly pathOf: (entry: SettingSearchEntry) => string;
}

/** The translate function of the viewer's language. */
export type Translate = ReturnType<typeof useTranslation>['t'];

const sources = new Map<string, SettingsIndexSource>();

/** Adds (or replaces) a module's catalogue; the returned function removes it. */
export function registerSettingsIndex(source: SettingsIndexSource): () => void {
  sources.set(source.id, source);
  return () => {
    if (sources.get(source.id) === source) sources.delete(source.id);
  };
}

export const settingsIndexSources = (): readonly SettingsIndexSource[] => [
  ...sources.values(),
];

const MISSING = '\u0000missing';

/**
 * Whether a locale key has text in the viewer's language, asked of `t` itself so the answer is the one the page will
 * get (`i18n.exists` looks in the default namespace, which is not always the application's).
 */
export const keyExists =
  (t: Translate) =>
  (key: string): boolean => {
    try {
      return t(key, { defaultValue: MISSING }) !== MISSING;
    } catch {
      // The test runtime throws on a missing key instead of returning the default.
      return false;
    }
  };

/**
 * The registered settings of the pages the viewer may open, each with its page's address. A module appears in a menu
 * once, at its first tab, and the tabs behind it share its access: a setting is offered when its path is one of
 * `pagePaths` or lies in the same folder.
 */
export function openableSettings(
  t: Translate,
  pagePaths: readonly string[],
): { entry: SettingSearchEntry; path: string }[] {
  const folders = pagePaths.map((path) => path.replace(/\/[^/]+$/, '/'));
  const canOpen = (path: string) =>
    folders.some((folder) => folder.length > 1 && path.startsWith(folder));
  return settingsIndexSources().flatMap((source) =>
    source.build(t, keyExists(t)).flatMap((entry) => {
      const path = source.pathOf(entry);
      return canOpen(path) ? [{ entry, path }] : [];
    }),
  );
}
