/**
 * Client-side matching for global search (docs/design/sidebar.md, "Tìm kiếm chung"), the same rule the lists use on the
 * server (docs/design/table.md, "Tìm trong danh sách", items 2 and 3): without accents or case, "đ" as "d", and every
 * word of the query must appear somewhere in the text, in any order.
 */

/**
 * Built once, outside the functions below: the production build turns a `\p{…}` literal into `new RegExp(…)`, and one
 * inside `foldCharacter` was compiled again for every character, 200 ms of a single keystroke in the command palette
 * (.agents/rules/performance.md, browser item 16).
 */
const MARKS = /\p{Mn}/gu;
const D_STROKE = /đ/gu;
/** Folded characters, and folded texts: the same titles are compared on every key. */
const characters = new Map<string, string>();
const texts = new Map<string, string>();
const TEXTS_KEPT = 5000;

/** One character without its accents, lower-cased; "đ" becomes "d". May return more than one character ("ß"). */
function foldCharacter(character: string): string {
  if (character < '\u0080') return character.toLowerCase();
  let folded = characters.get(character);
  if (folded === undefined) {
    folded = character
      .normalize('NFD')
      .replace(MARKS, '')
      .toLocaleLowerCase('en-US')
      .replace(D_STROKE, 'd');
    characters.set(character, folded);
  }
  return folded;
}

/** The text as the matcher compares it. */
export function foldSearchText(text: string): string {
  let folded = texts.get(text);
  if (folded === undefined) {
    folded = '';
    for (const character of text) folded += foldCharacter(character);
    if (texts.size >= TEXTS_KEPT) texts.clear();
    texts.set(text, folded);
  }
  return folded;
}

/** The query's words, folded; empty when it holds only spaces. */
export function searchWords(query: string): string[] {
  return foldSearchText(query).split(/\s+/u).filter(Boolean);
}

/** Every word of `query` appears in `text`. An empty query matches everything. */
export function matchesSearch(text: string, query: string): boolean {
  const folded = foldSearchText(text);
  return searchWords(query).every((word) => folded.includes(word));
}

/**
 * Where the query's words occur in `text`, as `[start, end)` ranges of the original string (merged and sorted), so a
 * result can bold the matched characters even though "cong" matched "Công".
 */
export function searchMatchRanges(
  text: string,
  query: string,
): [number, number][] {
  const words = searchWords(query);
  if (!words.length || !text) return [];
  // Fold character by character, remembering which original code unit each folded character came from.
  let folded = '';
  const origin: number[] = [];
  let offset = 0;
  for (const character of Array.from(text)) {
    const part = foldCharacter(character);
    for (let index = 0; index < part.length; index += 1) origin.push(offset);
    folded += part;
    offset += character.length;
  }
  origin.push(offset);
  const ranges: [number, number][] = [];
  for (const word of words) {
    let from = folded.indexOf(word);
    while (from >= 0) {
      const start = origin[from];
      // The end is the original position after the last folded character of the match.
      const lastOrigin = origin[from + word.length - 1];
      const next = origin
        .slice(from + word.length)
        .find((at) => at > lastOrigin);
      ranges.push([start, next ?? offset]);
      from = folded.indexOf(word, from + word.length);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}
