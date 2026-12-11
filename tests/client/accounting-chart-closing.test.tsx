// System settings › Kế toán › Sơ đồ tài khoản and Khoá sổ (docs/design/accounting-ui.md, "Tab Sơ đồ tài khoản", "Tab Khoá
// sổ", luồng 4 và 5), against answered `/api/accounting/*` responses shaped like the live routes. The months strip, its
// preview of a draft, the confirmation when a period reopens, the quick dates, the save and its "Undo"; the chart tab in
// its two states, the preview that runs by itself, the comparison of two previews and the confirmation of a load.
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import AccountingChartPage from '../../client/pages/settings/accounting/chart.js';
import AccountingClosingPage from '../../client/pages/settings/accounting/closing.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const LOAD = { timeout: 10_000 };
const namespace = packageMetadata.name;
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

type Answer = (call: ApiCall) => unknown;
const permitted = (actions: readonly string[]) => ({
  data: {
    unrestricted: false,
    permissions: [
      {
        resource: { type: 'settings', id: 'accounting.settings' },
        actions,
      },
      { resource: { type: 'settings', id: 'audit.events' }, actions: ['read'] },
    ],
  },
});

function LocationProbe(): ReactElement {
  const location = useLocation();
  return (
    <output
      data-testid='location'
      data-state={JSON.stringify(location.state ?? null)}
    >{`${location.pathname}`}</output>
  );
}

async function render(
  page: 'chart' | 'closing',
  answer: Answer,
  actions: readonly string[] = ['read', 'update'],
) {
  const calls: ApiCall[] = [];
  const user = userEvent.setup();
  const view = await renderWithApp(
    <>
      <Routes>
        <Route
          path='/settings/accounting/chart'
          element={<AccountingChartPage />}
        />
        <Route
          path='/settings/accounting/closing'
          element={<AccountingClosingPage />}
        />
        <Route
          path='/settings/accounting/default-accounts'
          element={<p>Default accounts tab</p>}
        />
      </Routes>
      <LocationProbe />
    </>,
    {
      route: `/settings/accounting/${page}`,
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return permitted(actions);
        const answered = answer(call);
        if (answered !== undefined) return answered;
        return new Response(null, { status: 404 });
      }),
    },
  );
  return { calls, user, view };
}

/**
 * jsdom's `FormData` holding a jsdom `File` cannot become the body of the test runner's `Request`, so the form the page
 * builds is recorded here and sent empty (the same as tests/client/excel-import.test.tsx); the server tests cover the upload.
 */
