// B10 step 0: the "Chứng từ tham chiếu" cell of a journal entry line as `journal_entry.js` has it: a type, then the vouchers of that
// type this line may name (`reference_name_query`), and choosing one writes in what it owes (`get_outstanding`).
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
import { cleanup, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import {
  asksOutstanding,
  REFERENCE_CHOICES,
  withOutstanding,
  withReferenceType,
} from '../../client/pages/accounting/journal/reference-fill.js';
import { ReferencePicker } from '../../client/pages/accounting/journal/reference-picker.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const calls: ApiCall[] = [];
const api = vi.fn((call: ApiCall) => {
  calls.push(call);
  if (call.path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (call.path === 'accounting/journalEntries/referenceChoices')
    return {
      data: [
        {
          id: 'si-1',
          code: 'HDB-2026-00001',
          number: 'HDB-2026-00001',
          name: 'Khách A',
          active: true,
          postingDate: '2026-06-15',
          outstanding: 1_000_000,
        },
      ],
    };
  return { data: [] };
});

const mount = (element: React.ReactElement) =>
  renderWithApp(element, {
    route: '/',
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    services: ((app: {
      container: {
        singleton: (
          token: unknown,
          factory: (resolver: never) => unknown,
        ) => void;
      };
    }) =>
      app.container.singleton(
        authorizationClientToken,
        ((resolver: { resolve: (token: unknown) => never }) =>
          new AuthorizationClient(resolver.resolve(apiClientToken))) as never,
      )) as never,
  });

afterEach(cleanup);
beforeEach(() => {
  api.mockClear();
  calls.length = 0;
});

describe('what choosing a voucher writes into the line', () => {
  it('asks only when the line lacks the amount the voucher would put there, as the reference_name handler does', () => {
    const base = { referenceName: 'x' };
    // A purchase invoice asks when there is no Nợ, a sales invoice when there is no Có, a journal entry when there is neither.
    expect(asksOutstanding({ ...base, referenceType: 'purchaseInvoice' })).toBe(true);
    expect(
      asksOutstanding({ ...base, referenceType: 'purchaseInvoice', debitInAccountCurrency: '5' }),
    ).toBe(false);
    expect(
      asksOutstanding({ ...base, referenceType: 'purchaseInvoice', creditInAccountCurrency: '5' }),
    ).toBe(true);
    expect(asksOutstanding({ ...base, referenceType: 'salesInvoice' })).toBe(true);
    expect(
      asksOutstanding({ ...base, referenceType: 'salesInvoice', creditInAccountCurrency: '5' }),
    ).toBe(false);
    expect(asksOutstanding({ ...base, referenceType: 'journalEntry' })).toBe(true);
    expect(
      asksOutstanding({ ...base, referenceType: 'journalEntry', debitInAccountCurrency: '1' }),
    ).toBe(false);
    // A payment entry, an order, or no name asks nothing.
    expect(asksOutstanding({ ...base, referenceType: 'paymentEntry' })).toBe(false);
    expect(asksOutstanding({ referenceType: 'salesInvoice', referenceName: '' })).toBe(false);
  });

  it('writes the side, the amount, the party and the due date, and empties the other side', () => {
    expect(
      withOutstanding(
        { debitInAccountCurrency: '9', referenceType: 'salesInvoice', referenceName: 'si-1' },
        {
          side: 'credit',
          amount: 1_000_000,
          partyType: 'customer',
          party: 'c1',
          dueDate: '2026-07-15',
        },
      ),
    ).toMatchObject({
      creditInAccountCurrency: '1000000',
      debitInAccountCurrency: '',
      partyType: 'customer',
      party: 'c1',
      referenceDueDate: '2026-07-15',
    });
    // A journal entry gives no party and no due date: the line keeps its own.
    expect(
      withOutstanding({ party: 'mine' }, { side: 'debit', amount: 5 }),
    ).toMatchObject({ debitInAccountCurrency: '5', party: 'mine' });
  });

  it('forgets the voucher when the type changes, and keeps it when the type is the same', () => {
    expect(
      withReferenceType(
        { referenceType: 'salesInvoice', referenceName: 'si-1', referenceDueDate: '2026-07-15' },
        'journalEntry',
      ),
    ).toEqual({ referenceType: 'journalEntry', referenceName: '', referenceDueDate: '' });
    expect(
      withReferenceType({ referenceType: 'salesInvoice', referenceName: 'si-1' }, 'salesInvoice'),
    ).toEqual({ referenceType: 'salesInvoice', referenceName: 'si-1' });
  });

  it('offers the four types that exist and no order', () => {
    expect([...REFERENCE_CHOICES].sort()).toEqual(
      ['journalEntry', 'paymentEntry', 'purchaseInvoice', 'salesInvoice'].sort(),
    );
  });
});

describe('the picker of the voucher', () => {
  it('waits for the type, then for the account of an invoice, and asks nothing meanwhile', async () => {
    await mount(
      <ReferencePicker
        id='r'
        label='Reference'
        type=''
        account=''
        party=''
        costCenter=''
        value=''
        invalid={false}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Reference' })).toBeDisabled();
    expect(screen.getByText('Choose the voucher type first')).toBeInTheDocument();
    expect(calls.some((call) => call.path.includes('referenceChoices'))).toBe(false);
    cleanup();
    await mount(
      <ReferencePicker
        id='r'
        label='Reference'
        type='salesInvoice'
        account=''
        party=''
        costCenter=''
        value=''
        invalid={false}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Reference' })).toBeDisabled();
    expect(screen.getByText('Choose the account of the line first')).toBeInTheDocument();
  });

  it('lists the vouchers filtered by the line and hands back the one chosen', async () => {
    const onChange = vi.fn();
    await mount(
      <ReferencePicker
        id='r'
        label='Reference'
        type='salesInvoice'
        account='acc-131'
        party='c1'
        costCenter='cc-1'
        value=''
        invalid={false}
        onChange={onChange}
      />,
    );
    await userEvent.click(screen.getByRole('combobox', { name: 'Reference' }));
    const option = await screen.findByText('HDB-2026-00001');
    const request = calls.find((call) => call.path.includes('referenceChoices'));
    expect(request?.query).toMatchObject({
      type: 'salesInvoice',
      account: 'acc-131',
      party: 'c1',
      costCenter: 'cc-1',
    });
    await userEvent.click(option);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls[0]?.[0]).toBe('si-1');
  });
});
