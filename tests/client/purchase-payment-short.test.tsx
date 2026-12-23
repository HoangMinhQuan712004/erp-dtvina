// "Trả tiền nhà cung cấp" being filled (storage/ui-workflow/qt-bo-o/mau-tra-tien): the source is chosen before the
// supplier, who is owed stands in a table, invoices and orders are two tables of one voucher, and what is ticked stays
// ticked while the other table is on screen.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FeaturesContext } from '../../client/lib/features.js';
import enUS from '../../client/locales/en-US.js';
import { PayEditForm } from '../../client/pages/purchasing/pay/edit-form.js';
import {
  sourceLabel,
  type PayForm,
} from '../../client/pages/purchasing/pay/model.js';
import {
  emptyForm,
  usePayData,
} from '../../client/pages/purchasing/pay/use-pay.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const invoice = (id: string, outstanding: number) => ({
  id,
  number: `HDM-${id}`,
  billNo: `B-${id}`,
  invoiceDate: '2026-12-01',
  dueDate: '2026-12-22',
  currency: 'VND',
  outstanding,
  bucket: 'thisWeek',
  overdueDays: 0,
  daysLeft: 0,
});

const OPEN = {
  asOf: '2026-12-22',
  weekEnd: '2026-12-27',
  currency: 'VND',
  currencies: ['VND'],
  invoices: [invoice('1', 30_000_000), invoice('2', 20_000_000)],
  orders: [
    {
      id: 'o1',
      number: 'DMH-1',
      orderDate: '2026-12-20',
      scheduleDate: '2026-12-30',
      currency: 'VND',
      total: 10_000_000,
      advancePaid: 0,
      left: 10_000_000,
      advance: null,
    },
  ],
  advances: [],
  credits: [
    {
      invoiceId: 'r1',
      number: 'TMH-1',
      billNo: null,
      currency: 'VND',
      amount: 3_000_000,
      date: '2026-12-20',
    },
  ],
  sources: [
    { id: 'cash', name: null, accountNo: null, currency: 'VND' },
    { id: 'bank1', name: 'Bank one', accountNo: '001', currency: 'VND' },
  ],
  suggestion: [],
  cashWarning: null,
};

const OWED = {
  total: 1,
  rows: [
    {
      supplier: 's1',
      name: 'Plastic Co',
      currency: 'VND',
      overdue: 5_000_000,
      thisWeek: 50_000_000,
      debt: 60_000_000,
      note: { kind: 'overdue', days: 7 },
    },
  ],
};

const calls = vi.fn();

function answer(owed: typeof OWED, may: boolean) {
  return ({ path, json: body }: ApiCall) => {
    calls(path);
    if (path === 'authorization/permissions')
      return { data: { unrestricted: may, permissions: [] } };
    if (path === 'purchasing/pay/sources') return { data: OPEN.sources };
    if (path === 'purchasing/pay/open') return { data: OPEN };
    if (path === 'purchasing/pay/preview') {
      const asked = body as {
        allocations?: readonly { amount: number }[];
        amount?: number;
      };
      return {
        data: {
          currency: 'VND',
          allocations: [],
          ahead: 0,
          total: 0,
          owed: 50_000_000,
          remaining: 50_000_000 - (asked.amount ?? 0),
          cashWarning: null,
          count: 0,
          of: 2,
        },
      };
    }
    if (path === 'purchasing/payables') return { data: owed };
    if (/\/options\//u.test(path)) return { data: [] };
    return new Response(null, { status: 404 });
  };
}

const seen: { form?: PayForm } = {};

function Harness({ initial }: { readonly initial: PayForm }): ReactElement {
  const [form, setForm] = useState(initial);
  useEffect(() => {
    seen.form = form;
  });
  const data = usePayData(form, setForm, {
    companyCurrency: 'VND',
    active: true,
  });
  return (
    <PayEditForm
      form={form}
      data={data}
      onChange={setForm}
      companyCurrency='VND'
      problems={{}}
      idPrefix='t'
      bar={{
        onSave: () => undefined,
        onDiscard: () => undefined,
        send: { label: 'Confirm', onSelect: () => undefined },
      }}
    />
  );
}

async function show(form: Partial<PayForm>, owed = OWED, may = true) {
  calls.mockClear();
  return renderWithApp(
    <FeaturesContext.Provider
      value={{
        status: 'ready',
        answer: { disabled: ['accounting', 'fullEntry'] },
        reload: () => Promise.resolve(),
      }}
    >
      <Harness initial={{ ...emptyForm('2026-12-22'), ...form }} />
    </FeaturesContext.Provider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(answer(owed, may)),
      services: authorizationServices,
    },
  );
}