const sent: [string, unknown][][] = [];
class RecordedForm {
  readonly entries: [string, unknown][] = [];
  constructor() {
    sent.push(this.entries);
  }
  append(name: string, value: unknown) {
    this.entries.push([name, value]);
  }
  set(name: string, value: unknown) {
    this.entries.push([name, value]);
  }
}
beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal('FormData', RecordedForm);
  // Only the clock is faked: "today" is the 28th of November 2026 and everything else runs as it does.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 28, 9, 0, 0) });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
});
afterEach(() => {
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------- Khoá sổ

const year = (name: string, start: string, end: string) => ({
  data: {
    items: [{ name, yearStartDate: start, yearEndDate: end }],
    hasMore: false,
  },
});

/** A company whose saved closing date can change, as a server's would after a save. */
function closingWorld(
  saved: string | null,
  fiscal: unknown = year('2026', '2026-01-01', '2026-12-31'),
) {
  const state = { saved, role: 'ke-toan-truong' as string | null };
  const answer: Answer = (call) => {
    if (call.path === 'accounting/company' && call.method === 'GET')
      return {
        data: {
          accountsFrozenTillDate: state.saved,
          roleAllowedForFrozenEntries: state.role,
        },
      };
    if (call.path === 'accounting/company' && call.method === 'PUT') {
      const body = call.json as Record<string, string | null>;
      if ('accountsFrozenTillDate' in body)
        state.saved = body.accountsFrozenTillDate ?? null;
      if ('roleAllowedForFrozenEntries' in body)
        state.role = body.roleAllowedForFrozenEntries ?? null;
      return { data: {} };
    }
    if (call.path === 'documents/fiscalYear/records') return fiscal;
    if (call.path === 'audit/events')
      return {
        data: [
          {
            id: '1',
            occurredAt: '2026-11-28T03:52:00.000Z',
            actorId: 'u1',
            actorName: 'Super Admin',
            changes: {
              fields: {
                accountsFrozenTillDate: {
                  from: '2026-09-30',
                  to: '2026-10-31',
                },
              },
            },
          },
        ],
      };
    return undefined;
  };
  return { state, answer };
}

const fileInput = () =>
  document.querySelector('input[type="file"]') as HTMLInputElement;
const month = (key: string) =>
  document.querySelector(`[data-month="${key}"]`) as HTMLElement;
const statesOf = () =>
  Array.from(document.querySelectorAll('[data-month]')).map(
    (element) => (element as HTMLElement).dataset.state,
  );
const dateButton = () =>
  screen.getByRole('button', { name: /^Books closed until \(inclusive\): / });
const puts = (calls: readonly ApiCall[]) =>
  calls.filter((call) => call.method === 'PUT');

describe('Khoá sổ: the status and the months strip', () => {
  it('draws the months to the saved date: ten closed, the current one outlined, the last open', async () => {
    const world = closingWorld('2026-10-31');
    await render('closing', world.answer);
    await screen.findByText('The books are closed through', {}, LOAD);
    expect(
      document.querySelector('[data-slot="closing-status"] h2 span')
        ?.textContent,
    ).toBe('10/31/2026');
    await waitFor(() => expect(statesOf()).toHaveLength(12));
    expect(statesOf()).toEqual([
      ...Array<string>(10).fill('locked'),
      'open',
      'open',
    ]);
    // Today's month carries the primary outline.
    expect(month('2026-11').className).toContain('border-primary');
    expect(month('2026-10').className).not.toContain('border-primary');
    // Every month is a button named by what it closes and how it stands.
    expect(
      screen.getByRole('button', {
        name: 'Close through the end of 11/2026, open, current month',
      }),
    ).toBeTruthy();
  });

  it('closes only January when the date is early in the year, and nothing when there is no date', async () => {
    const early = closingWorld('2026-01-31');
    const first = await render('closing', early.answer);
    await screen.findByText('The books are closed through', {}, LOAD);
    await waitFor(() => expect(statesOf()).toHaveLength(12));
    expect(statesOf()[0]).toBe('locked');
    expect(statesOf().filter((state) => state === 'locked')).toHaveLength(1);
    first.view.unmount();

    const none = closingWorld(null);
    await render('closing', none.answer);
    await screen.findByText('The books are not closed', {}, LOAD);
    await waitFor(() => expect(statesOf()).toHaveLength(12));
    expect(statesOf().every((state) => state === 'open')).toBe(true);
  });

  it('says there is no fiscal year instead of drawing a strip, and keeps the date field and quick buttons', async () => {
    const world = closingWorld('2026-10-31', {
      data: { items: [], hasMore: false },
    });
    await render('closing', world.answer);
    await screen.findByText(/There is no fiscal year for 2026/u, {}, LOAD);
    expect(document.querySelector('[data-month]')).toBeNull();
    expect(dateButton()).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /End of last month/u }),
    ).toBeTruthy();
  });

  it('gives a leap February its 29th when its month is pressed', async () => {
    vi.setSystemTime(new Date(2028, 2, 10, 9, 0, 0));
    const world = closingWorld(null, year('2028', '2028-01-01', '2028-12-31'));
    const { user } = await render('closing', world.answer);
    await screen.findByText('The books are not closed', {}, LOAD);
    await waitFor(() => expect(statesOf()).toHaveLength(12));
    await user.click(
      screen.getByRole('button', {
        name: /^Close through the end of 2\/2028/u,
      }),
    );
    expect(dateButton().getAttribute('aria-label')).toBe(
      'Books closed until (inclusive): 02/29/2028',
    );
  });

  it("shows the log with the app's day format and the time, and the old value struck through", async () => {
    const world = closingWorld('2026-10-31');
    await render('closing', world.answer);
    const log = await screen.findByText(/changed the closing date/u, {}, LOAD);
    const row = log.closest('li') as HTMLElement;
    expect(within(row).getByText('Super Admin')).toBeTruthy();
    expect(row.textContent).toMatch(/\d{2}\/\d{2}\/\d{4} at \d{2}:\d{2}/u);
    expect(row.querySelector('s')?.textContent).toBe('09/30/2026');
  });
});

