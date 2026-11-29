// R1-C2: what the payment screen on the document frame still owed a test (docs/design/accounting-ui.md "Làm lại 2"):
// "Sửa sau khi duyệt" on a payment, "Hiện còn" only when the balance moved and its colour, the allocation table's number
// never wrapping, and a figure drawn once between the save bar and the totals card.
import {
  renderWithApp,
  answerApi,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AfterApprovalEditor } from '../../client/components/accounting-document/after-approval-editor.js';
import { DocBar } from '../../client/components/document-form/index.js';
import enUS from '../../client/locales/en-US.js';
import { allocateOldestFirst } from '../../client/pages/accounting/payments/calc.js';
import { useOutstandingLoader } from '../../client/pages/accounting/payments/outstanding.js';
import { owedNowTone } from '../../client/pages/accounting/payments/owed-now.js';
import { ReferencesTable } from '../../client/pages/accounting/payments/references-table.js';
import type { LineDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const options = (fetch?: ReturnType<typeof answerApi>) => ({
  namespace: packageMetadata.name,
  namespaces: { [packageMetadata.name]: enUS },
  ...(fetch ? { fetch } : {}),
});

describe('"Sửa sau khi duyệt" on an approved payment', () => {
  it('is closed until asked, then sends only the changed field of the payment', async () => {
    const calls: ApiCall[] = [];
    const api = vi.fn((call: ApiCall) => {
      calls.push(call);
      return { data: [] };
    });
    await renderWithApp(
      <AfterApprovalEditor
        type='paymentEntry'
        id='pt1'
        record={{ id: 'pt1', costCenter: '', partyName: 'Khách cũ' }}
        label={(key) => key}
      />,
      options(answerApi(api)),
    );
    const user = userEvent.setup();
    expect(screen.queryByRole('textbox', { name: 'partyName' })).toBeNull();
    await user.click(
      screen.getByRole('button', { name: 'Edit after approval' }),
    );
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();
    const name = screen.getByRole('textbox', { name: 'partyName' });
    await user.clear(name);
    await user.type(name, 'Khách mới');
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'PATCH')).toBe(true),
    );
    const patch = calls.find((call) => call.method === 'PATCH');
    expect(patch?.path).toBe('documents/paymentEntry/records/pt1');
    expect(patch?.json).toEqual({ values: { partyName: 'Khách mới' } });
  });
});

describe('"Hiện còn" in the allocation table', () => {
  it('is paid in full at 0, neutral when the balance only went down, amber only when it grew', () => {
    expect(owedNowTone(0, '82764000')).toBe('paid');
    expect(owedNowTone(10, '82764000')).toBe('less');
    expect(owedNowTone(90000000, '82764000')).toBe('more');
  });

  const row = (atEntry: string): LineDraft => ({
    key: 'r1',
    values: {
      referenceDoctype: 'salesInvoice',
      referenceName: 'inv1',
      dueDate: '2026-12-02',
      totalAmount: '82764000',
      outstandingAmount: atEntry,
      allocatedAmount: '82764000',
    },
  });
  const draw = (atEntry: string, now: number | undefined) =>
    renderWithApp(
      <ReferencesTable
        rows={[row(atEntry)]}
        fields={[]}
        head={{}}
        numbers={{ inv1: 'HDB-2026-00005' }}
        current={new Map(now === undefined ? [] : [['inv1', now]])}
        problems={{}}
        language='en-US'
        idPrefix='t'
      />,
      options(),
    );

  it('shows nothing when the balance is what it was at the entry', async () => {
    await draw('82764000', 82764000);
    expect(document.querySelector('[data-slot="owed-now"]')).toBeNull();
  });

  it('says "paid in full" in green at 0, never red', async () => {
    await draw('82764000', 0);
    const line = document.querySelector('[data-slot="owed-now"]');
    expect(line).toHaveTextContent('Now 0 (paid in full)');
    expect(line).toHaveAttribute('data-tone', 'paid');
    expect(line?.className).toContain('text-tone-green-foreground');
    expect(line?.className).not.toContain('destructive');
    expect(line?.className).not.toContain('amber');
  });

  it('is neutral for a smaller balance and amber for a larger one', async () => {
    const { unmount } = await draw('82764000', 1000);
    expect(
      document.querySelector('[data-slot="owed-now"]')?.className,
    ).toContain('text-muted-foreground');
    unmount();
    await draw('82764000', 90000000);
    expect(
      document.querySelector('[data-slot="owed-now"]')?.className,
    ).toContain('text-tone-amber-foreground');
  });

  it('keeps the document number on one line with its kind beneath, and a short header with the full words as tooltip', async () => {
    await draw('82764000', 0);
    const number = document.querySelector('[data-slot="document-number"]');
    expect(number).toHaveTextContent('HDB-2026-00005');
    expect(number?.className).toContain('whitespace-nowrap');
    // No column of its own for the kind: it is the small line under the number.
    expect(screen.queryByRole('columnheader', { name: 'Kind' })).toBeNull();
    const header = screen.getByRole('columnheader', { name: 'Owed then' });
    expect(header).toHaveAttribute('title', 'Owed when the entry was made');
  });
});

