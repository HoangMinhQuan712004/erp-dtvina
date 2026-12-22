// A purchase invoice of a person who may not read the accounting settings (or with Kế toán off) asks Mua hàng's own routes for the
// settings, the stale-rate switch and the rate, and says the day of an older rate; a sales invoice asks Bán hàng's.
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useRateDateNote } from '../../client/hooks/use-exchange-rate.js';
import { useRateLocked } from '../../client/hooks/use-rate-lock.js';
import enUS from '../../client/locales/en-US.js';
import { useInvoiceSettings } from '../../client/pages/accounting/invoices/engine.js';
import { INVOICE_KINDS } from '../../client/pages/accounting/invoices/kinds.js';
import packageMetadata from '../../package.json' with { type: 'json' };

let reads: 'purchasing' | 'accounting' = 'purchasing';
vi.mock('#hooks/use-buying-reads', () => ({
  useBuyingReads: () => reads,
  useSellingReads: () => (reads === 'purchasing' ? 'sales' : 'accounting'),
}));

const asked: string[] = [];
const api = vi.fn(({ path }: ApiCall) => {
  asked.push(path);
  if (/^(purchasing|sales)\/formSettings$/u.test(path))
    return {
      data: {
        settings: { roundingMethod: 'bankers', allowStale: false },
        company: { defaultCurrency: 'VND' },
      },
    };
  if (path === 'purchasing/exchangeRate')
    return { data: { rate: 26070, rateDate: '2026-11-10' } };
  if (path === 'accounting/settings') return { data: { allowStale: true } };
  if (path === 'accounting/company') return { data: {} };
  return new Response(null, { status: 403 });
});

function Probe({
  kind,
}: {
  readonly kind: 'sales' | 'purchase';
}): ReactElement {
  const { ready, company } = useInvoiceSettings(INVOICE_KINDS[kind]);
  const locked = useRateLocked(kind === 'purchase');
  const note = useRateDateNote({
    from: 'USD',
    to: 'VND',
    date: '2026-11-11',
    value: '26070',
    forType: INVOICE_KINDS[kind].type,
    buying: kind === 'purchase' && reads === 'purchasing',
  });
  return (
    <p>
      {ready ? `ready ${company.defaultCurrency ?? ''}` : 'loading'}
      {locked ? ' locked' : ' open'}
      {note ? ` ${note}` : ''}
    </p>
  );
}

const show = (kind: 'sales' | 'purchase') =>
  renderWithApp(<Probe kind={kind} />, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(api),
  });

beforeEach(() => {
  asked.length = 0;
});

describe('what an invoice form reads', () => {
  it("a purchase invoice closed to the books asks Mua hàng's routes and says the day of the rate", async () => {
    reads = 'purchasing';
    show('purchase');

    expect(
      await screen.findByText(/ready VND locked .*10\/11\/2026/u),
    ).toBeInTheDocument();
    expect(asked).toContain('purchasing/formSettings');
    expect(asked).toContain('purchasing/exchangeRate');
    expect(asked.filter((path) => path.startsWith('accounting/'))).toEqual([]);
  });

  it('a sales invoice closed to the books asks Bán hàng, never Mua hàng', async () => {
    reads = 'purchasing';
    show('sales');

    expect(await screen.findByText(/^ready/u)).toBeInTheDocument();
    expect(asked).toContain('sales/formSettings');
    expect(asked.filter((path) => path.startsWith('purchasing/'))).toEqual([]);
  });
});
