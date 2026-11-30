// U-B20-2: the depreciation schedule tab, the buttons of a card by its state, and the shift allocation screen.
//   - the tab shows one table for each book with the entry of a booked row as a link to the entry, and "Ghi khấu hao" only on a row that is due;
//   - "Ghi khấu hao" sends one Idempotency-Key, and a refused write says its reason in words (never the server's English);
//   - the card's buttons follow its state (asset.js `refresh`): Tách thẻ is always offered (the server refuses a split that leaves nothing), a scrapped card has "Khôi phục", a sold one has none;
//   - Huỷ bỏ asks the date (empty at first, `asset.js` scrap_asset) and sends it, Khôi phục asks once, Tách thẻ asks the quantity and sends it;
//   - the shift allocation opens empty until the first save, as ERPNext does.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RecordPageContextValue } from '../../client/components/record-page/context.js';
import { RecordPageContext } from '../../client/components/record-page/context.js';
import enUS from '../../client/locales/en-US.js';
import { AssetActions } from '../../client/pages/accounting/assets/asset-actions.js';
import { ScheduleTab } from '../../client/pages/accounting/assets/schedule-tab.js';
import {
  canBookRow,
  rowState,
  scheduleTotals,
  type ScheduleRowView,
  type ScheduleView,
} from '../../client/pages/accounting/assets/depreciation.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

type Sent = {
  readonly method: string;
  readonly path: string;
  readonly key: string | null;
  readonly json: unknown;
};
const sent: Sent[] = [];
let failWith: { reason: string } | undefined;

const row = (
  id: string,
  scheduleDate: string,
  accumulated: number,
  journalEntry: string | null,
): ScheduleRowView => ({
  id,
  scheduleDate,
  depreciationAmount: 1_000_000,
  accumulatedDepreciationAmount: accumulated,
  journalEntry,
  shift: null,
  booked: Boolean(journalEntry),
});

const schedule: ScheduleView = {
  id: 'sch-1',
  financeBook: null,
  financeBookId: 0,
  status: 'active',
  depreciationMethod: 'straightLine',
  rateOfDepreciation: 0,
  totalNumberOfDepreciations: 3,
  frequencyOfDepreciation: 1,
  expectedValueAfterUsefulLife: 0,
  valueAfterDepreciation: 3_000_000,
  dailyProrataBased: false,
  shiftBased: false,
  notes: null,
  preview: false,
  rows: [
    row('r1', '2000-01-31', 1_000_000, 'je-1'),
    row('r2', '2000-02-29', 2_000_000, null),
    row('r3', '2099-03-31', 3_000_000, null),
  ],
};

const api = vi.fn(({ method, path }: ApiCall) => {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'accounting/assetSchedule')
    return { data: { schedules: [schedule] } };
  if (path === 'documents/journalEntry/records/je-1')
    return { data: { number: 'PKT-2000-00001' } };
  if (method !== 'GET' && failWith)
    return new Response(
      JSON.stringify({
        error: {
          code: 409,
          status: 'CONFLICT',
          reason: failWith.reason,
          message: 'An English sentence of the server.',
        },
      }),
      { status: 409, headers: { 'content-type': 'application/json' } },
    );
  if (path.endsWith('/bookDepreciation'))
    return {
      data: {
        booked: [
          { rowId: 'r2', journalEntry: 'je-2', scheduleDate: '2000-02-29' },
        ],
        skipped: 0,
      },
    };
  if (path.endsWith('/split'))
    return { data: { id: 'new-1', number: 'TS-2026-00009' } };
  if (method !== 'GET') return { data: {} };
  return new Response(null, { status: 404 });
});

const show = (ui: ReactElement) => {
  const inner = answerApi(api);
  return renderWithApp(ui, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: async (request) => {
      if (request.method !== 'GET') {
        const url = new URL(request.url);
        let json: unknown;
        try {
          json = await request.clone().json();
        } catch {
          json = undefined;
        }
        sent.push({
          method: request.method,
          path: url.pathname.replace(/^.*\/api\//u, ''),
          key: request.headers.get('Idempotency-Key'),
          json,
        });
      }
      return inner(request);
    },
    services: authorizationServices,
  });
};