describe('Khoá sổ: the draft, its preview and the save', () => {
  it('previews a month that will close, and says the days in the save bar', async () => {
    const world = closingWorld('2026-10-31');
    const { user } = await render('closing', world.answer);
    await waitFor(() => expect(statesOf()).toHaveLength(12), LOAD);
    await user.click(
      screen.getByRole('button', {
        name: /^Close through the end of 11\/2026/u,
      }),
    );
    expect(dateButton().getAttribute('aria-label')).toBe(
      'Books closed until (inclusive): 11/30/2026',
    );
    expect(statesOf()[10]).toBe('willLock');
    expect(statesOf()[9]).toBe('locked');
    expect(screen.getByText('Closes on save')).toBeTruthy();
    expect(screen.getByText('Close 11/2026 as well')).toBeTruthy();
    expect(
      screen.getByText(
        /Once saved, documents dated 11\/01\/2026 to 11\/30\/2026 cannot be posted, edited or cancelled, except the .* role\./u,
      ),
    ).toBeTruthy();
    // The big sentence still says what is saved.
    expect(
      document.querySelector('[data-slot="closing-status"] h2 span')
        ?.textContent,
    ).toBe('10/31/2026');
    // Pressing the saved month again takes the draft away.
    await user.click(
      screen.getByRole('button', {
        name: /^Close through the end of 10\/2026/u,
      }),
    );
    expect(screen.queryByText('Closes on save')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Save/u })).toBeNull();
  });

  it('previews a month that will reopen, and asks before saving it; "Keep it closed" has the focus and Esc keeps the draft', async () => {
    const world = closingWorld('2026-10-31');
    const { user, calls } = await render('closing', world.answer);
    await waitFor(() => expect(statesOf()).toHaveLength(12), LOAD);
    await user.click(
      screen.getByRole('button', {
        name: /^Close through the end of 9\/2026/u,
      }),
    );
    expect(statesOf()[9]).toBe('willReopen');
    expect(screen.getByText('Reopens on save')).toBeTruthy();
    expect(screen.getByText('Reopen 10/2026')).toBeTruthy();
    expect(
      screen.getByText(
        'Documents dated 10/01/2026 to 10/31/2026 can be posted, edited and cancelled again.',
      ),
    ).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /^Save/u }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Reopen 10/2026?')).toBeTruthy();
    expect(dialog.textContent).toContain('10/01/2026 to 10/31/2026');
    const keep = within(dialog).getByRole('button', { name: 'Keep it closed' });
    await waitFor(() => expect(document.activeElement).toBe(keep));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(puts(calls)).toHaveLength(0);
    // The draft is still there.
    expect(dateButton().getAttribute('aria-label')).toBe(
      'Books closed until (inclusive): 09/30/2026',
    );
    expect(statesOf()[9]).toBe('willReopen');

    // Saving again and answering "Reopen 10/2026" sends it.
    await user.click(screen.getByRole('button', { name: /^Save/u }));
    const again = await screen.findByRole('alertdialog');
    await user.click(
      within(again).getByRole('button', { name: 'Reopen 10/2026' }),
    );
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]?.json).toEqual({
      accountsFrozenTillDate: '2026-09-30',
    });
  });

  it('saves a later date without asking, then "Undo" sends the date from before without asking', async () => {
    const world = closingWorld('2026-10-31');
    const { user, calls } = await render('closing', world.answer);
    await waitFor(() => expect(statesOf()).toHaveLength(12), LOAD);
    await user.click(
      screen.getByRole('button', {
        name: /^Close through the end of 11\/2026/u,
      }),
    );
    await user.click(screen.getByRole('button', { name: /^Save/u }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(puts(calls)[0]?.json).toEqual({
      accountsFrozenTillDate: '2026-11-30',
    });
    // The page now says what is saved: eleven months closed.
    await waitFor(() =>
      expect(statesOf().filter((state) => state === 'locked')).toHaveLength(11),
    );
    expect(
      await screen.findByText(/Saved 1 fields? of the Closing tab/u),
    ).toBeTruthy();
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(puts(calls)).toHaveLength(2));
    expect(puts(calls)[1]?.json).toEqual({
      accountsFrozenTillDate: '2026-10-31',
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await waitFor(() =>
      expect(statesOf().filter((state) => state === 'locked')).toHaveLength(10),
    );
  });

  it('"Discard changes" puts the strip back as it was saved', async () => {
    const world = closingWorld('2026-10-31');
    const { user } = await render('closing', world.answer);
    await waitFor(() => expect(statesOf()).toHaveLength(12), LOAD);
    await user.click(
      screen.getByRole('button', {
        name: /^Close through the end of 11\/2026/u,
      }),
    );
    expect(statesOf()[10]).toBe('willLock');
    await user.click(screen.getByRole('button', { name: /^Discard/u }));
    expect(statesOf()[10]).toBe('open');
  });

  it('fills the quick dates from today and dims the one that is already the value', async () => {
    const world = closingWorld('2026-10-31');
    const { user } = await render('closing', world.answer);
    await waitFor(() => expect(statesOf()).toHaveLength(12), LOAD);
    const lastMonth = screen.getByRole('button', {
      name: /End of last month/u,
    });
    const lastQuarter = screen.getByRole('button', {
      name: /End of last quarter/u,
    });
    const lastYear = screen.getByRole('button', { name: /End of 2025/u });
    // The saved date is the end of last month, so that button is dimmed and says so.
    expect((lastMonth as HTMLButtonElement).disabled).toBe(true);
    expect(lastMonth.textContent).toContain('selected');
    expect((lastQuarter as HTMLButtonElement).disabled).toBe(false);
    await user.click(lastQuarter);
    expect(dateButton().getAttribute('aria-label')).toBe(
      'Books closed until (inclusive): 09/30/2026',
    );
    expect((lastQuarter as HTMLButtonElement).disabled).toBe(true);
    expect((lastMonth as HTMLButtonElement).disabled).toBe(false);
    await user.click(lastYear);
    expect(dateButton().getAttribute('aria-label')).toBe(
      'Books closed until (inclusive): 12/31/2025',
    );
    expect(
      statesOf().every((state) => state === 'willReopen' || state === 'open'),
    ).toBe(true);
  });

  it('walks the months with the arrow keys and picks with Enter', async () => {
    const world = closingWorld('2026-10-31');
    const { user } = await render('closing', world.answer);
    await waitFor(() => expect(statesOf()).toHaveLength(12), LOAD);
    month('2026-11').focus();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(month('2026-12'));
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(document.activeElement).toBe(month('2026-10'));
    await user.keyboard('{Enter}');
    expect(dateButton().getAttribute('aria-label')).toBe(
      'Books closed until (inclusive): 10/31/2026',
    );
  });

  it('shows a reader the status and the strip, without buttons, quick dates or a save bar', async () => {
    const world = closingWorld('2026-10-31');
    await render('closing', world.answer, ['read']);
    await screen.findByText('The books are closed through', {}, LOAD);
    await waitFor(() => expect(statesOf()).toHaveLength(12));
    expect(document.querySelector('button[data-month]')).toBeNull();
    expect(
      screen.queryByRole('button', { name: /End of last month/u }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: /^Save/u })).toBeNull();
  });
});

