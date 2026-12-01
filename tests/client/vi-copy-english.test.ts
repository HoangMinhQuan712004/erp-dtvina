// The Vietnamese interface has no English words except the terms the owner kept (.agents/rules/i18n-vi.md). This guards the
// three places such words come from in code: the client's vi-VN words, the server's vi-VN words (notices, errors, e-mail) and
// text hard-coded in a .tsx component. The word list lives in scripts/i18n/english-words.mjs; add a word there only for a
// term the owner has kept (a product name, a key name, a technical term of the list in the rule file).
import { describe, expect, it } from 'vitest';

import { englishWordsOf } from '../../scripts/i18n/english-words.mjs';
import { scan } from '../../scripts/i18n/hardcoded-tsx.mjs';
import viVN from '../../client/locales/vi-VN.ts';
import serverViVN from '../../server/locales/vi-VN.ts';

/** Keys whose Vietnamese value is a search alias or a sample, never read as copy. */
const NOT_COPY = new Set<string>(['accounting.search.keywords.repostAllowedTypes']);

function englishIn(resource: unknown, path = ''): string[] {
  if (typeof resource === 'string') {
    if (NOT_COPY.has(path) || path.startsWith('overrides.')) return [];
    const words = englishWordsOf(resource) as string[];
    return words.length ? [`${path}: ${resource.slice(0, 80)} <${words.join(',')}>`] : [];
  }
  if (resource && typeof resource === 'object')
    return Object.entries(resource).flatMap(([key, value]) =>
      englishIn(value, path ? `${path}.${key}` : key),
    );
  return [];
}

describe('the Vietnamese words', () => {
  it('the client has no English word outside the kept terms', () => {
    expect(englishIn(viVN)).toEqual([]);
  });

  it('the server has no English word outside the kept terms', () => {
    expect(englishIn(serverViVN)).toEqual([]);
  });
});

/** Text a component writes itself that is not copy: the developer demo page, an identifier shown as a hint. */
const HARD_CODED_OK = [
  /^client\/pages\/dev\//u,
  /^client\/pages\/settings\/background-jobs\/index\.tsx$/u,
  // The start-up error: no translation runtime yet, so it holds its own three-language table.
  /^client\/startup\.tsx$/u,
  // Fallback labels of a library-like component; every caller passes the translated ones.
  /^client\/components\/attachment-list\.tsx$/u,
];

describe('the components', () => {
  it('write no English text of their own', () => {
    const found = (scan() as { file: string; line: number; text: string }[])
      .filter((item) => !HARD_CODED_OK.some((ok) => ok.test(item.file)))
      .map((item) => `${item.file}:${item.line} ${item.text}`);
    expect(found).toEqual([]);
  });
});
