// System settings › Kế toán › Công ty, Tài khoản mặc định and Thiết lập (docs/design/thiet-lap-cong-ty.md;
// docs/design/accounting-ui.md, "Giải
// thích bằng lời thường", "Tìm cài đặt", luồng 3), against answered `/api/accounting/*` responses shaped like the live
// routes: every row is there and is in the search catalogue and the other way round, the two tax flags are one choice, the ageing limits are checked in the browser, a reader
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
import AccountingCompanyPage from '../../client/pages/settings/accounting/company.js';
import AccountingDefaultAccountsPage from '../../client/pages/settings/accounting/default-accounts.js';
import {
  COMPANY_GROUPS,
  COMPANY_ROWS_IN_SETTINGS,
  DEFAULT_ACCOUNT_GROUPS,
  SETTINGS_GROUPS,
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
  address: '12 Nguyễn Huệ',
  phoneNo: null,
  email: null,
  website: null,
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
  deleteLinkedLedgerEntries: false,
  ignoreAccountClosingBalance: false,
  fetchPaymentScheduleInPaymentRequest: true,
  createPrInDraftStatus: true,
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

/** The number settings, the company page's "Cách hiện số" group (`settings/system`). */
const NUMBERS = {
  roundingMethod: 'bankers',
  numberFormat: 'dotComma2',
  useNumberFormatFromCurrency: false,
  currencyPrecision: 0,
  floatPrecision: 3,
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
  page: 'company' | 'default-accounts' | 'settings',
  options: {
    actions?: readonly string[];
    put?: (call: ApiCall) => unknown;
    company?: Record<string, unknown>;
    /** What `erp/settingsFigures/companyLog` answers. */
    log?: unknown;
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
    if (call.path === 'settings/system') return { data: NUMBERS };
    if (call.path === 'erp/settingsFigures/companyLog')
      return options.log ?? { data: [], meta: { nextCursor: null } };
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
        path='/settings/accounting/default-accounts'
        element={<AccountingDefaultAccountsPage />}
      />
      <Route
        path='/settings/accounting/settings'
        element={<AccountingAccountsSettingsPage />}
      />
      <Route
        path='/start'
        element={
          <Navigate
            to='/settings/accounting/default-accounts'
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

  it('Công ty draws its eleven rows and the five number rows in three groups with no index, and each company row is in the catalogue', async () => {
    await render('company');
    await loaded();
    const declared = COMPANY_GROUPS.flatMap((group) => group.rows);
    // The default letter heads are not on this page: they are chosen in In ấn by the "Mặc định" mark of each use.
    expect(declared).toEqual([
      'companyName',
      'taxId',
      'address',
      'country',
      'vatMethod',
      'defaultCurrency',
      'companyLogo',
      'phoneNo',
      'email',
      'website',
    ]);
    expect(declared).not.toContain('defaultLetterHead');
    expect(declared).not.toContain('defaultLetterHeadReport');
    const numbers = [
      'numberFormat',
      'currencyPrecision',
      'floatPrecision',
      'roundingMethod',
      'useNumberFormatFromCurrency',
    ];
    // The page reads in the drawing's order (cai-dat-5-man-v2/01-cong-ty): the country beside the tax code, then the
    // address, the currency, the logo with the brand colour under it.
    const drawn = declared.map((id) =>
      id === 'address' ? 'country' : id === 'country' ? 'address' : id,
    );
    expect(rowIds()).toEqual([...drawn, ...numbers]);
    expect(new Set(tabRows('accountingCompany'))).toEqual(new Set(declared));
    expect(document.querySelectorAll('[data-settings-group]')).toHaveLength(3);
    expect(document.querySelector('[data-slot="group-index"]')).toBeNull();
    // The three boxes the drawing marks as required carry a red star.
    for (const id of ['companyName', 'taxId', 'address'])
      expect(
        document.querySelector(
          `[data-setting-id="${id}"] label span[aria-hidden]`,
        ),
      ).toHaveTextContent('*');
  });

  it('Công ty says in one line that what prints is complete, and asks for the missing tax ID and address when it is not', async () => {
    await render('company');
    await loaded();
    expect(
      screen.getByText(
        'Enough information to print on documents and file the tax return.',
      ),
    ).toBeVisible();
    expect(document.querySelector('[data-slot="company-missing"]')).toBeNull();
  });

  it('Công ty writes the number format as an example, the rounding as a choice box and the currency switch as Off / On', async () => {
    await render('company');
    await loaded();
    expect(
      screen.getByRole('combobox', { name: 'Number format' }),
    ).toHaveTextContent('1.234.567,89');
    expect(
      screen.getByRole('combobox', { name: 'Rounding' }),
    ).toHaveTextContent('Banker');
    expect(
      screen.getByRole('combobox', {
        name: 'Decimals of quantity and unit price',
      }),
    ).toHaveTextContent('3');
    // Off while the setting is false, and the long explanation is the label's tooltip, not text under the box.
    expect(screen.getByText('Off')).toBeVisible();
    expect(screen.getByText('Number format')).toHaveAttribute('title');
  });

  it('Công ty names the box that was edited in the save bar and says the sheet on the right changed with it', async () => {
    const { user } = await render('company');
    await loaded();
    await user.type(document.getElementById('company-phoneNo')!, '1');
    expect(await screen.findByText('Edited Phone')).toBeVisible();
    expect(
      screen.getByText('The header on the right changed with it'),
    ).toBeVisible();
  });

  it('Công ty names what is missing and what that stops, and its button goes to the box', async () => {
    const { user } = await render('company', {
      company: { ...COMPANY, taxId: null, address: '' },
    });
    await loaded();
    const block = document.querySelector<HTMLElement>(
      '[data-slot="company-missing"]',
    )!;
    expect(within(block).getByText('No tax ID and no address')).toBeVisible();
    expect(
      within(block).getByText(
        'Without it sales invoices cannot be issued and the VAT return cannot be made.',
      ),
    ).toBeVisible();
    expect(
      screen.queryByText(
        'Enough information to print on documents and file the tax return.',
      ),
    ).toBeNull();
    await user.click(
      within(block).getByRole('button', { name: 'Enter the tax ID' }),
    );
    await waitFor(() =>
      expect(document.getElementById('company-taxId')).toHaveFocus(),
    );
  });

  it('Công ty has its own Log tab with who changed what, before and after, and never prints an image', async () => {
    const { user, calls } = await render('company', {
      log: {
        data: [
          {
            id: 'e1',
            occurredAt: '2026-12-09T14:05:00.000Z',
            actorId: 'u1',
            actorName: 'Trần Minh Tâm',
            action: 'accounting.companyUpdate',
            result: 'success',
            fields: {
              phoneNo: { before: '024 3888 6600', after: '024 3888 6688' },
              companyLogo: {
                before: null,
                after: 'data:image/png;base64,AAAA',
              },
            },
          },
        ],
        meta: { nextCursor: null },
      },
    });
    await loaded();
    // The saves are read once the form is shown, only to count them beside the tab's name.
    await waitFor(() =>
      expect(
        calls.filter((call) => call.path === 'erp/settingsFigures/companyLog'),
      ).toHaveLength(1),
    );
    await user.click(screen.getByRole('tab', { name: /^Log/u }));
    expect(await screen.findByText('Trần Minh Tâm')).toBeVisible();
    const row = screen.getByText('Trần Minh Tâm').closest('tr')!;
    expect(row).toHaveTextContent(
      'Changed Phone: 024 3888 6600 → 024 3888 6688',
    );
    expect(row).toHaveTextContent('Filled in Logo');
    expect(row).not.toHaveTextContent('data:image');
  });

  it('Tài khoản mặc định draws every default account and cost centre in eight groups, and each is in the catalogue', async () => {
    await render('default-accounts');
    await loaded();
    const declared = DEFAULT_ACCOUNT_GROUPS.flatMap((group) => group.rows);
    expect(declared).toHaveLength(31);
    expect(rowIds()).toEqual(declared);
    expect(new Set(tabRows('accountingDefaultAccounts'))).toEqual(
      new Set(declared),
    );
    expect(document.querySelectorAll('[data-settings-group]')).toHaveLength(8);
  });

  it('shows no row of the advance accounts anywhere: neither circular has an account the switch takes', () => {
    const everywhere = index.map((entry) => entry.id);
    for (const gone of [
      'bookAdvancePaymentsInSeparatePartyAccount',
      'defaultAdvanceReceivedAccount',
      'defaultAdvancePaidAccount',
      'reconcileOnAdvancePaymentDate',
      'dateOfEstablishment',
      'registrationDetails',
      'companyDescription',
      'reportingCurrency',
    ])
      expect(everywhere).not.toContain(gone);
  });

  it('Thiết lập draws its rows and the company rows moved to it, the role that bypasses the block under its switch', async () => {
    await render('settings');
    await loaded();
    const declared = SETTINGS_GROUPS.flatMap((group) => group.rows);
    // The 48 rows of Accounts Settings and the seven rows of the company.
    expect(declared).toHaveLength(55);
    expect(declared).toEqual(
      expect.arrayContaining([...COMPANY_ROWS_IN_SETTINGS]),
    );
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
    const pathOf = (id: string) =>
      source.pathOf(index.find((entry) => entry.id === id)!);
    expect(pathOf('address')).toBe('/settings/accounting/company');
    expect(pathOf('defaultIncomeAccount')).toBe(
      '/settings/accounting/default-accounts',
    );
    expect(pathOf('creditLimit')).toBe('/settings/accounting/settings');
    expect(pathOf('defaultSellingTerms')).toBe('/settings/general/selling');
    expect(pathOf('defaultBuyingTerms')).toBe('/settings/general/buying');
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

  // accounts_receivable.py:65 keeps the digits of the text in the order written: a limit that does not grow is not an error.
  it('sends a limit that does not grow, and marks an empty box on its row after it is left, without sending it', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    await user.clear(box(3));
    await user.type(box(3), '40');
    await user.tab();
    expect(row('defaultAgeingRange').dataset.invalid).toBeUndefined();
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]!.json).toEqual({
      defaultAgeingRange: '30, 60, 40, 120',
    });
    await user.clear(box(2));
    await user.tab();
    const ageing = row('defaultAgeingRange');
    await waitFor(() => expect(ageing.dataset.invalid).toBe('true'));
    expect(ageing.textContent).toContain('Limit 2 is not a whole number');
    expect(box(2)).toHaveAttribute('aria-invalid', 'true');
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    expect(puts(calls)).toHaveLength(1);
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
    await render('default-accounts', {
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
    await render('default-accounts', { actions: ['read'] });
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
    await render('default-accounts');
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
      '/accounting/accounts',
    );
    // A row that is empty but has choices (the cash account) carries no such note.
    expect(
      row('defaultCashAccount').querySelector('[data-slot="no-choices"]'),
    ).toBeNull();
  });
});

describe('a refused save (flow 3)', () => {
  it('puts the message on the row of a field that was not edited, goes to it and counts it in the index and the bar', async () => {
    const { user, calls } = await render('settings', {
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
    const edited = within(row('submitErrJv')).getByRole('switch');
    await user.click(edited);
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
      document.querySelector('[data-index-item="settings-group-credit"]')
        ?.textContent,
    ).toContain('1 errors');
    expect(
      screen.getByRole('button', { name: '1 fields to fix before saving' }),
    ).toBeTruthy();
    // The value being edited is kept.
    expect(edited).toBeChecked();
    // Clearing the field clears its message at once.
    await user.click(
      within(terms).getByRole('button', { name: /Clear|Remove|×/i }),
    );
    await waitFor(() => expect(terms.dataset.invalid).toBeUndefined());
  });
});

const REFUSED_TERMS = () =>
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
  );

describe('Thiết lập saves two records with one button', () => {
  const edit = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(within(row('createPrInDraftStatus')).getByRole('switch'));
    await user.click(within(row('submitErrJv')).getByRole('switch'));
  };

  it('sends each address only its own fields, and Undo puts both back', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    await edit(user);
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(2));
    expect(puts(calls).map((call) => [call.path, call.json])).toEqual([
      ['accounting/settings', { createPrInDraftStatus: false }],
      ['accounting/company', { submitErrJv: true }],
    ]);
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(puts(calls)).toHaveLength(4));
    expect(
      puts(calls)
        .slice(2)
        .map((call) => [call.path, call.json]),
    ).toEqual([
      ['accounting/settings', { createPrInDraftStatus: true }],
      ['accounting/company', { submitErrJv: null }],
    ]);
  });

  it('calls only the address that has a change', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    await user.click(within(row('submitErrJv')).getByRole('switch'));
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]!.path).toBe('accounting/company');
  });

  it('keeps what saved when the other address refuses, and marks the refused row only', async () => {
    const { user, calls } = await render('settings', {
      put: (call) =>
        call.path === 'accounting/company' ? REFUSED_TERMS() : { data: {} },
    });
    await loaded();
    await edit(user);
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(2));
    await waitFor(() =>
      expect(row('paymentTerms').dataset.invalid).toBe('true'),
    );
    // The saved switch has lost its "Edited" mark; the refused record's switch keeps it.
    expect(
      row('createPrInDraftStatus').querySelector('[data-slot="changed-chip"]'),
    ).toBeNull();
    expect(
      row('submitErrJv').querySelector('[data-slot="changed-chip"]'),
    ).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeTruthy();
  });
});

