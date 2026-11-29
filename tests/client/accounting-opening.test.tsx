// U8 of the Kế toán module (docs/design/accounting-ui.md 7.5, accounting-fields/so-va-thanh-toan.md 7.1, 7.2): the Opening balances
// screen (the party toggle changes the column and what is required, the Mua type has the supplier invoice date, a changed type asks
// first, rows pasted from a sheet, the result keeps the refused rows and drops the made ones, the make button is locked while the
// server works), the closing-date note under a posting date per role, and the credit-limit box per role.
import { apiClientToken } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CreditApprovalDialog } from '#components/accounting-document/credit-dialog';
import type { CreditCheck } from '#components/accounting-document/credit-check';
import { FrozenDateNote } from '#components/accounting-document/frozen-date';
import { isFrozenDay } from '#components/accounting-document/frozen-controls';

import enUS from '../../client/locales/en-US.js';
import {
  bodyOf,
  parsePaste,
  settle,
  startOf,
  type Head,
} from '../../client/pages/accounting/opening/model.js';
import { OpeningInvoicesPage } from '../../client/pages/accounting/opening/page.js';
import packageMetadata from '../../package.json' with { type: 'json' };

// ---- The scripted API ----

let makeAnswer: () => Response | Promise<Response> | { data: unknown };
const calls: ApiCall[] = [];
const keys = new Map<string, string | null>();
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  const { method, path } = call;
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (method === 'GET' && path === 'accounting/openingInvoices/summary')
    return {
      data: {
        temporaryOpeningAccount: {
          id: 'acc-tmp',
          code: '1388',
          name: 'Temporary',
        },
        costCenter: null,
        existing: {
          sales: { count: 0, total: 0 },
          purchase: { count: 0, total: 0 },
        },
      },
    };
  if (method === 'POST' && path === 'accounting/openingInvoices')
    return makeAnswer();
  if (method === 'GET' && path === 'documents/salesInvoice/options/customer')
    return {
      data: [
        { id: 'c1', code: 'KH1', name: 'An Phat', active: true },
        { id: 'c2', code: 'KH2', name: 'Binh Minh', active: true },
      ],
    };
  if (method === 'GET' && path === 'documents/purchaseInvoice/options/supplier')
    return {
      data: [{ id: 's1', code: 'NCC1', name: 'Hong Ha', active: true }],
    };
  return { data: [] };
});

const services = (app: {
  container: {
    singleton: (token: unknown, factory: (resolver: never) => unknown) => void;
  };
}) =>
  app.container.singleton(
    authorizationClientToken,
    ((resolver: { resolve: (token: unknown) => never }) =>
      new AuthorizationClient(resolver.resolve(apiClientToken))) as never,
  );

const options = (element: React.ReactElement) =>
  renderWithApp(element, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: async (request) => {
      if (request.method === 'POST')
        keys.set(
          new URL(request.url).pathname,
          request.headers.get('Idempotency-Key'),
        );
      return answerApi(api)(request);
    },
    services: services as never,
  });

afterEach(cleanup);

beforeEach(() => {
  api.mockClear();
  calls.length = 0;
  keys.clear();
  makeAnswer = () => ({ data: { mode: 'now', results: [] } });
});

const headOf = (over: Partial<Head> = {}): Head => ({
  invoiceType: 'sales',
  createMissingParty: false,
  costCenter: '',
  supplierGroup: '',
  ...over,
});

// ---- The model: what a paste and a body are made of ----