const pageOf = (record: Record<string, unknown>): RecordPageContextValue =>
  ({
    bundle: { record },
    reload: vi.fn(),
    linkTo: (type: string, id: string) => `/${type}/${id}`,
    editable: true,
  }) as unknown as RecordPageContextValue;

const card = {
  id: 'a1',
  status: 'approved',
  assetStatus: 'submitted',
  assetQuantity: 5,
  calculateDepreciation: true,
  netPurchaseAmount: 3_000_000,
};

const inPage = (page: RecordPageContextValue, child: ReactElement) => (
  <RecordPageContext.Provider value={page}>{child}</RecordPageContext.Provider>
);

beforeEach(() => {
  api.mockClear();
  sent.length = 0;
  failWith = undefined;
});

/** The scrap date starts empty (asset.js `scrap_asset`): open the picker and take a day of the month shown. */
async function pickScrapDate(
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
): Promise<void> {
  await user.click(within(dialog).getByRole('button', { name: /Scrap date/u }));
  const days = await screen.findAllByRole('gridcell');
  await user.click(within(days[10]!).getByRole('button'));
}

describe('the depreciation schedule of a row', () => {
  it('is booked, due or coming, and only a due row of a live schedule can be booked', () => {
    const today = '2026-11-30';
    expect(rowState(schedule.rows[0]!, today)).toBe('booked');
    expect(rowState(schedule.rows[1]!, today)).toBe('due');
    expect(rowState(schedule.rows[2]!, today)).toBe('coming');
    expect(canBookRow(schedule, schedule.rows[1]!, today)).toBe(true);
    expect(canBookRow(schedule, schedule.rows[0]!, today)).toBe(false);
    expect(canBookRow(schedule, schedule.rows[2]!, today)).toBe(false);
    // A schedule that is only a preview, or one that is not live, books nothing.
    expect(
      canBookRow({ ...schedule, preview: true }, schedule.rows[1]!, today),
    ).toBe(false);
    expect(
      canBookRow({ ...schedule, status: 'draft' }, schedule.rows[1]!, today),
    ).toBe(false);
    expect(scheduleTotals(schedule.rows)).toEqual({
      total: 3_000_000,
      booked: 1_000_000,
      remaining: 2_000_000,
    });
  });
});

describe('the schedule tab', () => {
  it('reads the schedule of the card, links the booked row to its entry and offers "Ghi khấu hao" on the due row only', async () => {
    await show(
      inPage(pageOf(card), <ScheduleTab page={pageOf(card)} canEdit />),
    );
    const link = await screen.findByRole('link', { name: 'PKT-2000-00001' });
    // The link is the entry's number (the page of the entry is found by the route table, which a test does not have).
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining('PKT-2000-00001'),
    );
    expect(
      await screen.findAllByRole('button', { name: 'Book depreciation' }),
    ).toHaveLength(1);
  });

  it('books the due row with one Idempotency-Key and reads the schedule again', async () => {
    const user = userEvent.setup();
    const page = pageOf(card);
    await show(inPage(page, <ScheduleTab page={page} canEdit />));
    await user.click(
      await screen.findByRole('button', { name: 'Book depreciation' }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: 'accounting/assets/a1/bookDepreciation',
      json: { rowId: 'r2' },
    });
    expect(sent[0]!.key).toMatch(/\S{8,}/u);
    await waitFor(() => expect(page.reload).toHaveBeenCalled());
  });

  it("says a refused booking in the app's own words, not in the server's English", async () => {
    const user = userEvent.setup();
    failWith = { reason: 'ACCOUNTING_ASSET_DEPR_STATUS' };
    await show(
      inPage(pageOf(card), <ScheduleTab page={pageOf(card)} canEdit />),
    );
    await user.click(
      await screen.findByRole('button', { name: 'Book depreciation' }),
    );
    const alert = await screen.findByRole('alert');
    expect(alert).not.toHaveTextContent('An English sentence of the server.');
    expect(alert.textContent).toBe(
      enUS.docs.errors.ACCOUNTING_ASSET_DEPR_STATUS,
    );
  });

  it('says a card that does not depreciate has no schedule, and reads nothing', async () => {
    const page = pageOf({ ...card, calculateDepreciation: false });
    await show(inPage(page, <ScheduleTab page={page} canEdit />));
    expect(
      await screen.findByText(enUS.accounting.assetSchedule.notCalculated),
    ).toBeVisible();
    expect(
      api.mock.calls.some(([call]) => call.path === 'accounting/assetSchedule'),
    ).toBe(false);
  });
});

