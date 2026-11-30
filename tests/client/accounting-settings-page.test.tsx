// System settings › Kế toán › Công ty and Thiết lập (docs/design/accounting-ui.md, "Tab Công ty", "Tab Thiết lập", "Giải
// thích bằng lời thường", "Tìm cài đặt", luồng 3), against answered `/api/accounting/*` responses shaped like the live
// routes: every row is there and is in the search catalogue and the other way round, every "Giải thích" has its three
// parts in three languages, the two tax flags are one choice, the ageing limits are checked in the browser, a reader
// gets text and no bar, and a refused save puts every message on its row and walks to it.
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
import { screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { Navigate, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { settingsIndexSources } from '#components/settings-form';

import enUS from '../../client/locales/en-US.js';
import * as enWords from '../../client/locales/accounting-settings/en-US.js';
import * as viWords from '../../client/locales/accounting-settings/vi-VN.js';
import * as zhWords from '../../client/locales/accounting-settings/zh-CN.js';
import AccountingCompanyPage from '../../client/pages/settings/accounting/company.js';
import {
  COMPANY_GROUPS,
  LINK_KINDS,
  SETTINGS_GROUPS,
  UNEXPLAINED,
} from '../../client/pages/settings/accounting/fields.js';
import '../../client/pages/settings/accounting/routes.js';
import { buildAccountingIndex } from '../../client/pages/settings/accounting/search-index.js';
import AccountingAccountsSettingsPage from '../../client/pages/settings/accounting/settings.js';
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

const OPTIONS: Record<
  string,
  {
    id: string;
    code: string;
    name: string;
    active: boolean;
    number?: string;
    rootType?: string;
  }
> = {
  a131: {
    id: 'a131',
    code: '131',
    name: 'Phải thu của khách hàng',
    active: true,
    number: '131',
    rootType: 'asset',
  },
  a331: {
    id: 'a331',
    code: '331',
    name: 'Phải trả cho người bán',
    active: true,
    number: '331',
    rootType: 'liability',
  },
  a511: {
    id: 'a511',
    code: '511',
    name: 'Doanh thu bán hàng',
    active: true,
    number: '511',
    rootType: 'income',
  },
  cc1: { id: 'cc1', code: 'Chinh', name: 'Chính', active: true },
  pt1: { id: 'pt1', code: 'pt1', name: 'Trả 50% khi đặt', active: true },
};

const COMPANY = {
  companyName: 'Công ty Minh An',
  taxId: '0312345673',
  defaultCurrency: 'VND',
  costCenter: 'cc1',
  defaultReceivableAccount: 'a131',
  defaultPayableAccount: 'a331',
  creditLimit: 500_000_000,
  paymentTerms: 'pt1',
  defaultIncomeAccount: 'a511',
  defaultExpenseAccount: null,
  defaultDiscountAccount: null,
  writeOffAccount: null,
  bankChargesAccount: null,
  defaultCashAccount: null,
  defaultBankAccount: null,
  roundOffAccount: null,
  roundOffCostCenter: 'cc1',
  roundOffForOpening: null,
  bookAdvancePaymentsInSeparatePartyAccount: true,
  defaultAdvanceReceivedAccount: null,
  defaultAdvancePaidAccount: null,
  reconcileOnAdvancePaymentDate: false,
  reconciliationTakesEffectOn: 'oldestOfInvoiceOrAdvance',
  accountsFrozenTillDate: null,
  roleAllowedForFrozenEntries: null,
  defaultDeferredRevenueAccount: null,
  defaultDeferredExpenseAccount: null,
};

const SETTINGS = {
  checkSupplierInvoiceUniqueness: false,
  unlinkPaymentOnCancellationOfInvoice: true,
  confirmBeforeResettingPostingDate: true,
  enableDiscountsAndMargin: false,
  enableDiscountAccounting: false,
  previewMode: false,
  addTaxesFromItemTaxTemplate: true,
  addTaxesFromTaxesAndChargesTemplate: false,
  roundRowWiseTax: false,
  bookTaxDiscountLoss: false,
  creditController: null,
  enableOverdueBillingThreshold: true,
  roleAllowedToBypassOverdueBilling: null,
  showBalanceInCoa: true,
  mergeSimilarAccountHeads: false,
  ignoreIsOpeningCheckForReporting: false,
  enableImmutableLedger: false,
  ignoreAccountClosingBalance: false,
  enableAccountingDimensions: false,
  disableIncludeDimensions: false,
  pcvJobTimeout: 3600,
  roundingMethod: 'bankers',
  defaultAgeingRange: '30, 60, 90, 120',
  generalLedgerRemarksLength: 200,
  receivablePayableRemarksLength: 0,
  // The switch of the deferral journal is on, so the row under it is drawn (the overdue band below is on for the same reason).
  automaticallyProcessDeferredAccountingEntry: true,
  bookDeferredEntriesBasedOn: 'days',
  bookDeferredEntriesViaJournalEntry: true,
  submitJournalEntries: false,
};

type Answer = (call: ApiCall) => unknown;
const permitted = (actions: readonly string[]) => ({
  data: {
    unrestricted: false,
    permissions: [
      { resource: { type: 'settings', id: 'accounting.settings' }, actions },
    ],
  },
});

async function render(
  page: 'company' | 'settings',
  options: {
    actions?: readonly string[];
    put?: (call: ApiCall) => unknown;
    company?: Record<string, unknown>;
    settings?: Record<string, unknown>;
    /** The route state the page is reached with, as the Sơ đồ tab sends it after a load. */
    state?: unknown;
  } = {},
) {
  const calls: ApiCall[] = [];
  const user = userEvent.setup();
  const answer: Answer = (call) => {
    if (call.path === 'authorization/permissions')
      return permitted(options.actions ?? ['read', 'update']);
    if (call.method === 'PUT') return options.put?.(call) ?? { data: {} };
    if (call.path === 'accounting/company')
      return { data: options.company ?? COMPANY };
    if (call.path === 'accounting/settings')
      return { data: { ...SETTINGS, ...options.settings } };
    if (call.path === 'accounting/company/suggestions') return { data: {} };
    if (call.path.startsWith('accounting/options/')) {
      const query = (call.query ?? {}) as Record<string, string>;
      const kind = call.path.split('/').at(-1);
      // No account of the use "Round Off for Opening" exists: that row has nothing to choose from.
      if (query.accountType === 'roundOffForOpening') return { data: [] };
      const all = Object.values(OPTIONS).filter((option) =>
        kind === 'costCenter'
          ? option.id.startsWith('cc')
          : kind === 'paymentTermsTemplate'
            ? option.id.startsWith('pt')
            : option.id.startsWith('a'),
      );
      return {
        data: query.ids
          ? all.filter((option) => query.ids!.split(',').includes(option.id))
          : all,
      };
    }
    return undefined;
  };
  const view = await renderWithApp(
    <Routes>
      <Route
        path='/settings/accounting/company'
        element={<AccountingCompanyPage />}
      />
      <Route
        path='/settings/accounting/settings'
        element={<AccountingAccountsSettingsPage />}
      />
      <Route
        path='/start'
        element={
          <Navigate
            to='/settings/accounting/company'
            state={options.state}
            replace
          />
        }
      />
      <Route path='/settings/accounting/closing' element={<p>Closing tab</p>} />
    </Routes>,
    {
      route:
        options.state === undefined ? `/settings/accounting/${page}` : '/start',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        return answer(call) ?? new Response(null, { status: 404 });
      }),
    },
  );
  return { calls, user, view };
}

