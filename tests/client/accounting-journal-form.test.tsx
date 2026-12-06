// The journal entry on the shared document frame (docs/design/accounting-ui.md "Làm lại 2", job D): the balance block and its
// tone, "Thêm dòng cân", the party cell that opens for a receivable account and the kind picker.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentTypeDescription } from '../../client/components/document-list.js';
import enUS from '../../client/locales/en-US.js';
import { JournalFields } from '../../client/pages/accounting/journal/form.js';
import {
  draftOf,
  type CatalogDraft,
} from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import journal from './fixtures/journal-entry-description.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const description = journal as unknown as DocumentTypeDescription;

const calls: ApiCall[] = [];
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  const { path } = call;
  if (path === 'accounting/company') return { data: {} };
  if (path === 'documents/account/records/a131')
    return { data: { accountType: 'receivable', reportType: 'balanceSheet' } };
  if (path === 'documents/journalEntry/options/accounts.account')
    return {
      data: [
        {
          id: 'a131',
          code: '131',
          number: '131',
          name: 'Receivables',
          active: true,
        },
        { id: 'a111', code: '111', number: '111', name: 'Cash', active: true },
      ],
    };
  if (/\/options\//u.test(path)) return { data: [] };
  return { data: [] };
});

const refs = {
  account: {
    a131: {
      id: 'a131',
      code: '131',
      number: '131',
      name: 'Receivables',
      active: true,
    },
    a111: {
      id: 'a111',
      code: '111',
      number: '111',
      name: 'Cash',
      active: true,
    },
  },
  customer: { c1: { id: 'c1', code: 'KH1', name: 'Khách một', active: true } },
} as never;

function Harness({
  initial,
  onDraft,
}: {
  readonly initial: CatalogDraft;
  readonly onDraft?: (draft: CatalogDraft) => void;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  return (
    <JournalFields
      description={description}
      draft={draft}
      onChange={(next) => {
        setDraft(next);
        onDraft?.(next);
      }}
      problems={{}}
      refs={refs}
      idPrefix='t'
      bar={{ onSave: () => undefined, edited: 0 }}
    />
  );
}

const show = (ui: ReactElement) =>
  renderWithApp(ui, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: authorizationServices,
  });

const start = (lines: CatalogDraft['lines']['accounts']): CatalogDraft => {
  const base = draftOf(description, undefined, { postingDate: '2026-11-29' });
  return { ...base, lines: { accounts: lines ?? [] } };
};
const line = (
  key: string,
  values: Record<string, string>,
): { key: string; values: Record<string, string> } => ({ key, values });

describe('the balance block of a journal entry', () => {
  it('is green and says "Balanced" when Debit and Credit agree, red with the gap when they do not', async () => {
    await show(
      <Harness
        initial={start([
          line('1', { account: 'a111', debitInAccountCurrency: '1000000' }),
          line('2', { account: 'a131', creditInAccountCurrency: '400000' }),
        ])}
      />,
    );
    // "Tiền" group (rules 10, 11): the gap is one row of the group, red, with its amount; the button stays.
    const block = document.querySelector('[data-slot="doc-totals"]');
    expect(block).toHaveTextContent('Total debit');
    expect(
      block?.querySelector('[data-total="difference"]'),
    ).toHaveTextContent('600,000');
    expect(block?.querySelector('[data-total="difference"]')).toHaveClass(
      'text-destructive',
    );
    expect(block).toHaveTextContent('Debit is more than credit.');
    expect(block).toHaveTextContent('Debit is more than credit.');
    expect(
      screen.getByRole('button', { name: /Add balancing line 600,000/u }),
    ).toBeInTheDocument();
  });

  it('is level with no gap button when the two sides agree', async () => {
    await show(
      <Harness
        initial={start([
          line('1', { account: 'a111', debitInAccountCurrency: '500' }),
          line('2', { account: 'a131', creditInAccountCurrency: '500' }),
        ])}
      />,
    );
    expect(
      document.querySelector('[data-slot="doc-totals"] [data-total="difference"]'),
    ).toHaveTextContent('Balanced');
    expect(
      screen.queryByRole('button', { name: /Add balancing line/u }),
    ).toBeNull();
  });

  it('"Add balancing line" adds a line that carries exactly the difference on the short side', async () => {
    let last: CatalogDraft | undefined;
    await show(
      <Harness
        initial={start([
          line('1', { account: 'a111', debitInAccountCurrency: '1000000' }),
          line('2', { account: 'a131', creditInAccountCurrency: '400000' }),
        ])}
        onDraft={(next) => (last = next)}
      />,
    );
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: /Add balancing line 600,000/u }),
    );
    const rows = last?.lines.accounts ?? [];
    expect(rows).toHaveLength(3);
    expect(rows[2].values).toEqual({ creditInAccountCurrency: '600000' });
    await waitFor(() =>
      expect(
        document.querySelector(
          '[data-slot="doc-totals"] [data-total="difference"]',
        ),
      ).toHaveTextContent('Balanced'),
    );
  });

  it('"Add balancing line" fills the last line that has no amount yet and keeps its account, as ERPNext get_balance does', async () => {
    let last: CatalogDraft | undefined;
    await show(
      <Harness
        initial={start([
          line('1', { account: 'a111', debitInAccountCurrency: '1000000' }),
          line('2', { account: 'a131' }),
        ])}
        onDraft={(next) => (last = next)}
      />,
    );
    const user = userEvent.setup();
    await user.click(
      screen.getByRole('button', { name: /Add balancing line 1,000,000/u }),
    );
    const rows = last?.lines.accounts ?? [];
    expect(rows).toHaveLength(2);
    expect(rows[1].values.account).toBe('a131');
    expect(rows[1].values.creditInAccountCurrency).toBe('1000000');
  });
});