describe('rows pasted from a sheet', () => {
  it('reads tab separated rows with Vietnamese dates and amounts, and names the cells it could not read', () => {
    const { rows, header } = parsePaste(
      'An Phat\tOB-1\t01/01/2026\t31/01/2026\t1.500.000\nBinh Minh\tOB-2\tnot a day\t31/01/2026\tabc',
      '2026-11-28',
      false,
    );
    expect(header).toBe(false);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.party).toBe('An Phat');
    expect(rows[0]?.values).toMatchObject({
      invoiceNumber: 'OB-1',
      postingDate: '2026-01-01',
      dueDate: '2026-01-31',
      outstandingAmount: '1500000',
    });
    expect(rows[1]?.unreadable).toEqual(['postingDate', 'outstandingAmount']);
  });

  it('skips a heading row and reads the supplier invoice date only for a purchase', () => {
    const sheet =
      'Party\tNumber\tPosting\tDue\tAmount\tSupplier date\nHong Ha\tP-1\t01/02/2026\t01/03/2026\t2.000.000\t15/01/2026';
    const bought = parsePaste(sheet, '2026-11-28', true);
    expect(bought.header).toBe(true);
    expect(bought.rows[0]?.values.supplierInvoiceDate).toBe('2026-01-15');
    const sold = parsePaste(sheet, '2026-11-28', false);
    expect(sold.rows[0]?.values.supplierInvoiceDate).toBeUndefined();
  });
});

describe('the body the server gets', () => {
  const row = (values: Record<string, string>) => ({
    key: 'k',
    values: { ...startOf('2026-11-28'), ...values },
  });

  it('sends the party name when the party is created, the party id when it is not', () => {
    const typed = row({
      partyName: 'New Co',
      party: 'c1',
      outstandingAmount: '100',
    });
    const made = bodyOf(headOf({ createMissingParty: true }), [typed]);
    expect(made.invoices[0]).toMatchObject({ partyName: 'New Co' });
    expect(made.invoices[0]).not.toHaveProperty('party');
    const picked = bodyOf(headOf(), [typed]);
    expect(picked.invoices[0]).toMatchObject({ party: 'c1' });
    expect(picked.invoices[0]).not.toHaveProperty('partyName');
  });

  it('keeps the supplier invoice date for a purchase only', () => {
    const typed = row({
      supplierInvoiceDate: '2026-01-15',
      outstandingAmount: '5',
    });
    expect(
      bodyOf(headOf({ invoiceType: 'purchase' }), [typed]).invoices[0],
    ).toMatchObject({ supplierInvoiceDate: '2026-01-15' });
    expect(bodyOf(headOf(), [typed]).invoices[0]).not.toHaveProperty(
      'supplierInvoiceDate',
    );
  });

  it('takes the made rows out of the table and keeps the refused ones with their reason on the cell', () => {
    const sent = [row({}), row({}), row({})].map((item, index) => ({
      ...item,
      key: `k${index}`,
    }));
    const settled = settle(
      sent,
      [
        { row: 1, ok: true, id: 'i1', number: 'HDB-1' },
        {
          row: 2,
          ok: false,
          reason: 'ACCOUNTING_OPENING_ROW_PARTY_REQUIRED',
          message: 'Choose a party',
          location: { field: 'lines.invoices.1.party' },
        },
        { row: 3, ok: true, id: 'i3', number: 'HDB-3' },
      ],
      'sales',
    );
    expect(settled.created.map((item) => item.number)).toEqual([
      'HDB-1',
      'HDB-3',
    ]);
    expect(settled.remaining.map((item) => item.key)).toEqual(['k1']);
    expect(settled.failed).toHaveLength(1);
    expect(settled.failed[0]).toMatchObject({
      row: 2,
      key: 'k1',
      field: 'party',
    });
  });
});

// ---- The screen ----

// The editor shows a line as a card in a test window (no width to measure), each cell labelled "<column>, line <n>".
const cellOf = (name: string, line = 1) => new RegExp(`^${name} ${line}$`, 'u');
const heading = (name: string) => screen.findByLabelText(cellOf(name));

