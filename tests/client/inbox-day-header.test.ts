// Owner 2026-12-04 (iPhone shot): a pinned day header hid the only row of its day. The Inbox's day headers scroll
// with their rows at every width; nothing in the list is sticky (.agents/rules/inbox.md, rule 15).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const source = readFileSync(
  new URL(
    '../../client/extensions/nocobase-inbox/inbox-page.tsx',
    import.meta.url,
  ),
  'utf8',
);

it('draws the day header without any sticky positioning', () => {
  const header = source.slice(
    source.indexOf('data-day-group'),
    source.indexOf("<ul className='divide-y'>"),
  );
  expect(header).toContain('<h2');
  expect(header).not.toMatch(/\bsticky\b/u);
});

it('pins on a phone only the tab row, a thin one', () => {
  const stickies = source.match(/[^\n]*\bsticky\b[^\n]*/gu) ?? [];
  expect(stickies).toHaveLength(1);
  expect(stickies[0]).toContain('max-md:sticky');
  expect(stickies[0]).toContain('py-0 ');
});