/** The tab's rows are drawn: its data has come. */
const loaded = () =>
  waitFor(
    () =>
      expect(
        document.querySelectorAll('[data-slot="setting-row"]').length,
      ).toBeGreaterThan(3),
    LOAD,
  );
const rowIds = (): string[] =>
  Array.from(document.querySelectorAll('[data-slot="setting-row"]')).map(
    (row) => (row as HTMLElement).dataset.settingId!,
  );
const row = (id: string): HTMLElement =>
  document.querySelector(`[data-setting-id="${id}"]`) as HTMLElement;
const puts = (calls: readonly ApiCall[]) =>
  calls.filter((call) => call.method === 'PUT');

const scrolled: Element[] = [];
beforeEach(() => {
  scrolled.length = 0;
  // jsdom has no layout: the page's walk to a row is recorded instead.
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the rows and the search catalogue', () => {
  const index = buildAccountingIndex(
    ((key: string) => key) as never,
    () => true,
  );
  const tabRows = (tab: string) =>
    index.filter((entry) => entry.tab === tab).map((entry) => entry.id);

  it('Công ty draws the 33 rows of the table in its nine groups, and each is in the catalogue', async () => {
    await render('company');
    await loaded();
    const drawn = rowIds();
    const declared = COMPANY_GROUPS.flatMap((group) => group.rows);
    expect(declared).toHaveLength(33);
    expect(new Set(drawn)).toEqual(new Set(declared));
    expect(new Set(tabRows('accountingCompany'))).toEqual(new Set(declared));
    expect(document.querySelectorAll('[data-settings-group]')).toHaveLength(9);
    // The company has the three rows of a switch's band on, so all of them are drawn.
    expect(drawn).toContain('defaultAdvancePaidAccount');
  });

  it('Thiết lập draws the 43 rows in the groups, the role that bypasses the block under its switch, and each is in the catalogue', async () => {
    await render('settings');
    await loaded();
    const declared = SETTINGS_GROUPS.flatMap((group) => group.rows);
    expect(declared).toHaveLength(43);
    // The overdue block is on in the fixture, so its role row is drawn under it.
    expect(new Set(rowIds())).toEqual(new Set(declared));
    expect(new Set(tabRows('accountingAccountsSettings'))).toEqual(
      new Set(declared),
    );
    const switchRow = row('enableOverdueBillingThreshold');
    const band = document.querySelector('[data-slot="reveal-rows"]')!;
    expect(
      switchRow.compareDocumentPosition(band) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(band.contains(row('roleAllowedToBypassOverdueBilling'))).toBe(true);
  });

  it('hides the rows that depend on a switch while it is off, without losing their values', async () => {
    await render('company', {
      company: {
        ...COMPANY,
        bookAdvancePaymentsInSeparatePartyAccount: false,
      },
    });
    await loaded();
    expect(rowIds()).not.toContain('defaultAdvanceReceivedAccount');
    expect(rowIds()).toContain('reconciliationTakesEffectOn');
  });

  it('puts the chart template and the two closing rows in the catalogue for their tabs', () => {
    expect(tabRows('accountingChartLoader')).toEqual(['chartTemplate']);
    expect(tabRows('accountingClosing')).toEqual([
      'accountsFrozenTillDate',
      'roleAllowedForFrozenEntries',
    ]);
  });

  it('is registered for Ctrl K with the address each entry opens', () => {
    const source = settingsIndexSources().find(
      (item) => item.id === 'accounting',
    )!;
    expect(source).toBeTruthy();
    expect(
      source.pathOf({ ...index[0]!, tab: 'accountingAccountsSettings' }),
    ).toBe('/settings/accounting/settings');
  });
});

describe('"Giải thích" in three languages', () => {
  const rows = [
    ...COMPANY_GROUPS.flatMap((group) => group.rows),
    ...SETTINGS_GROUPS.flatMap((group) => group.rows),
  ].filter((name) => !(UNEXPLAINED as readonly string[]).includes(name));

  for (const [language, words] of [
    ['English', enWords],
    ['Vietnamese', viWords],
    ['Chinese', zhWords],
  ] as const) {
    it(`has use, change and example for every row that has the button, in ${language}`, () => {
      const explain = words.explain as unknown as Record<
        string,
        { use?: string; change?: string; example?: string } | string
      >;
      expect(typeof explain.accountChange).toBe('string');
      for (const name of rows) {
        const entry = explain[name] as {
          use?: string;
          change?: string;
          example?: string;
        };
        expect(entry?.use, `${name} use`).toBeTruthy();
        expect(entry?.example, `${name} example`).toBeTruthy();
        // A default account takes the common "change" sentence; every other row has its own.
        if (LINK_KINDS[name] !== 'account')
          expect(entry?.change, `${name} change`).toBeTruthy();
      }
    });
  }

  it('opens the three parts under a row and closes them again', async () => {
    const { user } = await render('company');
    await loaded();
    const receivable = row('defaultReceivableAccount');
    await user.click(
      within(receivable).getByRole('button', { name: /Explain/ }),
    );
    const parts = receivable.querySelector('[data-slot="explanation"]')!;
    expect(parts.textContent).toContain(
      enWords.explain.defaultReceivableAccount.use,
    );
    // An account's "change" is the common sentence.
    expect(parts.textContent).toContain(enWords.explain.accountChange);
    expect(parts.textContent).toContain(
      enWords.explain.defaultReceivableAccount.example,
    );
    await user.click(
      within(receivable).getByRole('button', { name: /Explain/ }),
    );
    expect(receivable.querySelector('[data-slot="explanation"]')).toBeNull();
  });
});

describe('the tax choice', () => {
  it('maps the three choices to the two flags the server keeps', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    const group = screen.getByRole('radiogroup', {
      name: enWords.settings.taxSource.label,
    });
    expect(
      within(group).getByRole('radio', { name: /From the item/ }),
    ).toBeChecked();

    await user.click(
      within(group).getByRole('radio', { name: /sales or purchase tax/ }),
    );
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]!.json).toEqual({
      addTaxesFromItemTaxTemplate: false,
      addTaxesFromTaxesAndChargesTemplate: true,
    });

    await user.click(within(group).getByRole('radio', { name: /Do not add/ }));
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(2));
    expect(puts(calls)[1]!.json).toEqual({
      addTaxesFromItemTaxTemplate: false,
    });
  });
});