const amountBox = (): HTMLInputElement =>
  document.querySelector<HTMLInputElement>('[data-doc-field=amount] input')!;
const tick = (name: string): HTMLElement =>
  screen.getByRole('checkbox', { name });

describe('the payment being filled', () => {
  it('has a source before there is a supplier, the first bank account', async () => {
    await show({});
    await waitFor(() => expect(seen.form?.source).toBe('bank1'));
    expect(calls).not.toHaveBeenCalledWith('purchasing/pay/open');
  });

  it('says an account number once', () => {
    expect(
      sourceLabel({ id: 'b', name: 'VCB 001', accountNo: '001' }, 'Cash'),
    ).toBe('VCB 001');
    expect(
      sourceLabel({ id: 'b', name: 'VCB', accountNo: '001' }, 'Cash'),
    ).toBe('VCB 001');
  });

  it('keeps the ticks of one table while the other is on screen, and pays both', async () => {
    const user = userEvent.setup();
    await show({ supplier: 's1', source: 'bank1' });
    await user.click(await screen.findByRole('checkbox', { name: /B-1/u }));
    await waitFor(() =>
      expect(seen.form?.invoices).toEqual({ '1': '30000000' }),
    );
    await user.click(screen.getByText('Prepay orders'));
    await user.click(await screen.findByRole('checkbox', { name: /DMH-1/u }));
    await waitFor(() => expect(seen.form?.orders).toEqual({ o1: '10000000' }));
    expect(seen.form?.invoices).toEqual({ '1': '30000000' });
    expect(amountBox().value.replace(/\D/gu, '')).toBe('40000000');
    const totals = document.querySelector<HTMLElement>(
      '[data-slot=pay-totals]',
    )!;
    expect(totals.querySelector('[data-row=chosen]')).not.toBeNull();
    expect(totals.querySelector('[data-row=ahead]')).not.toBeNull();
    await user.click(screen.getByText('Invoices owed'));
    expect(
      (await screen.findByRole('checkbox', { name: /B-1/u })).getAttribute(
        'aria-checked',
      ),
    ).toBe('true');
  });

  it('takes a return off what is paid', async () => {
    const user = userEvent.setup();
    await show({ supplier: 's1', source: 'bank1' });
    await user.click(await screen.findByRole('checkbox', { name: /B-1/u }));
    await user.click(
      tick(enUS.purchasingPay.takeCredit.replace('{{number}}', 'TMH-1')),
    );
    await waitFor(() => expect(seen.form?.credits).toEqual({ r1: '3000000' }));
    expect(amountBox().value.replace(/\D/gu, '')).toBe('27000000');
  });

  it('lists who is owed, and a click chooses the supplier without losing the source', async () => {
    const user = userEvent.setup();
    await show({});
    const table = await screen.findByText('Plastic Co');
    await waitFor(() => expect(seen.form?.source).toBe('bank1'));
    await user.click(table);
    await waitFor(() => expect(seen.form?.supplier).toBe('s1'));
    expect(seen.form?.source).toBe('bank1');
  });

  it('asks nothing of someone who may not view the payables', async () => {
    await show({}, OWED, false);
    expect(
      await screen.findByText(enUS.purchasingPay.chooseSupplier),
    ).toBeVisible();
    expect(calls).not.toHaveBeenCalledWith('purchasing/payables');
  });

  it('says so when nobody is owed', async () => {
    await show({}, { total: 0, rows: [] });
    expect(
      await screen.findByText(enUS.purchasingPay.owesNobody),
    ).toBeVisible();
    expect(within(document.body).queryByText('Plastic Co')).toBeNull();
  });
});