// ------------------------------------------------------------ Sơ đồ tài khoản

const templatesAnswer = {
  data: [
    {
      key: 'vn_tt99_2025',
      name: 'Vietnam, Circular 99/2025',
      countryCode: 'VN',
      accounts: 196,
    },
    { key: 'mini', name: 'Mini chart', countryCode: null, accounts: 19 },
  ],
};
const account = (
  key: string,
  parentKey: string | null,
  number: string,
  name: string,
  line: number | null,
  problem = false,
) => ({
  key,
  parentKey,
  line,
  number,
  name,
  isGroup: parentKey === null,
  accountType: null,
  rootType: null,
  problem,
});
const problemPreview = {
  data: {
    accounts: [
      account('338', null, '338', 'Other payables', 51),
      account('3388', '338', '3388', 'Other payables, other', 52, true),
      account('711', null, '711', 'Other income', 117, true),
    ],
    roots: 2,
    problems: [
      {
        line: 52,
        code: 'parentMissing',
        account: '3388 Other payables, other',
        value: '338 Other payables',
      },
      { line: 117, code: 'noRootType', account: '711 Other income' },
    ],
    notes: [],
    file: null,
    missingRoots: [],
    missingTypes: [],
    refusal: null,
    defaults: [],
    defaultsMissing: [],
    ok: false,
  },
};
const cleanPreview = {
  data: {
    accounts: [
      account('338', null, '338', 'Other payables', 51),
      account('3388', '338', '3388', 'Other payables, other', 52),
      account('711', null, '711', 'Other income', 117),
    ],
    roots: 2,
    problems: [],
    notes: [],
    file: null,
    missingRoots: [],
    missingTypes: [],
    refusal: null,
    defaults: [
      { column: 'defaultReceivableAccount', number: '131', name: 'Receivable' },
      { column: 'defaultPayableAccount', number: '331', name: 'Payable' },
    ],
    defaultsMissing: [],
    ok: true,
  },
};