describe('the ageing limits', () => {
  const box = (n: number) =>
    document.getElementById(`settings-ageing-${n}`) as HTMLInputElement;

  it('draws a box for each limit and the ranges they make, and saves the old text', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    expect([1, 2, 3, 4].map((n) => box(n).value)).toEqual([
      '30',
      '60',
      '90',
      '120',
    ]);
    const chips = Array.from(
      document.querySelectorAll('[data-slot="ageing-preview"] li'),
    ).map((chip) => chip.textContent);
    expect(chips).toEqual([
      '0 to 30',
      '31 to 60',
      '61 to 90',
      '91 to 120',
      'over 120 days',
    ]);
    await user.click(screen.getByRole('button', { name: '+ Limit' }));
    await waitFor(() => expect(box(5)).toBeTruthy());
    expect(box(5).value).toBe('150');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]!.json).toEqual({
      defaultAgeingRange: '30, 60, 90, 120, 150',
    });
  });

  it('marks a limit that does not grow on its row after the box is left, and does not send it', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    await user.clear(box(3));
    await user.type(box(3), '40');
    await user.tab();
    const ageing = row('defaultAgeingRange');
    await waitFor(() => expect(ageing.dataset.invalid).toBe('true'));
    expect(ageing.textContent).toContain('Limit 3 is not larger');
    expect(box(3)).toHaveAttribute('aria-invalid', 'true');
    // Lưu does not send what the browser knows is wrong.
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    expect(puts(calls)).toHaveLength(0);
    expect(row('defaultAgeingRange').contains(document.activeElement)).toBe(
      true,
    );
  });

  it('removes a limit with its × when there is more than one', async () => {
    const { user } = await render('settings');
    await loaded();
    await user.click(screen.getByRole('button', { name: 'Remove limit 2' }));
    expect([1, 2, 3].map((n) => box(n).value)).toEqual(['30', '90', '120']);
  });
});

