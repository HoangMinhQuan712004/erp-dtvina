// U-B17: the exchange gain or loss block of an approved foreign currency payment. The journals the server made are found by their remark
// among the answer of the journal list (`{ data: { items } }`), shown as links by number; a payment with no difference shows nothing;
// a difference with no journal shows nothing (the journals are made in the approval's own transaction, so there is nothing to retry).
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { GainLossBlock } from '../../client/pages/accounting/payments/gain-loss-block.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

let journals: Record<string, unknown>[] = [];
const api = vi.fn(({ path }: ApiCall) => {
  if (path.startsWith('documents/journalEntry/records'))
    return { data: { items: journals } };
  return new Response(null, { status: 404 });
});

const show = (pending: number) =>
  renderWithApp(
    <GainLossBlock number='CTT-2026-00001' pending={pending} />,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(api),
      services: authorizationServices,
    },
  );

beforeEach(() => {
  api.mockClear();
  journals = [];
});

describe('the exchange gain or loss block of a payment', () => {
  it('links the journals whose remark names the payment, by number', async () => {
    journals = [
      {
        id: 'j1',
        number: 'PKT-2026-00009',
        status: 'approved',
        voucherType: 'exchangeGainOrLoss',
        remark:
          'Exchange gain or loss of CTT-2026-00001 against salesInvoice HDB-1',
      },
      {
        id: 'j2',
        number: 'PKT-2026-00008',
        status: 'approved',
        voucherType: 'exchangeGainOrLoss',
        remark:
          'Exchange gain or loss of CTT-2026-00002 against salesInvoice HDB-2',
      },
    ];
    await show(1);
    const link = await screen.findByRole('link', { name: 'PKT-2026-00009' });
    expect(link).toHaveAttribute('href', expect.stringContaining('j1'));
    // Another payment's journal is not this one's.
    expect(screen.queryByRole('link', { name: 'PKT-2026-00008' })).toBeNull();
  });

  it('shows nothing for a payment with no difference, nor for one whose journals are not found', async () => {
    const none = await show(0);
    await waitFor(() => expect(api).not.toHaveBeenCalled());
    expect(
      none.container.querySelector('[data-slot=gain-loss-block]'),
    ).toBeNull();
    none.unmount();
    const empty = await show(1);
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(
      empty.container.querySelector('[data-slot=gain-loss-block]'),
    ).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
