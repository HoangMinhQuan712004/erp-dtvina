// The "Bút toán" tab of a draft (owner, 2026-12-06): the table stuck to the drawer's edge, a sideways scrollbar and ‹ › buttons
// showed on a table that fits, and two long lines called an invoice a "phiếu". Each is held here.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import viVN from '../../client/locales/vi-VN.js';
import zhCN from '../../client/locales/zh-CN.js';

const source = (file: string): string =>
  readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

describe('the preview line', () => {
  it('is one short line in the name of the document that is open, in every language', () => {
    for (const locale of [enUS, viVN, zhCN]) {
      const ledger = locale.accountingDocument.ledger;
      expect(ledger.previewHint).toContain('{{kind}}');
      expect(ledger.previewHint.length).toBeLessThan(80);
      expect(ledger.previewDirty.length).toBeLessThan(30);
      for (const kind of ['invoice', 'journal', 'payment', 'closing', 'other'])
        expect(ledger.kinds[kind as keyof typeof ledger.kinds]).toBeTruthy();
    }
    expect(viVN.accountingDocument.ledger.previewHint).not.toMatch(
      /phiếu(?! kế)/i,
    );
    expect(viVN.accountingDocument.ledger.kinds.invoice).toBe('hoá đơn');
  });
  it('is one paragraph; the way to refresh follows it while editing', () => {
    const tab = source('client/components/accounting-document/ledger-tab.tsx');
    expect(tab).toContain(
      "{dirty ? ` ${t('accountingDocument.ledger.previewDirty')}` : ''}",
    );
    for (const drawer of ['invoices', 'journal', 'payments', 'closing'])
      expect(
        source(`client/pages/accounting/${drawer}/record-drawer.tsx`),
      ).toMatch(/<LedgerTab[\s\S]*?kind='/);
  });
});

describe('a table that fits has no sideways scroll', () => {
  it("the columns share the container's inner width, not the wrapper that is 2px wider than its frame", () => {
    const table = source('client/components/data-table/data-table.tsx');
    expect(table).toContain('function placeOf(wrapper: HTMLElement)');
    expect(table).toContain('Math.round(placeOf(wrapper))');
    expect(table).not.toMatch(/wrapper\.clientWidth/);
  });
});

describe('every tab of a document has the page edge', () => {
  it('a tab without the frame is padded like the head', () => {
    expect(source('client/components/record-page/record-page.tsx')).toContain(
      '[&:not(:has([data-slot=document-frame]))]:p-4',
    );
  });
});
