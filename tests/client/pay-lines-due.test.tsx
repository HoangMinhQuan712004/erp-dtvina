// Chạy thử qt-mold mục 15: a debt paid in full still said "due today" on the receipt that paid it.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import {
  PayLines,
  type PayLine,
} from '../../client/pages/sales/receipts/lines.js';
import packageMetadata from '../../package.json' with { type: 'json' };
import { authorizationServices } from './authorization-services.js';

const row = (figure: number): PayLine => ({
  id: 'inv-1',
  number: 'HDB-0001',
  date: '2026-12-20',
  dueDate: '2026-12-22',
  daysOverdue: 0,
  daysLeft: 0,
  figure,
});

async function show(figure: number) {
  await renderWithApp(
    <PayLines kind='invoices' rows={[row(figure)]} paid={{}} />,
    {
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: enUS },
      fetch: answerApi(() => new Response(null, { status: 404 })),
      services: authorizationServices,
    },
  );
}

describe('the due day of a debt line', () => {
  it('says "due today" while money is still owed', async () => {
    await show(1000);
    expect((await screen.findAllByText(/due today/iu)).length).toBeGreaterThan(0);
  });

  it('says nothing about the due day once nothing is owed', async () => {
    await show(0);
    expect(await screen.findAllByText('HDB-0001')).not.toHaveLength(0);
    expect(screen.queryByText(/due today/iu)).not.toBeInTheDocument();
  });
});