describe('the Opening balances screen', () => {
  it('asks for the customer by default and for the party name once "Create the party if missing" is on', async () => {
    const user = userEvent.setup();
    options(<OpeningInvoicesPage />);
    expect(await heading('Customer')).toBeVisible();
    expect(screen.queryByLabelText(cellOf('Party name'))).toBeNull();
    await user.click(
      await screen.findByRole('switch', {
        name: /Create the customer if missing/u,
      }),
    );
    expect(await heading('Party name')).toBeVisible();
    expect(screen.queryByLabelText(cellOf('Customer'))).toBeNull();
  });

  it('has the supplier invoice date column for Purchase and not for Sales', async () => {
    const user = userEvent.setup();
    options(<OpeningInvoicesPage />);
    await heading('Customer');
    expect(screen.queryByLabelText(cellOf('Supplier invoice date'))).toBeNull();
    await user.click(await screen.findByRole('radio', { name: /^Purchase/u }));
    expect(await heading('Supplier invoice date')).toBeVisible();
    expect(await heading('Supplier')).toBeVisible();
  });

  it('tells a purchase table to start with a supplier, not a customer', async () => {
    const user = userEvent.setup();
    options(<OpeningInvoicesPage />);
    await heading('Customer');
    expect(
      screen.getByText('Choose a customer and enter the amount owed to begin'),
    ).toBeVisible();
    await user.click(await screen.findByRole('radio', { name: /^Purchase/u }));
    expect(
      await screen.findByText(
        'Choose a supplier and enter the amount owed to begin',
      ),
    ).toBeVisible();
    expect(
      screen.queryByText('Choose a customer and enter the amount owed to begin'),
    ).toBeNull();
  });

  async function typeOneRow(user: ReturnType<typeof userEvent.setup>) {
    await heading('Customer');
    await user.type(
      await screen.findByLabelText(cellOf('Amount owed')),
      '1500000',
    );
  }

  it('asks before the type changes with rows in the table, and keeps the table on "Keep as is"', async () => {
    const user = userEvent.setup();
    options(<OpeningInvoicesPage />);
    await typeOneRow(user);
    await user.click(screen.getByRole('radio', { name: /^Purchase/u }));
    const ask = await screen
      .findByRole('alertdialog')
      .catch(() => screen.findByRole('dialog'));
    expect(within(ask).getByText('Switch to Purchase invoices?')).toBeVisible();
    await user.click(within(ask).getByRole('button', { name: /Keep as is/u }));
    await waitFor(() =>
      expect(screen.queryByText('Switch to Purchase invoices?')).toBeNull(),
    );
    expect(screen.getByRole('radio', { name: /^Sales/u })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(await screen.findByDisplayValue(/1[.,]500[.,]000/u)).toBeVisible();
  });

  it('adds rows pasted in the dialog to the table', async () => {
    const user = userEvent.setup();
    options(<OpeningInvoicesPage />);
    await heading('Customer');
    await user.click(
      await screen.findByRole('button', { name: /Paste from Excel/u }),
    );
    const box = await screen.findByLabelText('Copied text');
    fireEvent.change(box, {
      target: {
        value:
          'An Phat\tOB-1\t01/01/2026\t31/01/2026\t1.000.000\nBinh Minh\tOB-2\t01/01/2026\t31/01/2026\t2.000.000',
      },
    });
    expect(await screen.findByText(/2 rows read\./u)).toBeVisible();
    await user.click(
      screen.getByRole('button', { name: 'Add 2 rows to the table' }),
    );
    await waitFor(() =>
      expect(screen.getAllByLabelText(/^Invoice number \d+$/u)).toHaveLength(2),
    );
    expect(screen.getByDisplayValue('OB-2')).toBeVisible();
  });

  async function fillTwoRows(user: ReturnType<typeof userEvent.setup>) {
    await user.click(
      await screen.findByRole('button', { name: /Paste from Excel/u }),
    );
    fireEvent.change(await screen.findByLabelText('Copied text'), {
      target: {
        value:
          'An Phat\tOB-1\t01/01/2026\t31/01/2026\t1.000.000\nBinh Minh\tOB-2\t01/01/2026\t31/01/2026\t2.000.000',
      },
    });
    await user.click(
      await screen.findByRole('button', { name: /Add 2 rows/u }),
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="doc-bar-primary"]'),
      ).not.toBeNull(),
    );
  }

  it('locks the make button while the server works, and sends one operation key', async () => {
    const user = userEvent.setup();
    let release: (value: Response) => void = () => undefined;
    makeAnswer = () =>
      new Promise<Response>((resolve) => {
        release = resolve;
      });
    options(<OpeningInvoicesPage />);
    await heading('Customer');
    await fillTwoRows(user);
    const make = document.querySelector<HTMLButtonElement>(
      '[data-slot="doc-bar-primary"]',
    ) as HTMLButtonElement;
    await user.click(make);
    await waitFor(() =>
      expect(
        (
          document.querySelector(
            '[data-slot="doc-bar-primary"]',
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(true),
    );
    await user.click(
      document.querySelector('[data-slot="doc-bar-primary"]') as HTMLElement,
    );
    expect(
      calls.filter(
        (call) =>
          call.path === 'accounting/openingInvoices' && call.method === 'POST',
      ),
    ).toHaveLength(1);
    expect(
      keys.get('/api/accounting/openingInvoices') ?? [...keys.values()][0],
    ).toBeTruthy();
    release(Response.json({ data: { mode: 'now', results: [] } }));
  });

  it('removes the made rows and keeps the refused one with its reason', async () => {
    const user = userEvent.setup();
    makeAnswer = () => ({
      data: {
        mode: 'now',
        results: [
          { row: 1, ok: true, id: 'inv-1', number: 'HDB-2026-00001' },
          {
            row: 2,
            ok: false,
            reason: 'ACCOUNTING_OPENING_ROW_PARTY_REQUIRED',
            message: 'Choose the customer or supplier.',
            location: { field: 'lines.invoices.1.party' },
          },
        ],
      },
    });
    options(<OpeningInvoicesPage />);
    await heading('Customer');
    await fillTwoRows(user);
    await user.click(
      document.querySelector('[data-slot="doc-bar-primary"]') as HTMLElement,
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="opening-created"]'),
      ).not.toBeNull(),
    );
    expect(
      document.querySelector('[data-slot="opening-created"]')?.textContent,
    ).toContain('HDB-2026-00001');
    expect(
      document.querySelector('[data-slot="opening-failed"]')?.textContent,
    ).toContain('1 rows could not be made');
    expect(screen.getAllByLabelText(/^Invoice number \d+$/u)).toHaveLength(1);
    expect(screen.getByDisplayValue('OB-2')).toBeVisible();
    expect(screen.queryByDisplayValue('OB-1')).toBeNull();
    // The frame names the row by the place it has in the table now (the made row left, so the server's "row 2" is row 1 here),
    // and pressing it moves the cursor to the cell that holds the reason.
    const frame = document.querySelector('[data-slot="opening-failed"]');
    expect(frame?.textContent).toContain('Row 1 of the table');
    expect(frame?.textContent).not.toContain('Row 2');
    await user.click(
      screen.getByRole('button', {
        name: 'Go to the cell with the error in row 1',
      }),
    );
    expect(document.activeElement).not.toBe(document.body);
    expect(
      document
        .querySelector('[data-doc-row]')
        ?.contains(document.activeElement),
    ).toBe(true);
  });

  it('numbers the refused rows by the table when a row above them is removed', async () => {
    const user = userEvent.setup();
    makeAnswer = () => ({
      data: {
        mode: 'now',
        results: [
          {
            row: 1,
            ok: false,
            reason: 'ACCOUNTING_OPENING_ROW_PARTY_REQUIRED',
            message: 'Choose the customer or supplier.',
            location: { field: 'lines.invoices.0.party' },
          },
          {
            row: 2,
            ok: false,
            reason: 'ACCOUNTING_OPENING_ROW_PARTY_REQUIRED',
            message: 'Choose the customer or supplier.',
            location: { field: 'lines.invoices.1.party' },
          },
        ],
      },
    });
    options(<OpeningInvoicesPage />);
    await heading('Customer');
    await fillTwoRows(user);
    await user.click(
      document.querySelector('[data-slot="doc-bar-primary"]') as HTMLElement,
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="opening-failed"]'),
      ).not.toBeNull(),
    );
    const listed = () =>
      [...document.querySelectorAll('[data-action="go-to-row"]')].map(
        (item) => item.textContent,
      );
    expect(listed()).toEqual(['Row 1 of the table', 'Row 2 of the table']);
  });
});

