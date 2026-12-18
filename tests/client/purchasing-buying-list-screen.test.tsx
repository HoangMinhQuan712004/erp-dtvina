// The parts of the buying-list sheet a person reads (client/pages/purchasing/invoice/buying-list.tsx): the cash strip over
// the lines names the seller, the day's total and each part with its invoice number as a link, and its button moves the
// payment to the bank; the lock note words the reason from its code in the screen's own language.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import '@testing-library/jest-dom/vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import {
  CashWarning,
  LockedNote,
} from '../../client/pages/purchasing/invoice/buying-list.js';
import type { CashDetail } from '../../client/pages/purchasing/invoice/buying-list-model.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const render = (node: ReactElement) =>
  renderWithApp(node, {
    namespace: packageMetadata.name,
    namespaces: { [packageMetadata.name]: enUS },
    fetch: answerApi(() => new Response(null, { status: 404 })),
    services: authorizationServices,
  });

const detail: CashDetail = {
  seller: 'Le Van Chin',
  date: '2026-12-18',
  dayTotal: 5_510_000,
  thisAmount: 1_740_000,
  others: [{ id: 'inv-1', number: 'HDM-2026-00397', amount: 3_770_000 }],
  costs: 0,
};
const money = (value: number) => value.toLocaleString('en-US');

describe('buying list: cash strip', () => {
  it('names the seller, the day total and the other sheet as a link', async () => {
    await render(
      <CashWarning
        detail={detail}
        money={money}
        bank='bank1'
        onBank={() => undefined}
      />,
    );
    const strip = screen.getByRole('alert');
    expect(strip).toHaveTextContent('Le Van Chin');
    expect(strip).toHaveTextContent('5,510,000');
    expect(strip).toHaveTextContent('1,740,000 this time');
    const link = screen.getByRole('link', { name: 'HDM-2026-00397' });
    expect(link.getAttribute('href')).toContain('inv-1');
  });

  it('the bank button hands the first bank account to the form', async () => {
    const onBank = vi.fn();
    await render(
      <CashWarning
        detail={detail}
        money={money}
        bank='bank1'
        onBank={onBank}
      />,
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Pay through the bank' }),
    );
    expect(onBank).toHaveBeenCalledWith('bank1');
  });

  it('has no button when the person may pay from no bank account', async () => {
    await render(
      <CashWarning
        detail={detail}
        money={money}
        bank={undefined}
        onBank={() => undefined}
      />,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('buying list: lock note', () => {
  it('words a known reason from its code, not the server text', async () => {
    await render(<LockedNote reason='PURCHASING_BL_IDENTITY' />);
    expect(
      screen.getByText(
        'You need the right to see identity numbers to make a buying list.',
      ),
    ).toBeInTheDocument();
  });
});
