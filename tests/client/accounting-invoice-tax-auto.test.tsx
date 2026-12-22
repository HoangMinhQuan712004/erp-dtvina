// U11-B12 step 0: the tax template a tax rule picks goes into a sales invoice when the customer changes and replaces the tax
// table, edited by hand or not (party.py `set_taxes`, transaction.js `taxes_and_charges`), as engine.ts describes.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { useInvoiceEngine } from '../../client/pages/accounting/invoices/engine.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
import type { CatalogDraft } from '../../client/pages/catalogs/form-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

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
  // Asked through Bán hàng or through the books, whichever the person may read.
  if (path === 'accounting/taxTemplate' || path === 'sales/taxTemplate') {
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

function Harness({
  initial,
}: {
  readonly initial: CatalogDraft;
}): ReactElement {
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
        {taxes
          .map((row) => `${row.values.description}:${row.values.rate}`)
          .join('|')}
      </p>
      <button
        type='button'
        onClick={() =>
          engine.change({
            ...draft,
            values: { ...draft.values, customer: 'c2' },
          })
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
    </div>
  );
}

const show = (initial: CatalogDraft) =>
  renderWithApp(<Harness initial={initial} />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
    // The engine asks whether the person may read the accounting settings.
    services: authorizationServices,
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
      party: 'c2',
      postingDate: '2026-11-29',
    });
  });

  it('replaces a hand-edited tax table with the template, as ERPNext does', async () => {
    const user = userEvent.setup();
    await show(start);
    await user.click(screen.getByRole('button', { name: 'edit by hand' }));
    await user.click(screen.getByRole('button', { name: 'change customer' }));
    await waitFor(() =>
      expect(screen.getByTestId('rows')).toHaveTextContent('VAT 10%:10'),
    );
    expect(screen.getByTestId('rows')).not.toHaveTextContent('Hand made');
    expect(screen.getByTestId('template')).toHaveTextContent('t10');
  });
});