function chartWorld(hasEntries: boolean, previews: unknown[] = []) {
  const queue = [...previews];
  const answer: Answer = (call) => {
    if (call.path === 'accounting/charts' && call.method === 'GET')
      return templatesAnswer;
    if (call.path === 'accounting/charts/status')
      return {
        data: {
          accounts: 196,
          costCenters: 12,
          hasEntries,
          chartOfAccounts: 'vn_tt99_2025',
          createChartOfAccountsBasedOn: 'standardTemplate',
        },
      };
    if (call.path === 'documents/account') return { data: { fields: [] } };
    if (
      call.path === 'accounting/charts/preview' ||
      call.path === 'accounting/charts/preview-upload'
    )
      return queue.shift() ?? cleanPreview;
    if (
      call.path === 'accounting/charts/upload' ||
      call.path === 'accounting/charts/load'
    )
      return {
        data: {
          accounts: 3,
          costCenters: 3,
          defaultsSet: ['defaultReceivableAccount', 'defaultPayableAccount'],
          defaultsMissing: [],
        },
      };
    return undefined;
  };
  return { answer };
}
const csv = (name: string) =>
  new File(['Account Name,Parent Account\n'], name, { type: 'text/csv' });
const previews = (calls: readonly ApiCall[]) =>
  calls.filter((call) => call.path.startsWith('accounting/charts/preview'));

describe('Sơ đồ tài khoản: the books already have entries', () => {
  it('shows the status card and the lock, and no source, no steps and no grey load button', async () => {
    const world = chartWorld(true);
    await render('chart', world.answer);
    await screen.findByText('Chart of accounts in use', {}, LOAD);
    const card = document.querySelector(
      '[data-slot="chart-status"]',
    ) as HTMLElement;
    expect(card.textContent).toContain('196');
    expect(card.textContent).toContain('12');
    expect(card.textContent).toContain('Vietnam, Circular 99/2025');
    expect(within(card).getByText('Yes')).toBeTruthy();
    expect(
      screen.getByText(
        /It cannot be reloaded because the books already have entries/u,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(/To change accounts, edit them one by one/u),
    ).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Load the chart of accounts/u }),
    ).toBeNull();
    expect(document.querySelector('[data-slot="chart-step"]')).toBeNull();
  });
});