describe('a figure is drawn once: the save bar and the totals card', () => {
  const primary = { label: 'Save', onSelect: () => undefined };

  it('the bar draws `figures` only where no right column does (hidden from 64rem of pane)', async () => {
    await renderWithApp(
      <DocBar figures={<span>Left to allocate 5</span>} primary={primary} />,
      options(),
    );
    const wrapper = document.querySelector('[data-slot="doc-bar-figures"]');
    expect(wrapper).toHaveTextContent('Left to allocate 5');
    expect(wrapper?.className).toContain('@min-[64rem]/doc:hidden');
    expect(wrapper?.className).toContain('@max-[40rem]/doc:hidden');
  });

  it('with nothing to show the bar is only the button, not a second total', async () => {
    await renderWithApp(<DocBar primary={primary} />, options());
    expect(document.querySelector('[data-slot="doc-bar-figures"]')).toBeNull();
  });

  it('an edit still replaces `figures` with "N cells changed"', async () => {
    await renderWithApp(
      <DocBar
        figures={<span>Left to allocate 5</span>}
        edited={2}
        primary={primary}
      />,
      options(),
    );
    expect(screen.queryByText('Left to allocate 5')).toBeNull();
    expect(screen.getByText('2 cells changed, not saved')).toBeInTheDocument();
  });
});

