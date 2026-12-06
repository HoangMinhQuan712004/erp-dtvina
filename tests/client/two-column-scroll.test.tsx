// "Hai cột cuộn riêng" (owner, 2026-12-05): with two columns side by side, the left area and the right column each
// scroll on their own, the head, the tabs and the bar stay; with one column the page scrolls as one. jsdom has no layout,
// so what is held here is the structure (two named scroll areas, the left before the right, the narrow order) and
// the one behaviour made of script: the right column scrolls to the line panel's head when the panel arrives.
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { act, screen } from '@testing-library/react';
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
      name: 'Totals and line details',
    });
    // Tab order: every field of the left column, then the right column.
    expect(
      main.compareDocumentPosition(side) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(main).toContainElement(screen.getByLabelText('fold'));
    expect(side).toContainElement(screen.getByLabelText('total'));
    // Both scroll on their own from 64rem of pane and keep their wheel to themselves.
    for (const area of [main, side]) {
      expect(area.className).toContain('@min-[64rem]/doc:overflow-y-auto');
      expect(area.className).toContain('@min-[64rem]/doc:overscroll-contain');
    }
    // Under 64rem the left box is not drawn, so the page is one scroll: no overflow outside the 64rem rule.
    expect(main.className).toMatch(/(^| )contents /);
    expect(side.className).not.toMatch(/(^| )overflow-y-auto/);
  });

  it('puts the totals between the lines and the folds when narrow, and sticks nothing', async () => {
    render(<DocumentFrame lines='l' after='a' totals='t' />);
    const side = await screen.findByRole('group', {
      name: 'Totals and line details',
    });
    expect(side.className).toContain('order-1');
    expect(
      document.querySelector('.order-2')?.textContent,
      'the folds come last when narrow',
    ).toBe('a');
    expect(
      source('client/components/document-form/document-form.tsx'),
    ).not.toMatch(/@min-\[64rem\]\/doc:sticky/);
  });
});

describe('the right column shows the line panel when it arrives', () => {
  it('scrolls the column to the panel head when the head is out of view, and not when it is in view', async () => {
    const scrollTo = vi.fn();
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      cb();
      return 1;
    });
    render(<DocumentFrame totals='t' />);
    const side = await screen.findByRole('group', {
      name: 'Totals and line details',
    });
    side.scrollTo = scrollTo as unknown as typeof side.scrollTo;
    const slot = side.querySelector<HTMLElement>(
      '[data-slot=doc-detail-slot]',
    )!;
    side.getBoundingClientRect = () =>
      ({ top: 100, bottom: 600, height: 500 }) as DOMRect;
    const arrive = async (top: number) => {
      const panel = document.createElement('div');
      panel.getBoundingClientRect = () => ({ top }) as DOMRect;
      await act(async () => {
        slot.append(panel);
        await Promise.resolve();
      });
      slot.replaceChildren();
      await act(async () => {
        await Promise.resolve();
      });
    };
    await arrive(300); // in view
    expect(scrollTo).not.toHaveBeenCalled();
    await arrive(900); // under the column's foot
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo.mock.calls[0]![0].top).toBe(900 - 100 - 12);
    vi.unstubAllGlobals();
  });
});

describe('the record page bounds its body only with two columns', () => {
  const page = source('client/components/record-page/record-page.tsx');
  it('gives the side column page and the 64rem document frame a body as tall as the room', () => {
    expect(page).toContain("data-slot='record-body'");
    expect(page).toContain(
      '@min-[64rem]/record:h-[calc(var(--record-viewport-height,100dvh)-var(--record-sticky-height,0px)-0.5rem)]',
    );
    expect(page).toMatch(
      /wide &&\s+'h-full min-h-0 overflow-y-auto overscroll-contain/,
    );
  });
  it('leaves a short landscape screen as one scroll', () => {
    expect(page).toContain('[@media(max-height:35rem)]:h-auto');
  });
});

describe('a record page that owns the property column gives the frame places to draw into', () => {
  it('the page offers slots; the frame sends the summary, the properties, the line panel and the bar there', () => {
    const page = source('client/components/record-page/record-page.tsx');
    for (const name of [
      'record-above',
      'record-summary',
      'record-properties',
      'doc-detail-slot',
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
  it('the panel in the right column flows; only the bottom sheet scrolls its own body', () => {
    // No nested scroll area (and so no `overscroll-contain`) on the panel or its body outside the sheet.
    expect(details).toContain("sheet && 'overflow-y-auto overscroll-contain'");
    expect(details).not.toMatch(/'mt-4 max-h-/);
    expect(details).toContain("sheet && 'max-h-[50dvh] overflow-y-auto'");
  });
  it('the frame itself has no scroll area except its two columns', () => {
    const frame = source('client/components/document-form/document-form.tsx');
    const areas = frame.match(/overflow-y-auto/g) ?? [];
    expect(areas).toHaveLength(2);
  });
});