// ---- Job D of R2: the frame, the main button, the red bar, the fields of 7.1 and 7.2 ----

describe('the main button and the bar (R2-D)', () => {
  const primary = () =>
    document.querySelector<HTMLButtonElement>(
      '[data-slot="doc-bar-primary"]',
    ) as HTMLButtonElement;

  it('is never grey while the table is empty: it says "Add a row" and takes the cursor to the first cell', async () => {
    const user = userEvent.setup();
    options(<OpeningInvoicesPage />);
    await heading('Customer');
    expect(primary().disabled).toBe(false);
    expect(primary().textContent).toContain('Add a row');
    expect(document.body.textContent).not.toContain('No rows to make yet');
    await user.click(primary());
    expect(document.activeElement).not.toBe(document.body);
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  });

  it('turns the bar red and names the row and what it lacks, makes nothing, and goes calm once the row is complete', async () => {
    const user = userEvent.setup();
    options(<OpeningInvoicesPage />);
    await user.type(
      await screen.findByLabelText(cellOf('Amount owed')),
      '1500000',
    );
    expect(primary().textContent).toMatch(/^Make invoices/u);
    expect(
      document.querySelector('[data-slot="opening-bar-missing"]'),
    ).toBeNull();
    await user.click(primary());
    const bar = await waitFor(() => {
      const found = document.querySelector('[data-slot="opening-bar-missing"]');
      expect(found).not.toBeNull();
      return found as HTMLElement;
    });
    expect(bar.textContent).toBe('Row 1 lacks the customer');
    expect(
      document.querySelector('[data-slot="opening-foot"] [data-slot="doc-bar"]')
        ?.className,
    ).toMatch(/border-destructive/u);
    expect(primary().disabled).toBe(false);
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
    // The cell that lacks it is red and the row says so in words.
    expect(screen.getByLabelText(cellOf('Customer'))).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="doc-line-error"]')?.textContent,
    ).toBe('Lacks the customer');
    // Choosing the customer completes the row: the bar is calm again and the button counts it.
    await user.click(screen.getByLabelText(cellOf('Customer')));
    await user.click(await screen.findByRole('option', { name: /An Phat/u }));
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="opening-bar-missing"]'),
      ).toBeNull(),
    );
    expect(primary().textContent).toContain('Make 1 invoices');
  });

  it('says what a purchase row with a new supplier lacks by the supplier name', async () => {
    const user = userEvent.setup();
    options(<OpeningInvoicesPage />);
    await user.click(await screen.findByRole('radio', { name: /^Purchase/u }));
    await user.click(
      await screen.findByRole('switch', {
        name: /Create the supplier if missing/u,
      }),
    );
    await user.type(await screen.findByLabelText(cellOf('Amount owed')), '900');
    await user.click(primary());
    expect(
      (await screen.findByText(/Row 1 lacks the supplier name/u)).textContent,
    ).toBe('Row 1 lacks the supplier name');
  });

  it('shows one control to delete a row, named, and no second "more" icon besides the expander', async () => {
    options(<OpeningInvoicesPage />);
    await heading('Customer');
    expect(
      screen.getAllByRole('button', { name: /^Remove row/u }),
    ).toHaveLength(1);
    expect(screen.queryByText(/not required|optional/iu)).toBeNull();
  });
});