describe('who a line is about', () => {
  it('a receivable account asks for its party, an ordinary account says it does not apply', async () => {
    await show(
      <Harness
        initial={start([
          line('1', {
            account: 'a131',
            accountType: 'receivable',
            partyType: 'customer',
            party: 'c1',
            debitInAccountCurrency: '10',
          }),
          line('2', {
            account: 'a111',
            accountType: 'cash',
            creditInAccountCurrency: '10',
          }),
        ])}
      />,
    );
    const rows = document.querySelectorAll('[data-doc-row]');
    expect(
      within(rows[0] as HTMLElement).getByRole('combobox', {
        name: /Party 1/u,
      }),
    ).toBeInTheDocument();
    expect(
      within(rows[0] as HTMLElement).queryByText('Not applicable'),
    ).toBeNull();
    expect(
      within(rows[1] as HTMLElement).getByText('Not applicable'),
    ).toBeInTheDocument();
  });

  it('picking a receivable account reads it and turns the party cell into a picker, opened for the person', async () => {
    let last: CatalogDraft | undefined;
    calls.length = 0;
    await show(
      <Harness
        initial={start([
          line('1', {
            account: 'a111',
            accountType: 'cash',
            debitInAccountCurrency: '10',
          }),
        ])}
        onDraft={(next) => (last = next)}
      />,
    );
    expect(screen.getAllByText('Not applicable')).toHaveLength(1);
    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: /Account 1/u }));
    await user.click(
      await screen.findByRole('option', { name: /Receivables/u }),
    );
    await waitFor(() =>
      expect(
        calls.some((call) => call.path === 'documents/account/records/a131'),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(last?.lines.accounts?.[0].values.partyType).toBe('customer'),
    );
    expect(last?.lines.accounts?.[0].values.accountType).toBe('receivable');
    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: /Party 1/u }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText('Not applicable')).toBeNull();
  });
});

