// "Hai cột cuộn riêng" (owner, 2026-12-05) as changed by rule 38 (owner, 2026-12-08, tall-body.md): the whole record scrolls as one
// page; only the head row, the tab strip and the bar stay, and the right column is a sticky scroller of its own beside the body. jsdom has no layout,
// so what is held here is the structure (two named scroll areas, the left before the right, the narrow order). The line
// panel is a popup (2026-12-07), so the right column holds no slot for it and has nothing to scroll to.
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DocumentFrame } from '../../client/components/document-form/index.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/two-column-scroll-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const render = (ui: ReactElement) =>
  renderWithApp(ui, { namespace, namespaces });
const source = (file: string): string =>
  readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

afterEach(() => vi.restoreAllMocks());

describe('the document frame has two scroll areas from 64rem', () => {
  it('names both and keeps the left column whole before the right one', async () => {
    render(
      <DocumentFrame
        top={<input aria-label='first' />}
        lines={<input aria-label='second' />}
        after={<input aria-label='fold' />}
        totals={<input aria-label='total' />}
        bar={<div>bar</div>}
      />,
    );
    const main = await screen.findByRole('group', {
      name: 'Document details',
    });
    const side = screen.getByRole('group', {
      name: 'Totals and properties',
    });
    // Tab order: every field of the left column, then the right column.
    expect(
      main.compareDocumentPosition(side) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(main).toContainElement(screen.getByLabelText('fold'));
    expect(side).toContainElement(screen.getByLabelText('total'));
    // The left area no longer scrolls (the page does); the right column sticks under the tab strip and scrolls on its own, and
    // hands the wheel to the page when it is at its end (no `overscroll-contain`).
    expect(main.className).not.toContain('overflow-y-auto');
    expect(side.className).toContain('@min-[64rem]/doc:sticky');
    expect(side.className).toContain('@min-[64rem]/doc:overflow-y-auto');
    expect(side.className).not.toContain('overscroll-contain');
    // Under 64rem the left box is not drawn, so the page is one scroll: no overflow outside the 64rem rule.
    expect(main.className).toMatch(/(^| )contents /);
    expect(side.className).not.toMatch(/(^| )overflow-y-auto/);
  });

  it('puts the totals between the lines and the folds when narrow, and sticks nothing narrow', async () => {
    render(<DocumentFrame lines='l' after='a' totals='t' />);
    const side = await screen.findByRole('group', {
      name: 'Totals and properties',
    });
    expect(side.className).toContain('order-1');
    expect(
      document.querySelector('.order-2')?.textContent,
      'the folds come last when narrow',
    ).toBe('a');
    expect(side.className).not.toMatch(/(^| )sticky/);
  });
});

describe('the line panel is a popup, not a part of the right column', () => {
  it('has no detail slot in the frame, the record page or the opening screen', () => {
    for (const file of [
      'client/components/document-form/document-form.tsx',
      'client/components/record-page/record-page.tsx',
      'client/pages/accounting/opening/page.tsx',
    ])
      expect(source(file)).not.toContain('doc-detail-slot');
  });
});

describe('the record page scrolls as one page (rule 38)', () => {
  const page = source('client/components/record-page/record-page.tsx');
  it('keeps only the head row and the tab strip sticky, and gives the body no fixed height', () => {
    expect(page).toContain("data-slot='record-body'");
    expect(page).toContain("data-slot='record-strip'");
    expect(page).toContain('sticky top-(--record-head-height,0px)');
    // The body has a minimum, never a height, and no column scrolls inside it except the sticky property column.
    expect(page).not.toMatch(
      /'h-full min-h-0 overflow-y-auto overscroll-contain/,
    );
    expect(page).not.toMatch(/@min-\[64rem\]\/record:h-\[calc/);
  });
  it('sticks the property column under the stack and lets a landscape phone scroll as one', () => {
    expect(page).toContain('sticky top-(--record-sticky-height,0px)');
    expect(page).toContain('[@media(max-height:35rem)]:static');
  });
});

describe('a record page that owns the property column gives the frame places to draw into', () => {
  it('the page offers slots; the frame sends the summary, the properties and the bar there', () => {
    const page = source('client/components/record-page/record-page.tsx');
    for (const name of [
      'record-above',
      'record-summary',
      'record-properties',
      'record-bar',
      'record-property-column',
    ])
      expect(page).toContain(`data-slot='${name}'`);
    const frame = source('client/components/document-form/document-form.tsx');
    for (const name of ['above', 'summary', 'properties', 'bar'])
      expect(frame).toContain(`<RecordSlot name='${name}'>`);
  });
  it('files and comments are tabs, so no foot is portalled into the frame any more', () => {
    const page = source('client/components/record-page/record-page.tsx');
    expect(page).toContain('FILES_TAB');
    expect(page).toContain('COMMENTS_TAB');
    expect(page).not.toContain('createPortal(foot');
    expect(page).not.toContain('PageFoot');
  });
});

describe('the boxes between the tab and the frame are as tall as the tab', () => {
  it('the frame marks them and the stylesheet gives them the tab height from 64rem', () => {
    expect(
      source('client/components/document-form/document-form.tsx'),
    ).toContain("setAttribute('data-doc-chain', '')");
    expect(source('client/styles.css')).toMatch(
      /@container record \(min-width: 64rem\)[\s\S]*\[data-doc-chain\][\s\S]*height: 100%/,
    );
  });
});

describe('nothing inside a column traps the wheel', () => {
  const details = source(
    'client/components/document-form/doc-line-details.tsx',
  );
  it('the line panel is a popup or a sheet: its body is its own scroll area and nothing of it is in a column', () => {
    // A popup is a portal over the record; its body scrolls on its own, between a fixed head and foot.
    expect(details).toContain('overflow-y-auto overscroll-contain p-4');
    expect(details).not.toMatch(/'mt-4 max-h-/);
    expect(details).toContain('max-h-[50dvh] overflow-y-auto');
  });
  it('the frame itself has one scroll area: the sticky right column', () => {
    const frame = source('client/components/document-form/document-form.tsx');
    const areas = frame.match(/overflow-y-auto/g) ?? [];
    expect(areas).toHaveLength(1);
  });
});