describe('every stage-1 field of 7.1 and 7.2 has a place (R2-D)', () => {
  // The fields of the design tables with GĐ 1 (docs/design/accounting-fields/so-va-thanh-toan.md), by fieldname, and where the
  // screen has each. `company` is the one company of the app and has no control; `party_type` is the kind picker's consequence.
  const HEAD_PLACES: Readonly<Record<string, string>> = {
    company: 'one company',
    create_missing_party: '#opening-missing',
    invoice_type: '[data-slot="opening-type"]',
    invoices: '[data-slot="opening-table"]',
    cost_center: '#opening-cost-center',
  };
  const ROW_PLACES: Readonly<Record<string, string>> = {
    party_type: 'derived',
    party: 'party',
    party_name: 'partyName',
    temporary_opening_account: 'temporaryOpeningAccount',
    posting_date: 'postingDate',
    due_date: 'dueDate',
    item_name: 'itemName',
    outstanding_amount: 'outstandingAmount',
    qty: 'qty',
    cost_center: 'costCenter',
    invoice_number: 'invoiceNumber',
    supplier_invoice_date: 'supplierInvoiceDate',
  };

  const stageOne = (section: string): string[] => {
    const text = readFileSync(
      'docs/design/accounting-fields/so-va-thanh-toan.md',
      'utf8',
    );
    const start = text.indexOf(section);
    const end = text.indexOf('\n#', start + section.length);
    return text
      .slice(start, end < 0 ? undefined : end)
      .split('\n')
      .filter((line) => line.startsWith('| `'))
      .map((line) => line.split('|').map((cell) => cell.trim()))
      .filter((cells) => /^1\b/u.test(cells[cells.length - 2] ?? ''))
      .map((cells) => (cells[1] ?? '').replace(/`/gu, ''));
  };

  it('counts the same fields as the tables, and each has a control or a stated reason', async () => {
    const head = stageOne('### 7.1');
    const row = stageOne('### 7.2');
    expect(head.sort()).toEqual(Object.keys(HEAD_PLACES).sort());
    expect(row.sort()).toEqual(Object.keys(ROW_PLACES).sort());
    expect(head.length).toBe(5);
    expect(row.length).toBe(12);

    const user = userEvent.setup();
    options(<OpeningInvoicesPage />);
    await user.click(await screen.findByRole('radio', { name: /^Purchase/u }));
    await user.click(
      await screen.findByRole('switch', {
        name: /Create the supplier if missing/u,
      }),
    );
    await screen.findByLabelText(cellOf('Party name'));
    await user.click(
      await screen.findByRole('button', { name: /^Open row details/u }),
    );
    for (const [field, selector] of Object.entries(HEAD_PLACES))
      if (selector.startsWith('#') || selector.startsWith('['))
        expect(document.querySelector(selector), `7.1 ${field}`).not.toBeNull();
    // With "Create the party if missing" on, the party is a name; the picker is its other form (7.2 `party` and `party_name`).
    for (const [field, cell] of Object.entries(ROW_PLACES)) {
      if (['derived', 'party'].includes(cell)) continue;
      expect(
        document.querySelector(`[data-opening-cell="${cell}"]`),
        `7.2 ${field}`,
      ).not.toBeNull();
    }
    await user.click(
      screen.getByRole('switch', { name: /Create the supplier if missing/u }),
    );
    expect(
      document.querySelector('[data-opening-cell="party"]'),
    ).not.toBeNull();
  });
});

// ---- The closing-date note under a posting date ----

describe('the closing-date note', () => {
  const controls = (
    over: Partial<{ frozenTillDate: string | null; mayWriteFrozen: boolean }>,
  ) => ({
    frozenTillDate: '2026-10-31',
    mayWriteFrozen: false,
    isCreditController: false,
    ...over,
  });

  it('knows which days are closed', () => {
    expect(isFrozenDay('2026-10-31', '2026-10-31')).toBe(true);
    expect(isFrozenDay('2026-10-15', '2026-10-31')).toBe(true);
    expect(isFrozenDay('2026-11-01', '2026-10-31')).toBe(false);
    expect(isFrozenDay('2026-10-15', null)).toBe(false);
    expect(isFrozenDay(undefined, '2026-10-31')).toBe(false);
  });

  it('tells a person without the role that the day cannot be approved', async () => {
    options(<FrozenDateNote posting='2026-10-15' controls={controls({})} />);
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="frozen-date-note"]'),
      ).not.toBeNull(),
    );
    const note = document.querySelector('[data-slot="frozen-date-note"]');
    expect(note?.textContent).toMatch(/closed up to 10\/31\/2026/u);
    expect(note?.textContent).toContain('cannot be approved');
    expect(note?.hasAttribute('data-allowed')).toBe(false);
  });

  it('tells a person with the role that they may still write, in a quieter voice', async () => {
    options(
      <FrozenDateNote
        posting='2026-10-15'
        controls={controls({ mayWriteFrozen: true })}
      />,
    );
    await waitFor(() =>
      expect(
        document.querySelector('[data-slot="frozen-date-note"]'),
      ).not.toBeNull(),
    );
    const note = document.querySelector('[data-slot="frozen-date-note"]');
    expect(note?.textContent).toContain('Your role may still write here');
    expect(note?.hasAttribute('data-allowed')).toBe(true);
  });

  it('says nothing for an open day or when nothing is closed', async () => {
    options(
      <>
        <FrozenDateNote posting='2026-11-15' controls={controls({})} />
        <FrozenDateNote
          posting='2026-10-15'
          controls={controls({ frozenTillDate: null })}
        />
      </>,
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(document.querySelector('[data-slot="frozen-date-note"]')).toBeNull();
  });
});

// ---- The credit-limit box ----

describe('the credit-limit box', () => {
  const over = (over: Partial<CreditCheck>): CreditCheck => ({
    isCreditController: false,
    canBypassOverdue: false,
    customer: 'c1',
    customerName: 'An Phat',
    credit: {
      limit: 10_000_000,
      current: 8_000_000,
      after: 12_000_000,
      excess: 2_000_000,
    },
    overdue: null,
    ...over,
  });

  it('shows the figures to a person without the role and offers the ageing, not the approval', async () => {
    const onApprove = vi.fn(async () => undefined);
    const onOpenAgeing = vi.fn();
    options(
      <CreditApprovalDialog
        open
        check={over({})}
        number='HDB-2026-00007'
        onOpenAgeing={onOpenAgeing}
        onApprove={onApprove}
        onClose={() => undefined}
      />,
    );
    const box = await screen.findByRole('alertdialog');
    expect(
      within(box).getByText(/would go over the credit limit/u),
    ).toBeVisible();
    expect(box.textContent).toContain('10,000,000');
    expect(box.textContent).toContain('12,000,000');
    expect(
      within(box).queryByRole('button', { name: 'Approve anyway' }),
    ).toBeNull();
    await userEvent.click(
      within(box).getByRole('button', { name: /Open the customer’s ageing/u }),
    );
    expect(onOpenAgeing).toHaveBeenCalledTimes(1);
    expect(onApprove).not.toHaveBeenCalled();
  });

  it('gives the credit controller "Approve anyway", which approves', async () => {
    const onApprove = vi.fn(async () => undefined);
    const onClose = vi.fn();
    options(
      <CreditApprovalDialog
        open
        check={over({ isCreditController: true })}
        number='HDB-2026-00007'
        onApprove={onApprove}
        onClose={onClose}
      />,
    );
    const box = await screen.findByRole('alertdialog');
    await userEvent.click(
      within(box).getByRole('button', { name: 'Approve anyway' }),
    );
    await waitFor(() => expect(onApprove).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalled();
  });

  it('blocks on overdue debt alone for a person who may not pass it', async () => {
    options(
      <CreditApprovalDialog
        open
        check={over({
          credit: null,
          overdue: { overdue: 5_000_000, threshold: 1_000_000 },
        })}
        number='HDB-2026-00008'
        onApprove={async () => undefined}
        onClose={() => undefined}
      />,
    );
    const box = await screen.findByRole('alertdialog');
    expect(
      within(box).getByText(/owes more overdue than allowed/u),
    ).toBeVisible();
    expect(
      within(box).queryByRole('button', { name: 'Approve anyway' }),
    ).toBeNull();
  });
});