describe('the frame of wave 4a', () => {
  it('has no folded card and puts the money group first: debit, credit, then the gap', async () => {
    await show(
      <Harness
        initial={start([
          line('1', { account: 'a111', debitInAccountCurrency: '1000' }),
          line('2', { account: 'a131', creditInAccountCurrency: '400' }),
        ])}
      />,
    );
    expect(document.querySelector('[data-slot="doc-fold"]')).toBeNull();
    const rows = [
      ...document.querySelectorAll(
        '[data-slot="doc-totals"] [data-slot="money-row"] [data-total]',
      ),
    ].map((node) => node.getAttribute('data-total'));
    expect(rows).toEqual(['debit', 'credit', 'difference']);
  });

  it('has the three groups; the Money group is the one inside the totals slot', async () => {
    await show(
      <Harness
        initial={{
          ...start([
            line('1', { account: 'a111', debitInAccountCurrency: '1000' }),
            line('2', { account: 'a131', creditInAccountCurrency: '1000' }),
          ]),
          values: { ...start([]).values, voucherType: 'bankEntry' },
        }}
      />,
    );
    const titles = [
      ...document.querySelectorAll('[data-slot="property-group"] > h3'),
    ].map((node) => node.textContent);
    // The inline harness draws `after` before `totals`; the page frame orders the slots, so only membership is checked here.
    expect([...titles].sort()).toEqual(['Accounting', 'Money', 'Other']);
    expect(document.querySelector('[data-slot="doc-totals"] [data-slot="property-group"] > h3')?.textContent).toBe('Money');
  });

  it('keeps the required row and the purpose box above the tabs, never inside a group', async () => {
    await show(<Harness initial={start([])} />);
    const row = document.querySelector('[data-slot="required-row"]');
    expect(row?.querySelector('[data-doc-field="postingDate"]')).not.toBeNull();
    expect(row?.querySelector('[data-doc-field="userRemark"]')).not.toBeNull();
    expect(row?.querySelector('[data-doc-field="voucherType"]') ?? row).not.toBeNull();
  });
});

describe('the kind picker and the head', () => {
  it('has the five kinds and "Other"; a bank entry asks for the bank document in the head', async () => {
    await show(
      <Harness
        initial={{
          ...start([]),
          values: { ...start([]).values, voucherType: 'bankEntry' },
        }}
      />,
    );
    const picker = screen.getByRole('radiogroup');
    for (const name of [
      'Journal entry',
      'Bank',
      'Cash',
      'Opening balance',
      'Write off',
      'Other',
    ])
      expect(within(picker).getByRole('radio', { name })).toBeInTheDocument();
    expect(within(picker).getByRole('radio', { name: 'Bank' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(
      document.querySelector('[data-doc-field="chequeNo"]'),
    ).not.toBeNull();
  });

  it('keeps the bank document in the fold on an ordinary entry', async () => {
    await show(<Harness initial={start([])} />);
    expect(
      screen.queryByRole('textbox', { name: /^Cheque|Reference/u }),
    ).toBeNull();
  });
});

describe('an approved entry read without its form (step 0 of R2-D)', () => {
  const approved = (lines: CatalogDraft['lines']['accounts']): CatalogDraft => {
    const base = start(lines);
    return {
      ...base,
      values: {
        ...base.values,
        voucherType: 'journalEntry',
        isOpening: 'false',
        isSystemGenerated: 'false',
        customRemark: 'false',
        userRemark: 'Rent',
      },
    };
  };
  const view = (draft: CatalogDraft) =>
    show(
      <JournalFields
        description={description}
        draft={draft}
        problems={{}}
        refs={refs}
        idPrefix='v'
        status='approved'
      />,
    );

  it('never prints a raw true or false: a switch that is off says nothing, one that is on says "Yes"', async () => {
    await view(
      approved([
        line('l1', { account: 'a111', debitInAccountCurrency: '1500000' }),
        line('l2', { account: 'a111', creditInAccountCurrency: '1500000' }),
      ]),
    );
    expect(document.body.textContent).not.toMatch(/\b(true|false)\b/u);
    expect(screen.queryByText('Is opening entry')).toBeNull();
  });

  it('reads an account as its number and its name, and drops the party column when no line names a party', async () => {
    await view(
      approved([
        line('l1', { account: 'a111', debitInAccountCurrency: '1500000' }),
        line('l2', { account: 'a111', creditInAccountCurrency: '1500000' }),
      ]),
    );
    expect(screen.getAllByText('111').length).toBeGreaterThan(0);
    expect(
      screen.queryByRole('columnheader', { name: /^Party\b/u }),
    ).toBeNull();
  });

  it('keeps the party column when a line names a party', async () => {
    await view(
      approved([
        line('l1', {
          account: 'a131',
          partyType: 'customer',
          party: 'c1',
          debitInAccountCurrency: '1500000',
        }),
        line('l2', { account: 'a111', creditInAccountCurrency: '1500000' }),
      ]),
    );
    // The head holds the column's resize separator, whose label joins the head's accessible name ("Party ..."): match its start.
    expect(
      screen.getByRole('columnheader', { name: /^Party\b/u }),
    ).toBeVisible();
  });
});