describe('Công ty saves its number settings with the company (docs/design/cai-dat-gon.md)', () => {
  const edit = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(within(row('companyName')).getByRole('textbox'), ' B');
    await user.click(
      within(row('useNumberFormatFromCurrency')).getByRole('switch'),
    );
  };

  it('marks both rows as edited, sends each address only its own fields, and Undo puts both back', async () => {
    const { user, calls } = await render('company');
    await loaded();
    await edit(user);
    expect(
      row('useNumberFormatFromCurrency').querySelector(
        '[data-slot="changed-chip"]',
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(2));
    expect(puts(calls).map((call) => [call.path, call.json])).toEqual([
      ['accounting/company', { companyName: 'Công ty Minh An B' }],
      ['settings/system', { useNumberFormatFromCurrency: true }],
    ]);
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(puts(calls)).toHaveLength(4));
    expect(
      puts(calls)
        .slice(2)
        .map((call) => [call.path, call.json]),
    ).toEqual([
      ['accounting/company', { companyName: 'Công ty Minh An' }],
      ['settings/system', { useNumberFormatFromCurrency: false }],
    ]);
  });

  it('keeps the number settings when only the company is refused', async () => {
    const { user, calls } = await render('company', {
      put: (call) =>
        call.path === 'accounting/company' ? REFUSED_TERMS() : { data: {} },
    });
    await loaded();
    await edit(user);
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(2));
    await waitFor(() =>
      expect(
        row('useNumberFormatFromCurrency').querySelector(
          '[data-slot="changed-chip"]',
        ),
      ).toBeNull(),
    );
  });
});

describe('the rows of the period closing (B10)', () => {
  it('asks before the immutable ledger is turned on, and sends nothing when it is kept off', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    await user.click(within(row('enableImmutableLedger')).getByRole('switch'));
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
    const { user, calls } = await render('settings', {
      settings: { enableImmutableLedger: true },
    });
    await loaded();
    await user.click(within(row('enableImmutableLedger')).getByRole('switch'));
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

  // add-e3: the two checks of "Payment Options" and "Payment Request" are on the page and save as flags.
  it('saves the two payment request switches as flags, both on as ERPNext has them', async () => {
    const { user, calls } = await render('settings');
    await loaded();
    const ask = within(row('fetchPaymentScheduleInPaymentRequest')).getByRole(
      'switch',
    );
    const draft = within(row('createPrInDraftStatus')).getByRole('switch');
    expect(ask).toBeChecked();
    expect(draft).toBeChecked();
    await user.click(ask);
    await user.click(draft);
    await user.click(screen.getByRole('button', { name: /^Save/ }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]!.json).toEqual({
      fetchPaymentScheduleInPaymentRequest: false,
      createPrInDraftStatus: false,
    });
  });
});