describe('the bar draws a total only while the totals card is out of sight', () => {
  const primary = { label: 'Save', onSelect: () => undefined };
  type Callback = (entries: { isIntersecting: boolean }[]) => void;
  const observers: { callback: Callback; target?: Element }[] = [];
  class FakeObserver {
    private readonly entry: { callback: Callback; target?: Element };
    constructor(callback: Callback) {
      this.entry = { callback };
      observers.push(this.entry);
    }
    observe(target: Element) {
      this.entry.target = target;
    }
    disconnect() {
      observers.splice(observers.indexOf(this.entry), 1);
    }
  }

  it('shows the total while the card is below the fold, hides it once the card is in view, and shows it again after', async () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    try {
      await renderWithApp(
        <div>
          <div id='doc-totals'>card</div>
          <DocBar
            total={{ label: 'Payable', value: '14.990.000' }}
            primary={primary}
          />
        </div>,
        options(),
      );
      const total = () => document.querySelector('[data-slot="doc-bar-total"]');
      await waitFor(() => expect(observers.length).toBe(1));
      expect(observers[0]?.target?.id).toBe('doc-totals');
      expect(total()).toHaveTextContent('14.990.000');
      act(() => observers[0]?.callback([{ isIntersecting: true }]));
      expect(total()).toBeNull();
      act(() => observers[0]?.callback([{ isIntersecting: false }]));
      expect(total()).toHaveTextContent('14.990.000');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hides the left-over figure with it, and shows "N cells changed" again where the total was crowding it out', async () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    try {
      await renderWithApp(
        <div>
          <div id='doc-totals'>card</div>
          <DocBar
            total={{ label: 'Payable', value: '1' }}
            figures={<span>Left 5</span>}
            primary={primary}
          />
        </div>,
        options(),
      );
      await waitFor(() => expect(observers.length).toBe(1));
      expect(screen.getByText('Left 5')).toBeInTheDocument();
      act(() => observers[0]?.callback([{ isIntersecting: true }]));
      expect(screen.queryByText('Left 5')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('keeps the total where the browser cannot observe', async () => {
    await renderWithApp(
      <div>
        <div id='doc-totals'>card</div>
        <DocBar total={{ label: 'Payable', value: '7' }} primary={primary} />
      </div>,
      options(),
    );
    expect(
      document.querySelector('[data-slot="doc-bar-total"]'),
    ).toHaveTextContent('7');
  });

  it('the total button is hidden by the pane width from 64rem, where the right column holds it', async () => {
    await renderWithApp(
      <DocBar total={{ label: 'Payable', value: '7' }} primary={primary} />,
      options(),
    );
    expect(
      document.querySelector('[data-slot="doc-bar-total"]')?.className,
    ).toContain('@min-[64rem]/doc:hidden');
  });
});

describe('the allocation follows ERPNext when a return is among the documents', () => {
  const doc = (id: string, due: string, outstanding: number) => ({
    type: 'salesInvoice',
    id,
    number: id,
    dueDate: due,
    total: Math.abs(outstanding),
    outstanding,
    billNo: '',
    account: '',
    postingDate: null,
  });
  const documents = [
    doc('a', '2026-01-01', 30_000_000),
    doc('r', '2026-01-02', -10_000_000),
    doc('b', '2026-01-03', 20_000_000),
  ];
  const net = (taken: Map<string, number>) =>
    [...taken.values()].reduce((sum, value) => sum + value, 0);

  it('takes the return only as far as it makes room: what is paid is the net of what is taken and given back', () => {
    // 50M owed, 10M to give back: paying 40M uses the whole return (40M + 10M from the invoices, less 10M).
    const full = allocateOldestFirst(documents, 40_000_000);
    expect([full.get('a'), full.get('r'), full.get('b')]).toEqual([
      30_000_000, -10_000_000, 20_000_000,
    ]);
    expect(net(full)).toBe(40_000_000);
    // Paying 45M needs only 5M of the return.
    const part = allocateOldestFirst(documents, 45_000_000);
    expect([part.get('a'), part.get('r'), part.get('b')]).toEqual([
      30_000_000, -5_000_000, 20_000_000,
    ]);
    expect(net(part)).toBe(45_000_000);
    // Paying 10M asks the whole return back, and is spread over the oldest first.
    const small = allocateOldestFirst(documents, 10_000_000);
    expect([small.get('a'), small.get('r'), small.get('b')]).toEqual([
      20_000_000, -10_000_000, 0,
    ]);
    expect(net(small)).toBe(10_000_000);
  });

  it('subtracts the deductions from what is paid before spreading it', () => {
    const taken = allocateOldestFirst(
      documents.slice(0, 1),
      30_000_000,
      (v) => v,
      500_000,
    );
    expect(taken.get('a')).toBe(29_500_000);
  });
});

describe('"Lấy chứng từ còn nợ" filters like ERPNext\'s "Get Outstanding Invoices"', () => {
  it('sends the posting and due ranges, the amount limits and the cost centre', async () => {
    const calls: ApiCall[] = [];
    const api = vi.fn((call: ApiCall) => {
      calls.push(call);
      return { data: { items: [] } };
    });
    function Probe() {
      const load = useOutstandingLoader();
      return (
        <button
          type='button'
          onClick={() =>
            void load({
              partyType: 'customer',
              party: 'c1',
              filter: {
                from: '2026-11-01',
                to: '2026-11-29',
                dueFrom: '2026-12-01',
                dueTo: '2026-12-31',
                above: '100',
                below: '900',
                costCenter: 'cc1',
              },
            })
          }
        >
          load
        </button>
      );
    }
    await renderWithApp(<Probe />, options(answerApi(api)));
    await userEvent.setup().click(screen.getByRole('button', { name: 'load' }));
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    const filter = JSON.parse(String(calls[0]?.query?.filter)) as {
      field: string;
      op: string;
      value: unknown;
    }[];
    const has = (field: string, op: string, value: unknown) =>
      expect(filter).toContainEqual({ field, op, value });
    has('postingDate', 'gte', '2026-11-01');
    has('postingDate', 'lte', '2026-11-29');
    has('dueDate', 'gte', '2026-12-01');
    has('dueDate', 'lte', '2026-12-31');
    has('outstandingAmount', 'gt', 100);
    has('outstandingAmount', 'lt', 900);
    has('costCenter', 'eq', 'cc1');
    has('customer', 'eq', 'c1');
    expect(calls[0]?.path).toBe('documents/salesInvoice/records');
  });
});
