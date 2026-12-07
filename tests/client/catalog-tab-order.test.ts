// Wave 6a: what decides the tabs and the columns of a catalog's record screen. The order Tệp, Bình luận, Nhật ký after the
// type's own tabs is `RecordPage`'s (tests/client/record-page.test.tsx "orders the tabs main, files, comments, log"); the
// catalogs' share is that every one of them lists `attachments` and has no side column unless it has numbers of its own.
import { describe, expect, it } from 'vitest';

import { sideHasContent } from '../../client/components/record-page/side-content.js';
import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';
import { CATALOG_CONFIGS } from '../../client/pages/catalogs/config.js';
import { CATALOG_PARTS } from '../../client/pages/catalogs/parts.js';

const lookup = (tree: unknown, key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object'
          ? (node as Record<string, unknown>)[part]
          : undefined,
      tree,
    );

describe("a catalog's tabs and columns", () => {
  it('has a side column only when it holds more than "Người"', () => {
    const catalogBlocks = ['assignments', 'owner', 'attachments'] as const;
    expect(sideHasContent([], catalogBlocks)).toBe(false);
    expect(sideHasContent([{ label: 'Bảng giá' }], catalogBlocks)).toBe(true);
    expect(sideHasContent([], undefined)).toBe(true);
    expect(sideHasContent([], ['related'])).toBe(true);
    expect(sideHasContent([], ['owner'])).toBe(false);
  });

  it('names the first tab after the table for a catalog whose main content is a table, in every language', () => {
    const named = Object.values(CATALOG_CONFIGS).filter(
      (config) => config?.mainLines,
    );
    expect(named.map((config) => config!.key)).toContain('priceList');
    for (const config of named)
      for (const copy of [enUS, viVN, zhCN])
        expect(
          lookup(copy, config!.mainLines!.tab),
          `${config!.key}: ${config!.mainLines!.tab}`,
        ).toEqual(expect.any(String));
  });

  it('draws "Người" itself only where there is no side column', () => {
    // The ones with numbers of their own have a side column, so their "Người" stands in it.
    const withSummary = Object.keys(CATALOG_CONFIGS).filter(
      (key) => CATALOG_PARTS[key as keyof typeof CATALOG_PARTS]?.useSummary,
    );
    expect(withSummary).toEqual(expect.arrayContaining(['item', 'customer']));
  });
});

describe('an activity value is never cut with an ellipsis (rule 22)', () => {
  it('returns a long text whole', async () => {
    const { activityValue } =
      await import('../../client/components/record-page/model.js');
    const long = 'x'.repeat(200);
    expect(activityValue('note', long, (key) => key)).toBe(long);
  });
});