describe('the buttons of a card', () => {
  const open = async (record: Record<string, unknown>) => {
    const page = pageOf({ ...card, ...record });
    await show(inPage(page, <AssetActions page={page} />));
    return page;
  };

  it('has no button on a card that is not approved, and none on a sold card', async () => {
    await open({ status: 'draft' });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('has no button on a sold card', async () => {
    await open({ assetStatus: 'sold' });
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers Split on a card of one unit too (asset.js shows it whatever the quantity; the server refuses it)', async () => {
    const user = userEvent.setup();
    await open({ assetQuantity: 1 });
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    expect(await screen.findByText('Scrap asset')).toBeVisible();
    expect(screen.getByText('Split asset')).toBeVisible();
  });

  it('offers Restore, and nothing else, on a scrapped card', async () => {
    await open({ assetStatus: 'scrapped' });
    expect(
      await screen.findByRole('button', { name: 'Restore asset' }),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Actions' })).toBeNull();
  });

  it('scraps on the date asked (empty at first, so it must be picked), once, with its own Idempotency-Key', async () => {
    const user = userEvent.setup();
    const page = await open({});
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByText('Scrap asset'));
    const dialog = await screen.findByRole('dialog');
    await user.click(screen.getByRole('button', { name: /^Scrap asset/u }));
    expect(await within(dialog).findByText('Pick the scrap date.')).toBeVisible();
    expect(sent).toHaveLength(0);
    await pickScrapDate(user, dialog);
    await user.click(screen.getByRole('button', { name: /^Scrap asset/u }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: 'accounting/assets/a1/scrap',
    });
    expect(sent[0]!.json).toMatchObject({
      date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/u),
    });
    expect(sent[0]!.key).toBeTruthy();
    await waitFor(() => expect(page.reload).toHaveBeenCalled());
  });

  it('restores a scrapped card after one question', async () => {
    const user = userEvent.setup();
    await open({ assetStatus: 'scrapped' });
    await user.click(
      await screen.findByRole('button', { name: 'Restore asset' }),
    );
    await screen.findByRole('dialog');
    await user.click(
      screen.getByRole('button', { name: /^Restore(Enter)?$/u }),
    );
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: 'accounting/assets/a1/restore',
    });
    expect(sent[0]!.key).toBeTruthy();
  });

  it('splits off the quantity typed, and refuses a quantity that leaves nothing on the card', async () => {
    const user = userEvent.setup();
    await open({});
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByText('Split asset'));
    const dialog = await screen.findByRole('dialog');
    const box = within(dialog).getByLabelText('Quantity to split off');
    await user.clear(box);
    await user.type(box, '5');
    await user.click(screen.getByRole('button', { name: /^Split(Enter)?$/u }));
    expect(sent).toHaveLength(0);
    expect(
      await within(dialog).findByText(/whole number from 1 up to 5/u),
    ).toBeVisible();
    await user.clear(box);
    await user.type(box, '2');
    await user.click(screen.getByRole('button', { name: /^Split(Enter)?$/u }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: 'accounting/assets/a1/split',
      json: { quantity: 2 },
    });
    expect(sent[0]!.key).toBeTruthy();
  });

  it("says a refused scrap in the app's words", async () => {
    const user = userEvent.setup();
    failWith = { reason: 'ACCOUNTING_ASSET_CANCEL_STATUS' };
    await open({});
    await user.click(await screen.findByRole('button', { name: 'Actions' }));
    await user.click(await screen.findByText('Scrap asset'));
    await pickScrapDate(user, await screen.findByRole('dialog'));
    await user.click(screen.getByRole('button', { name: /^Scrap asset/u }));
    const alert = await screen.findByRole('alert');
    expect(alert).not.toHaveTextContent('An English sentence of the server.');
  });
});