describe('just filled by a chart load', () => {
  it('says "Just filled" on the rows the Sơ đồ tab names in the route state, and on no other', async () => {
    await render('company', {
      state: { justFilled: ['defaultReceivableAccount'] },
    });
    await loaded();
    expect(
      row('defaultReceivableAccount').querySelector('[data-slot="filled-chip"]')
        ?.textContent,
    ).toBe('Just filled');
    expect(
      row('defaultPayableAccount').querySelector('[data-slot="filled-chip"]'),
    ).toBeNull();
  });
});

describe('a reader', () => {
  it('sees text where the controls were, and no bar to save', async () => {
    await render('company', { actions: ['read'] });
    await loaded();
    expect(
      document.querySelectorAll(
        '[data-slot="setting-row"] input, [data-slot="setting-row"] [role="combobox"], [data-slot="setting-row"] [role="switch"]',
      ),
    ).toHaveLength(0);
    // The account is read as number and name.
    await waitFor(() =>
      expect(row('defaultReceivableAccount').textContent).toContain(
        'Phải thu của khách hàng',
      ),
    );
    expect(row('companyName').textContent).toContain('Công ty Minh An');
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
    // The index of groups is still there.
    expect(document.querySelector('[data-slot="group-index"]')).toBeTruthy();
  });

  it('reads the settings tab as text too', async () => {
    await render('settings', { actions: ['read'] });
    await loaded();
    expect(
      document.querySelectorAll('[data-slot="setting-row"] input'),
    ).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
  });
});

