// "Trả hàng nhà cung cấp" (storage/ui-workflow/qt-bo-o/mau-tra-hang): first the table of what can still be returned,
// then the form with its batch column, "Trả hết", the refusal that locks "Xác nhận" and the three blocks of money.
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
import { ReturnForm } from '../../client/pages/purchasing/return/form.js';
import {
  draftOfSource,
  type ReturnSource,
} from '../../client/pages/purchasing/return/model.js';
import { ReturnPicker } from '../../client/pages/purchasing/return/picker.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const line = (id: string, name: string, batchNo: string | null) => ({
  sourceLineId: id,
  itemCode: `item-${id}`,
  itemName: name,
  uom: 'kg',
  uomName: 'kg',
  warehouseName: 'Main store',
  batchNo,
  received: 100,
  returnable: 96,
  onHand: 96,
  orderShort: null,
});

const SOURCE: ReturnSource = {
  type: 'purchaseInvoice',
  id: 'i1',
  number: 'HDM-1',
  billNo: '00001102',
  supplier: 's1',
  supplierName: 'Plastic Co',
  orders: [],
  currency: 'VND',
  paid: false,
  canReturn: true,
  reason: null,
  invoices: [],
  draftInvoices: [],
  owed: 35_970_000,
  canCreate: true,
  lines: [line('a', 'PP resin', null), line('b', 'Blue pigment', 'LOT-7')],
};

const money = {
  owed: 35_970_000,
  goods: 1_900_000,
  tax: 190_000,
  taxLater: 190_000,
  takenOff: 1_900_000,
  left: 34_070_000,
  owedBack: 0,
};

const sent = vi.fn();

function answer({ path, json: body }: ApiCall) {
  if (path === 'authorization/permissions')
    return { data: { unrestricted: true, permissions: [] } };
  if (path === 'purchasing/returns/preview') {
    const asked = body as {
      lines: readonly { sourceLineId: string; qty: number }[];
    };
    const over = asked.lines.findIndex((one) => one.qty > 96);
    return {
      data: {
        count: asked.lines.length,
        lines: [],
        money,
        error:
          over < 0
            ? null
            : {
                reason: 'PURCHASING_RETURN_OVER',
                field: `lines.items.${over}.qty`,
                metadata: { item: 'PP resin', qty: 96, uom: 'kg', onHand: 96 },
              },
      },
    };
  }
  if (path === 'purchasing/returns/sources')
    return {
      data: {
        next: null,
        items: [
          {
            id: 'r1',
            type: 'purchaseReceipt',
            number: 'PNH-1',
            billNo: null,
            supplierName: 'Plastic Co',
            postingDate: '2026-12-21',
            items: ['PP resin', 'Blue pigment', 'Tin 20 L'],
            more: 2,
          },
        ],
      },
    };
  if (/\/options\//u.test(path)) return { data: [] };
  return new Response(null, { status: 404 });
}

const seen: { draft?: CatalogDraft } = {};

function Harness({
  source,
  initial,
  onReselect,
}: {
  readonly source: ReturnSource;
  readonly initial: CatalogDraft;
  readonly onReselect?: () => void;
}): ReactElement {
  const [draft, setDraft] = useState(initial);
  useEffect(() => {
    seen.draft = draft;
  });
  return (
    <ReturnForm
      source={source}
      draft={draft}
      onChange={setDraft}
      problems={{}}
      idPrefix='t'
      onReselect={onReselect}
      bar={{
        busy: false,
        edited: 0,
        onSave: () => undefined,
        onDiscard: () => undefined,
        send: { label: 'Confirm', onSelect: sent },
      }}
    />
  );
}

async function render(node: ReactElement) {
  return renderWithApp(
    <FeaturesContext.Provider
      value={{
        status: 'ready',
        answer: { disabled: ['accounting', 'fullEntry', 'serialNumbers'] },
        reload: () => Promise.resolve(),
      }}
    >
      {node}
    </FeaturesContext.Provider>,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(answer),
      services: authorizationServices,
    },
  );
}

const show = (
  source: ReturnSource = SOURCE,
  initial: CatalogDraft = draftOfSource(source),
  onReselect?: () => void,
) =>
  render(<Harness source={source} initial={initial} onReselect={onReselect} />);

const qtyBox = (name: string): HTMLInputElement =>
  screen.getByRole('textbox', { name: `Returning now: ${name}` });
