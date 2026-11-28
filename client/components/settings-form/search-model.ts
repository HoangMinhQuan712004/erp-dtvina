import type { ComponentType } from 'react';

import type { Tone } from '#components/tone';
import { foldSearchText, searchWords } from '#lib/search-text';

/**
 * One searchable setting (docs/design/accounting-ui.md, "Tìm cài đặt"). The same catalogue feeds the page's search box
 * and the group "Cài đặt" of Ctrl K, so it carries text and ids only; the group's icon travels with it for the result
 * row. `id` is the setting's id: the `#<id>` of the address and `data-setting-id` of its row.
 */
export interface SettingSearchEntry {
  readonly id: string;
  /** The tab, by route name, and its display name ("Công ty"). */
  readonly tab: string;
  readonly tabLabel: string;
  readonly groupId: string;
  readonly groupTitle: string;
  readonly tone: Tone;
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly label: string;
  readonly hint?: string;
  /** Synonyms: "công nợ" for receivable and payable. */
  readonly keywords?: string;
  /** The text of "Giải thích", all three parts. */
  readonly explain?: string;
}

/** The value a setting holds now, as the result row shows it; absent when the tab has not loaded. */
export interface SettingSearchValue {
  readonly text?: string;
  /** An account's number and root, to colour it. */
  readonly number?: string;
  readonly rootType?: string | null;
  /** The setting wants a value and has none: "Chưa đặt" in amber. */
  readonly unset?: boolean;
}

/** The settings that match, tabs in their order and a label match first within a tab. */
export function searchSettings(
  entries: readonly SettingSearchEntry[],
  values: Readonly<Record<string, SettingSearchValue | undefined>>,
  query: string,
): SettingSearchEntry[] {
  const words = searchWords(query);
  if (!words.length) return [];
  const tabs = [...new Set(entries.map((entry) => entry.tab))];
  const scored: { entry: SettingSearchEntry; score: number }[] = [];
  for (const entry of entries) {
    const value = values[entry.id];
    const label = foldSearchText(`${entry.label} ${entry.keywords ?? ''}`);
    const all = foldSearchText(
      [
        entry.label,
        entry.keywords,
        entry.hint,
        entry.explain,
        entry.groupTitle,
        value?.number,
        value?.text,
      ]
        .filter(Boolean)
        .join(' '),
    );
    if (!words.every((word) => all.includes(word))) continue;
    scored.push({
      entry,
      score: words.every((word) => label.includes(word)) ? 0 : 1,
    });
  }
  return scored
    .sort(
      (a, b) =>
        tabs.indexOf(a.entry.tab) - tabs.indexOf(b.entry.tab) ||
        a.score - b.score,
    )
    .map((item) => item.entry);
}