describe('an empty account row', () => {
  it('says why when the catalog has nothing for it, with a link to the chart, and says nothing for a row that has choices', async () => {
    await render('company');
    await loaded();
    const note = await waitFor(() => {
      const found = row('roundOffForOpening').querySelector(
        '[data-slot="no-choices"]',
      );
      expect(found).toBeTruthy();
      return found!;
    }, LOAD);
    expect(note.textContent).toContain(
      'The system has no account of type Round Off for Opening',
    );
    expect(note.querySelector('a')?.getAttribute('href')).toBe(
      '/accounting/chart',
    );
    // "Missing 1" in the index of groups: only the rounding group counts, and only what is left empty.
    expect(
      document.querySelector('[data-index-item="company-group-rounding"]')
        ?.textContent,
    ).toContain('2 missing');
    // A row that is empty but has choices (the cash account) carries no such note.
    expect(
      row('defaultCashAccount').querySelector('[data-slot="no-choices"]'),
    ).toBeNull();
  });
});

describe('a refused save (flow 3)', () => {
  it('puts the message on the row of a field that was not edited, goes to it and counts it in the index and the bar', async () => {
    const { user, calls } = await render('company', {
      put: () =>
        Response.json(
          {
            error: {
              code: 400,
              status: 'INVALID_ARGUMENT',
              message: 'The payment terms template is off.',
              reason: 'ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID',
              fieldViolations: [
                {
                  field: 'paymentTerms',
                  reason: 'ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID',
                  description: 'off',
                },
              ],
            },
          },
          { status: 400 },
        ),
    });
    await loaded();
    // Edit a field that is not the refused one.
    const name = document.getElementById('company-taxId') as HTMLInputElement;
    await user.clear(name);
    await user.type(name, '0312345674');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));

    const terms = row('paymentTerms');
    await waitFor(() => expect(terms.dataset.invalid).toBe('true'));
    expect(terms.textContent).toContain(
      enWords.refusals.ACCOUNTING_COMPANY_PAYMENT_TERMS_INVALID,
    );
    // The page scrolled to that row and put the caret in its control, though it holds no "Edited" mark.
    await waitFor(() => expect(scrolled).toContain(terms));
    await waitFor(() =>
      expect(terms.contains(document.activeElement)).toBe(true),
    );
    expect(terms.querySelector('[data-slot="changed-chip"]')).toBeNull();
    // The index of groups says "1 errors" at Công nợ, and the bar's text button says how many fields to fix.
    expect(
      document.querySelector('[data-index-item="company-group-credit"]')
        ?.textContent,
    ).toContain('1 errors');
    expect(
      screen.getByRole('button', { name: '1 fields to fix before saving' }),
    ).toBeTruthy();
    // The value being edited is kept.
    expect(name.value).toBe('0312345674');
    // Clearing the field clears its message at once.
    await user.click(
      within(terms).getByRole('button', { name: /Clear|Remove|×/i }),
    );
    await waitFor(() => expect(terms.dataset.invalid).toBeUndefined());
  });
});

describe('the search finds a value that is set', () => {
  it('finds "Receivable account" by typing 131', async () => {
    const { user } = await render('company');
    await loaded();
    const box = screen.getByPlaceholderText('Search settings');
    await user.type(box, '131');
    expect(
      await screen.findByRole('option', { name: /Receivable account/ }, LOAD),
    ).toBeTruthy();
  });
});

describe('the rows of the period closing (B10)', () => {
  it('asks before the immutable ledger is turned on, and sends nothing when it is kept off', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    await user.click(
      within(row('enableImmutableLedger')).getByRole('switch'),
    );
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(enWords.settings.immutable.title);
    await user.click(
      within(dialog).getByRole('button', {
        name: enWords.settings.immutable.keep,
      }),
    );
    expect(puts(calls)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: enWords.settings.immutable.ok,
      }),
    );
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]!.json).toEqual({ enableImmutableLedger: true });
  });

  it('turning the immutable ledger off asks nothing', async () => {
    const { user, calls } = await render('settings', { settings: { enableImmutableLedger: true } });
    await loaded();
    await user.click(
      within(row('enableImmutableLedger')).getByRole('switch'),
    );
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(puts(calls)[0]!.json).toEqual({ enableImmutableLedger: false });
  });

  it('saves the closing job timeout as a number of seconds and the closing balances switch as a flag', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    const box = document.getElementById(
      'settings-pcvJobTimeout',
    ) as HTMLInputElement;
    expect(box.value).toBe('3600');
    await user.clear(box);
    await user.type(box, '1800');
    await user.click(
      within(row('ignoreAccountClosingBalance')).getByRole('switch'),
    );
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]!.json).toEqual({
      pcvJobTimeout: 1800,
      ignoreAccountClosingBalance: true,
    });
  });
});