const block = (slot: string): HTMLElement | null =>
  document.querySelector<HTMLElement>(`[data-slot=${slot}]`);
const confirm = (): HTMLElement =>
  screen.getByRole('button', { name: /Confirm/u });
const qtys = () => seen.draft!.lines.items!.map((row) => row.values.qty);

describe('picking what goes back', () => {
  it('names the goods of each document and how many more there are', async () => {
    await render(
      <ReturnPicker supplierSource='documents/purchaseReceipt/options/supplier' />,
    );
    const row = await screen.findByRole('row', { name: /PNH-1/u });
    expect(row).toHaveTextContent('PP resin, Blue pigment, Tin 20 L');
    expect(row).toHaveTextContent('and 2 more items');
    expect(
      within(row).getAllByRole('link', { name: 'Return goods' })[0],
    ).toHaveAttribute(
      'href',
      expect.stringContaining('returnType=purchaseReceipt&returnOf=r1'),
    );
  });
});

describe('the return being filled', () => {
  it('shows the batch and what was received, and returns everything left at once', async () => {
    const user = userEvent.setup();
    const reselect = vi.fn();
    await show(SOURCE, undefined, reselect);
    expect(screen.getByText('LOT-7')).toBeInTheDocument();
    expect(screen.getAllByText('Batch')[0]).toBeInTheDocument();
    expect(screen.getAllByText('Received')[0]).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Return all' }));
    await waitFor(() => expect(qtys()).toEqual(['96', '96']));
    // The cursor goes to the first reason still missing; reasons are not filled in.
    expect(document.activeElement).toHaveAccessibleName(/PP resin/u);
    expect(seen.draft!.lines.items![0]!.values.returnReason).toBe('');
    await user.click(
      screen.getByRole('button', { name: 'Pick another document' }),
    );
    expect(reselect).toHaveBeenCalled();
  });

  it('has no batch column without batches', async () => {
    await show({ ...SOURCE, lines: [line('a', 'PP resin', null)] });
    expect(screen.queryByText('Batch')).not.toBeInTheDocument();
  });

  it('locks Confirm on more than can go back, and takes the offered figure', async () => {
    const user = userEvent.setup();
    await show();
    await user.type(qtyBox('PP resin'), '200');
    await user.tab();
    const refused = await waitFor(() => {
      const found = block('return-refused');
      expect(found).not.toBeNull();
      return found!;
    });
    expect(confirm()).toBeDisabled();
    await user.click(within(refused).getByRole('button'));
    await waitFor(() => expect(qtys()[0]).toBe('96'));
    await waitFor(() => expect(confirm()).toBeEnabled());
  });

  it('works out the debt of the invoice', async () => {
    const user = userEvent.setup();
    await show();
    await user.type(qtyBox('PP resin'), '40');
    await user.tab();
    await waitFor(() =>
      expect(block('return-money')).toHaveTextContent('34,070,000'),
    );
    expect(block('return-money')).toHaveTextContent('Before the return');
    expect(document.body).toHaveTextContent('Invoice 00001102');
    expect(block('return-bill')).not.toBeNull();
  });

  it('speaks of the receipt, without a choice of invoice', async () => {
    await show({ ...SOURCE, type: 'purchaseReceipt', billNo: null });
    expect(block('return-money')).toHaveTextContent('Still owed');
    expect(block('return-bill')).toBeNull();
  });

  it('says what the supplier owes back once the invoice is paid', async () => {
    await show({ ...SOURCE, paid: true, owed: 0 });
    expect(block('return-money')).toHaveTextContent('Plastic Co owes');
  });

  it('shows no money to someone who sees no prices', async () => {
    await show({ ...SOURCE, owed: null });
    expect(block('return-money')).toBeNull();
    expect(block('return-bill')).not.toBeNull();
  });

  it('opens a saved draft with what it holds', async () => {
    await show(
      SOURCE,
      draftOfSource(SOURCE, {
        postingDate: '2026-12-20',
        returnDocumentNo: 'TH-9',
        lines: {
          items: [
            { purchaseInvoiceItem: 'b', qty: -5, returnReason: 'Lumped' },
          ],
        },
      }),
    );
    expect(qtyBox('Blue pigment')).toHaveValue('5');
    expect(screen.getByDisplayValue('TH-9')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Lumped')).toBeInTheDocument();
    expect(screen.getByText('returning 1 of 2 items')).toBeInTheDocument();
  });
});