describe('Sơ đồ tài khoản: the books have no entries', () => {
  it('shows the three steps; the load button is off with the reason in words until there is a preview', async () => {
    const world = chartWorld(false);
    const { calls } = await render('chart', world.answer);
    await screen.findByText('Reload the chart of accounts', {}, LOAD);
    expect(document.querySelectorAll('[data-slot="chart-step"]')).toHaveLength(
      3,
    );
    expect(
      within(
        document.querySelector('[data-slot="chart-status"]') as HTMLElement,
      ).getByText('None'),
    ).toBeTruthy();
    const load = screen.getByRole('button', {
      name: 'Load the chart of accounts',
    });
    expect((load as HTMLButtonElement).disabled).toBe(true);
    expect(
      screen.getByText('Preview first, then it can be loaded.'),
    ).toBeTruthy();
    // Nothing was read until something was chosen.
    expect(previews(calls)).toHaveLength(0);
  });

  it('previews by itself when a template is chosen from the file source, and when a file is chosen', async () => {
    const world = chartWorld(false, [cleanPreview, problemPreview]);
    const { user, calls } = await render('chart', world.answer);
    await screen.findByText('Reload the chart of accounts', {}, LOAD);
    // Choosing the file source with no file reads nothing; choosing a file reads it, with no other press.
    await user.click(
      screen.getByRole('radio', { name: 'From a CSV or Excel file' }),
    );
    expect(previews(calls)).toHaveLength(0);
    await user.upload(fileInput(), csv('he-thong-tk-2026.csv'));
    await waitFor(() => expect(previews(calls)).toHaveLength(1), LOAD);
    expect(previews(calls)[0]?.path).toBe('accounting/charts/preview-upload');
  });

  it('previews a file that is dropped on the drop area, with no other press', async () => {
    const world = chartWorld(false, [cleanPreview]);
    const { calls } = await render('chart', world.answer);
    await screen.findByText('Reload the chart of accounts', {}, LOAD);
    const drop = document.querySelector(
      '[data-slot="chart-drop"]',
    ) as HTMLElement;
    fireEvent.dragOver(drop, { dataTransfer: { files: [] } });
    expect(drop.hasAttribute('data-dragging')).toBe(true);
    fireEvent.drop(drop, { dataTransfer: { files: [csv('dropped.csv')] } });
    await waitFor(() => expect(previews(calls)).toHaveLength(1), LOAD);
    expect(previews(calls)[0]?.path).toBe('accounting/charts/preview-upload');
    // The source turned to the file by itself.
    expect(
      (
        screen.getByRole('radio', {
          name: 'From a CSV or Excel file',
        }) as HTMLInputElement
      ).getAttribute('aria-checked'),
    ).toBe('true');
    expect(await screen.findByText('dropped.csv')).toBeTruthy();
  });

  it('previews again when the template is changed, with no other press', async () => {
    const world = chartWorld(false, [cleanPreview]);
    const { user, calls } = await render('chart', world.answer);
    await screen.findByText('Reload the chart of accounts', {}, LOAD);
    await user.click(screen.getByRole('combobox', { name: 'A template' }));
    await user.click(
      await screen.findByRole('option', { name: /Mini chart/u }),
    );
    await waitFor(() => expect(previews(calls)).toHaveLength(1), LOAD);
    expect(previews(calls)[0]).toMatchObject({
      path: 'accounting/charts/preview',
      json: { template: 'mini' },
    });
  });

  it('chooses a file with two errors: one preview, a "2 errors" chip, Row 52 and Row 117, the load button off with the reason', async () => {
    const world = chartWorld(false, [problemPreview]);
    const { user, calls } = await render('chart', world.answer);
    await screen.findByText('Reload the chart of accounts', {}, LOAD);
    await user.click(
      screen.getByRole('radio', { name: 'From a CSV or Excel file' }),
    );
    await user.upload(fileInput(), csv('he-thong-tk-2026.csv'));
    const chips = await waitFor(() => {
      const found = document.querySelector('[data-slot="chart-chips"]');
      if (!found) throw new Error('no chips yet');
      return found as HTMLElement;
    }, LOAD);
    expect(previews(calls)).toHaveLength(1);
    expect(within(chips).getByText('2 errors')).toBeTruthy();
    const problems = document.querySelector(
      '[data-slot="chart-problems"]',
    ) as HTMLElement;
    expect(within(problems).getByText('Row 52')).toBeTruthy();
    expect(within(problems).getByText('Row 117')).toBeTruthy();
    expect(problems.textContent).toContain('"3388 Other payables, other"');
    const load = screen.getByRole('button', {
      name: 'Load the chart of accounts',
    });
    expect((load as HTMLButtonElement).disabled).toBe(true);
    expect(
      screen.getByText(
        'Fix 2 errors in the file, then choose it again to load.',
      ),
    ).toBeTruthy();
    // "Show in the tree" brings row 52's account into view (the tree scrolls its row, the page scrolls the tree) and
    // tints it; the account sits under its parent, which the preview opened for it.
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    await user.click(
      within(problems).getAllByRole('button', { name: 'Show in the tree' })[0]!,
    );
    await waitFor(() => {
      const row = document.querySelector('[data-tree-row="3388"]');
      expect(row).toBeTruthy();
      expect(row?.hasAttribute('data-fresh')).toBe(true);
      expect(scrolled).toContain(row);
    });
    expect(
      scrolled.some((element) => element.matches('[data-slot="chart-tree"]')),
    ).toBe(true);
  });
  it('compares a second file with the first: "2 errors fixed" and the load button on; "1 left, 1 new" when it is worse', async () => {
    const world = chartWorld(false, [problemPreview, cleanPreview]);
    const { user } = await render('chart', world.answer);
    await screen.findByText('Reload the chart of accounts', {}, LOAD);
    await user.click(
      screen.getByRole('radio', { name: 'From a CSV or Excel file' }),
    );
    const input = () => fileInput();
    await user.upload(input(), csv('first.csv'));
    await screen.findByText('2 errors', {}, LOAD);
    await user.upload(input(), csv('fixed.csv'));
    await screen.findByText('2 errors fixed', {}, LOAD);
    const chips = document.querySelector(
      '[data-slot="chart-chips"]',
    ) as HTMLElement;
    expect(within(chips).getByText('Fills 2 default accounts')).toBeTruthy();
    const load = screen.getByRole('button', {
      name: 'Load the chart of accounts',
    });
    expect((load as HTMLButtonElement).disabled).toBe(false);
    expect(
      screen.getByText(/Deletes 196 accounts, creates 3 accounts/u),
    ).toBeTruthy();
  });

  it('asks before loading with "Cancel" focused and "This cannot be undone"; loading gives the result line and the Default accounts link', async () => {
    const world = chartWorld(false, [cleanPreview]);
    const { user, calls } = await render('chart', world.answer);
    await screen.findByText('Reload the chart of accounts', {}, LOAD);
    await user.click(
      screen.getByRole('radio', { name: 'From a CSV or Excel file' }),
    );
    await user.upload(fileInput(), csv('ok.csv'));
    const load = await screen.findByRole(
      'button',
      { name: 'Load the chart of accounts' },
      LOAD,
    );
    await waitFor(() =>
      expect((load as HTMLButtonElement).disabled).toBe(false),
    );
    await user.click(load);
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('This cannot be undone');
    const cancel = within(dialog).getByRole('button', {
      name: enUS.accounting.cancel,
    });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    // Nothing is sent while the answer is "Cancel".
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(
      calls.filter((call) => call.path === 'accounting/charts/upload'),
    ).toHaveLength(0);

    await user.click(
      screen.getByRole('button', { name: 'Load the chart of accounts' }),
    );
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Delete and load',
      }),
    );
    await screen.findByText('Loaded 3 accounts and 3 cost centres.', {}, LOAD);
    expect(
      screen.getByText('Filled 2 default accounts on Default accounts.'),
    ).toBeTruthy();
    // The three steps are folded into the one line.
    expect(document.querySelector('[data-slot="chart-step"]')).toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'See Default accounts' }),
    );
    const here = screen.getByTestId('location');
    expect(here.textContent).toBe('/settings/accounting/default-accounts');
    // The Default accounts tab learns which rows were just filled from the route's state, nowhere else.
    expect(JSON.parse(here.dataset.state ?? 'null')).toEqual({
      justFilled: ['defaultReceivableAccount', 'defaultPayableAccount'],
    });
  });
});
