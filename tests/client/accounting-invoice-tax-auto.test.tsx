// U11-B12 step 0: the tax template a tax rule picks goes into a sales invoice when the customer changes; a tax table the person
// edited by hand is kept and the template is offered ("Dùng mẫu …"), as engine.ts describes.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { useInvoiceEngine } from '../../client/pages/accounting/invoices/engine.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const template = (id: string, name: string, rate: string) => ({
  data: {
    id,
    name,
    lines: {
      taxes: [
        {
          id: `${id}-row`,
          chargeType: 'onNetTotal',
          accountHead: 'tax-account',
          description: name,
          rate,
        },
      ],
    },
  },
});

const asked: ApiCall[] = [];
const api = vi.fn((call: ApiCall) => {
  const { path } = call;
  if (path === 'accounting/taxTemplate') {
    asked.push(call);
    return { data: { taxesAndCharges: 't10', taxCategory: null } };
  }
  if (path === 'documents/salesTaxesAndChargesTemplate/records/t10')
    return template('t10', 'VAT 10%', '10');
  if (/^documents\/customer\/records\//u.test(path))
    return { data: { id: 'c2', name: 'Customer 2', lines: {} } };
  if (/\/options\//u.test(path)) return { data: [] };
  return new Response(null, { status: 404 });
});

const start: CatalogDraft = {
  values: { postingDate: '2026-11-29', customer: 'c1', taxesAndCharges: '' },
  lines: { items: [], taxes: [] },
};

function Harness({ initial }: { readonly initial: CatalogDraft }): ReactElement {
  const [draft, setDraft] = useState(initial);
  const engine = useInvoiceEngine({
    kind: INVOICE_KINDS.sales,
    draft,
    onChange: (next) => setDraft(next),
    settings: { roundingMethod: 'bankers' } as never,
    company: {} as never,
  });
  const taxes = draft.lines.taxes ?? [];
  return (
    <div>
      <p data-testid='template'>{draft.values.taxesAndCharges ?? ''}</p>
      <p data-testid='rows'>
        {taxes.map((row) => `${row.values.description}:${row.values.rate}`).join('|')}
      </p>
      <button
        type='button'
        onClick={() =>
          engine.change({ ...draft, values: { ...draft.values, customer: 'c2' } })
        }
      >
        change customer
      </button>
      <button
        type='button'
        onClick={() =>
          engine.change({
            ...draft,
            lines: {
              ...draft.lines,
              taxes: [
                {
                  key: 'hand',
                  values: {
                    chargeType: 'onNetTotal',
                    accountHead: 'tax-account',
                    description: 'Hand made',
                    rate: '5',
                  },
                },
              ],
            },
          })
        }
      >
        edit by hand
      </button>
      {engine.taxOffer ? (
        <button type='button' onClick={engine.applyTaxOffer}>
          {`Use template ${engine.taxOffer.name}`}
        </button>
      ) : null}
    </div>
  );
}

const show = (initial: CatalogDraft) =>
  renderWithApp(<Harness initial={initial} />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
  });

describe('the tax template a tax rule picks', () => {
  it('fills the tax table when the customer changes and the table is empty', async () => {
    asked.length = 0;
    const user = userEvent.setup();
    await show(start);
    await user.click(screen.getByRole('button', { name: 'change customer' }));
    await waitFor(() =>
      expect(screen.getByTestId('template')).toHaveTextContent('t10'),
    );
    await waitFor(() =>
      expect(screen.getByTestId('rows')).toHaveTextContent('VAT 10%:10'),
    );
    // The rule is asked for the new customer and the day.
    expect(asked.at(-1)?.query).toMatchObject({
      partyType: 'customer',
      party: 'c2',
      postingDate: '2026-11-29',
    });
    expect(screen.queryByRole('button', { name: /Use template/u })).toBeNull();
  });

  it('keeps a hand-edited tax table and offers the template instead', async () => {
    const user = userEvent.setup();
    await show(start);
    await user.click(screen.getByRole('button', { name: 'edit by hand' }));
    await user.click(screen.getByRole('button', { name: 'change customer' }));
    const offer = await screen.findByRole('button', { name: 'Use template VAT 10%' });
    // Nothing was overwritten.
    expect(screen.getByTestId('rows')).toHaveTextContent('Hand made:5');
    expect(screen.getByTestId('template')).toHaveTextContent('');
    await act(async () => {
      await user.click(offer);
    });
    await waitFor(() =>
      expect(screen.getByTestId('rows')).toHaveTextContent('VAT 10%:10'),
    );
    expect(screen.getByTestId('template')).toHaveTextContent('t10');
    expect(screen.queryByRole('button', { name: /Use template/u })).toBeNull();
  });
});
