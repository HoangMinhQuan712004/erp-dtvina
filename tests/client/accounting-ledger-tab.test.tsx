// The "Bút toán" tab of an accounting document is the shared DataTable: sort by a heading (on the screen only), the
// gear, and a foot line with the debit and credit totals; a cancelled document's reversal lines are dimmed.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { LedgerTab } from '#components/accounting-document/ledger-tab';

import enUS from '../../client/locales/en-US.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const line = (
  account: string,
  debit: number,
  credit: number,
  reversal = false,
) => ({
  account,
  accountNumber: account,
  accountName: `Account ${account}`,
  partyName: null,
  costCenterName: null,
  debit,
  credit,
  remarks: null,
  reversal,
});

async function renderTab(status: string, lines: ReturnType<typeof line>[]) {
  const totalDebit = lines.reduce((sum, item) => sum + item.debit, 0);
  const totalCredit = lines.reduce((sum, item) => sum + item.credit, 0);
  await renderWithApp(
    <LedgerTab type='salesInvoice' recordId='r1' status={status} version={0} />,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() =>
        Response.json({
          data: {
            postingStatus: 'posted',
            lines,
            issues: [],
            totalDebit,
            totalCredit,
            postingDate: null,
          },
        }),
      ),
      services: authorizationServices,
    },
  );
}

describe('the ledger tab', () => {
  it('is a DataTable with a total line, no frame, and sorts by a heading without touching the entries', async () => {
    const user = userEvent.setup();
    await renderTab('posted', [
      line('131', 1000, 0),
      line('511', 0, 800),
      line('3331', 0, 200),
    ]);
    const box = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(
        '[data-slot="ledger-lines"]',
      );
      expect(found).not.toBeNull();
      return found!;
    });
    expect(box.querySelector('[data-slot="data-table"]')).not.toBeNull();
    expect(box.querySelector('table[data-column-lines]')).toBeNull();
    const total = box.querySelector<HTMLElement>('[data-line="total"]')!;
    expect(total).not.toBeNull();
    expect(total.textContent).toContain('1,000');
    // The entries are level: the foot line says so.
    expect(total.textContent).toContain(enUS.accountingDocument.ledger.level);
    const order = () =>
      [...box.querySelectorAll('tbody [data-slot="table-row"]')]
        .filter((row) => !row.hasAttribute('data-line'))
        .map((row) => row.textContent?.match(/\d{3,4}/u)?.[0]);
    expect(order()).toEqual(['131', '511', '3331']);
    await user.click(
      within(box).getByRole('button', {
        name: new RegExp(enUS.accountingDocument.ledger.credit, 'u'),
      }),
    );
    expect(order()).toEqual(['131', '3331', '511']);
  });

  it('dims the lines a cancelled document wrote back', async () => {
    await renderTab('cancelled', [
      line('131', 1000, 0),
      line('131', 0, 1000, true),
    ]);
    await waitFor(() =>
      expect(document.querySelectorAll('[data-reversal]').length).toBe(1),
    );
    screen.getByText(enUS.accountingDocument.ledger.total);
  });
});
