// Record layout wave 1a: the look of `DataTable` (rule 22 of .agents/rules/record-layout.md) and the chips of its status cells.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('DataTable look', () => {
  const css = read('client/styles.css');
  it('is framed, 8px round, with the --table-head bar and a 32px row', () => {
    expect(css).toMatch(
      /\[data-slot='data-table'\] \[data-slot='table-container'\] \{\s*border: 1px solid var\(--border\);\s*border-radius: 8px;/,
    );
    expect(css).toMatch(/background: var\(--table-head\)/);
    expect(css).toMatch(/\[data-slot='table-row'\] \{\s*height: 32px;/);
  });
  it('draws its column lines in the thin slate token', () => {
    expect(css).toMatch(/--column-line: var\(--table-column-line\)/);
  });
});

describe('status chips that are not StatusBadge', () => {
  it('still carry the dot', () => {
    expect(
      read('client/components/accounting-document/payment-status.tsx'),
    ).toMatch(/data-status='payment'\s*data-dot=''/);
    expect(read('client/pages/accounting/assets/status.tsx')).toMatch(
      /data-status='asset'\s*data-dot=''/,
    );
  });
  it('a cut text wraps to two lines before it is cut', () => {
    expect(read('client/components/cut-text.tsx')).toContain('line-clamp-2');
  });
});
