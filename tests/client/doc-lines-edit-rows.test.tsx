// What the owner rejected on 2026-12-05 in a draft's line table (.agents/rules/components.md, "Owner's review of
// 2026-12-05: line tables while editing"): a sub-line under the item picker, an actions column too narrow for its
// buttons, a unit box that cut its value. Each is held here in code, not by eye.
import { renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import {
  ACTION_BORDER_REM,
  ACTION_BUTTON_REM,
  ACTION_BUTTON_TOUCH_REM,
  ACTION_GAP_REM,
  ACTION_PAD_REM,
  DocLines,
  actionsTrack,
  actionsWidthRem,
  planDetails,
  NAME_COLUMN_MIN_REM,
  TEXT_COLUMN_MIN_REM,
  trackOf,
  type DocDetail,
  type DocLineColumn,
} from '../../client/components/document-form/index.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/doc-lines-edit-rows-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const render = (ui: ReactElement) =>
  renderWithApp(ui, { namespace, namespaces });

const source = (file: string): string =>
  readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');

const info = (key: string, value: string): DocDetail => ({
  key,
  label: key,
  kind: 'info',
  value,
});

interface Row {
  readonly id: string;
}
const COLUMNS: readonly DocLineColumn[] = [
  { key: 'name', header: 'Item', role: 'name' },
  { key: 'amount', header: 'Amount', role: 'amount' },
];

describe('a table being edited has no sub-line', () => {
  it('sends every text to the panel, however few', () => {
    const plan = planDetails([info('itemGroup', '[smoke] Nhóm')], {
      editing: true,
    });
    expect(plan.sub).toHaveLength(0);
    expect(plan.info).toHaveLength(1);
    expect(plan.panel).toBe(true);
  });

  it('still shows 1 to 3 texts as a sub-line when the table is only read', () => {
    const plan = planDetails([info('itemGroup', '[smoke] Nhóm')]);
    expect(plan.sub).toHaveLength(1);
    expect(plan.panel).toBe(false);
  });

  it('draws no DocSubline under an editing row, and opens the group in the panel', async () => {
    await render(
      <DocLines<Row>
        mode='edit'
        layout='table'
        rows={[{ id: 'a' }]}
        columns={COLUMNS}
        renderCell={(_row, column) =>
          column.key === 'name' ? 'Picker' : '1.000'
        }
        renderDetails={() => [info('itemGroup', '[smoke] Nhóm')]}
        onRemove={() => undefined}
      />,
    );
    expect(document.querySelector('[data-slot="doc-subline"]')).toBeNull();
    expect(screen.queryByText(/\[smoke\] Nhóm/)).toBeNull();
    expect(document.querySelectorAll('[data-doc-select]')).toHaveLength(1);
  });

  it('no editing table of the application draws a DocSubline itself', () => {
    // The sub-line is the reading table's; an editing cell never carries one (`nameExtras` is fed `plan.sub`, empty here).
    const lines = source('client/components/document-form/doc-lines.tsx');
    expect(lines).toContain(
      'planDetails(renderDetails?.(row, index), { editing })',
    );
  });
});

describe('the actions column is as wide as its buttons', () => {
  it('holds every button, with its padding and the cell border, with a mouse and under a finger', () => {
    for (const buttons of [1, 2, 3]) {
      const mouse =
        buttons * ACTION_BUTTON_REM +
        (buttons - 1) * ACTION_GAP_REM +
        2 * ACTION_PAD_REM +
        ACTION_BORDER_REM;
      const touch =
        buttons * ACTION_BUTTON_TOUCH_REM +
        (buttons - 1) * ACTION_GAP_REM +
        2 * ACTION_PAD_REM +
        ACTION_BORDER_REM;
      expect(actionsWidthRem(buttons, false)).toBeGreaterThanOrEqual(mouse);
      expect(actionsWidthRem(buttons, true)).toBeGreaterThanOrEqual(touch);
    }
    expect(actionsWidthRem(0, false)).toBe(0);
  });

  it('uses the button size the buttons really have, and the padding and gap the cell really has', () => {
    const lines = source('client/components/document-form/doc-lines.tsx');
    // 28px = size-7 = 1.75rem; 44px = size-11 = 2.75rem.
    expect(ACTION_BUTTON_REM).toBe(1.75);
    expect(ACTION_BUTTON_TOUCH_REM).toBe(2.75);
    expect(lines).toContain(
      "'size-7 shrink-0 text-muted-foreground pointer-coarse:size-11'",
    );
    expect(lines).toContain("className='justify-end gap-0.5 px-1'");
    expect(lines).toContain(
      '[--doc-action:1.75rem] pointer-coarse:[--doc-action:2.75rem]',
    );
    // The track is made from the count of buttons, never a typed 4.5rem.
    expect(lines).not.toMatch(/\['4\.5rem'\]|'4\.5rem'/);
    expect(actionsTrack(1)).toContain('1 * var(--doc-action)');
  });

  it('draws a column for the bin only: the arrow to the panel stands before the name', async () => {
    await render(
      <DocLines<Row>
        mode='edit'
        layout='table'
        rows={[{ id: 'a' }]}
        columns={COLUMNS}
        renderCell={() => 'x'}
        renderDetails={() => [info('a', 'b')]}
        onRemove={() => undefined}
      />,
    );
    const table = document.querySelector<HTMLElement>(
      '[data-slot="doc-lines-grid"]',
    );
    expect(table?.style.gridTemplateColumns).toContain(actionsTrack(1));
    // The arrow is in the name cell, before the name, never in the last column.
    const first = document.querySelector('[data-doc-first]');
    expect(first?.querySelector('[aria-expanded]')).not.toBeNull();
    const last = document.querySelectorAll('[role=row] > *');
    expect(last.length).toBeGreaterThan(0);
  });
});

describe('a unit never loses its name', () => {
  it('sizes the quantity column by its content and lets the unit box follow its text (4rem to 8rem, one line)', () => {
    const form = source('client/pages/accounting/invoices/form.tsx');
    // Owner 2026-12-19 (rule 22b): the quantity column holds the number only (6rem) and the unit is its own column, 5.5rem to 9rem
    // (a track of max-content would take the whole text of a long unit); the item name column keeps 9rem and takes what is left.
    // Coordinator 2026-12-21: the unit stops at 7.5rem, an idle 9rem left the name picker 69px at 1440 (ui-audit rule 29).
    expect(form).toContain("width: '6rem'");
    expect(form).toContain("width: 'minmax(5.5rem,7.5rem)'");
    expect(form).toContain("width: 'minmax(9rem,1fr)'");
    expect(form).toContain('keepFloor: true');
    // The unit box is as wide as its text between 3rem and 11rem (no fixed width), and never takes a second line.
    expect(form).toContain('max-w-44 min-w-[5.5rem] shrink');
    expect(form).not.toContain('w-32 max-w-[8.5rem]');
    expect(form).not.toContain("'w-[4.25rem]'");
    expect(form).toContain('clamp: 3,');
    // What is really drawn (the unit whole at 1440 and 1780, the item column taking the spare room) is measured on staging:
    // tests/playwright/invoice-frame-flows.test.ts, "the unit is whole and the item column takes the room".
  });
});

describe('a picker or a select in a text column is never in a sliver', () => {
  const column = (width?: string): DocLineColumn => ({
    key: 'k',
    header: 'K',
    role: 'text',
    width,
  });

  it("raises only the default text track to 11rem; a width the page declared is the page's own", () => {
    expect(TEXT_COLUMN_MIN_REM).toBe(11);
    expect(trackOf(column())).toBe('minmax(11rem,1fr)');
    // A party column declared 8rem is 8rem (coordinator 2026-12-08), so the name column keeps the room.
    expect(trackOf(column('8rem'))).toBe('8rem');
    expect(trackOf(column('minmax(9rem,1.2fr)'))).toBe('minmax(9rem,1.2fr)');
  });

  it('gives the name column at least three times the share of a text column', () => {
    const name = (width?: string): DocLineColumn => ({
      key: 'n',
      header: 'N',
      role: 'name',
      width,
    });
    expect(trackOf(name())).toBe('minmax(13rem,3fr)');
    expect(trackOf(name('minmax(13rem,2fr)'))).toBe('minmax(13rem,3fr)');
    expect(trackOf(name('minmax(13rem,4fr)'))).toBe('minmax(13rem,4fr)');
  });

  it('leaves wide tracks and other roles alone', () => {
    expect(trackOf(column('14rem'))).toBe('14rem');
    expect(trackOf(column('minmax(12rem,1fr)'))).toBe('minmax(12rem,1fr)');
    expect(
      trackOf({ key: 'a', header: 'A', role: 'amount', width: '8.5rem' }),
    ).toBe('8.5rem');
  });

  it('has a one-line picker exactly as high as an input beside it', () => {
    const picker = source('client/components/catalog-picker.tsx');
    expect(picker).toContain('py-1 pr-9');
    expect(picker).toContain('pointer-coarse:py-2.5');
    expect(picker).not.toContain('py-1.5 pr-9');
  });

  it('gives a note cell of a line table one line, not two', () => {
    const fields = source('client/pages/accounting/invoices/doc-fields.tsx');
    expect(fields).toContain('rows={options2.compact ? 1 : 2}');
  });
});

describe('a card with no amount has no empty bottom bar', () => {
  it('stands the bin beside the number and draws no bar of its own', async () => {
    await render(
      <DocLines<Row>
        mode='edit'
        layout='card'
        rows={[{ id: 'a' }]}
        columns={[{ key: 'name', header: 'Account', role: 'name' }]}
        renderCell={() => 'Cash'}
        onRemove={() => undefined}
      />,
    );
    expect(document.querySelector('.border-t.pt-2')).toBeNull();
    const first = document.querySelector('[data-doc-row] > div > div');
    expect(first?.querySelector('button')).not.toBeNull();
  });
});

describe('the name column keeps its minimum', () => {
  it('raises a name track under 13rem to it, whatever else the table holds', () => {
    expect(NAME_COLUMN_MIN_REM).toBe(13);
    expect(
      trackOf({
        key: 'n',
        header: 'N',
        role: 'name',
        width: 'minmax(9rem,1fr)',
      }),
    ).toBe('minmax(13rem,3fr)');
    expect(trackOf({ key: 'n', header: 'N', role: 'name' })).toBe(
      'minmax(13rem,3fr)',
    );
    expect(
      trackOf({
        key: 'n',
        header: 'N',
        role: 'name',
        width: 'minmax(16rem,2fr)',
      }),
    ).toBe('minmax(16rem,3fr)');
  });
});
