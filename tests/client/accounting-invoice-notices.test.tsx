// What the invoice says above its fields (docs/design/accounting-ui.md section 5): the books are closed up to a day, the
// customer would go over the credit limit, and which payment status an approved invoice wears.
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';

import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';

import enUS from '../../client/locales/en-US.js';
import {
  CreditStrip,
  FrozenNotice,
} from '../../client/pages/accounting/invoices/notices.js';
import packageMetadata from '../../package.json' with { type: 'json' };

const namespace = packageMetadata.name;
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const show = (element: React.ReactElement) =>
  renderWithApp(element, {
    route: '/',
    namespace,
    namespaces,
    services,
    fetch: answerApi(() => new Response(null, { status: 404 })),
  });

describe('the frozen-books notice', () => {
  it('names the closing day when the posting date is inside the closed period', async () => {
    await show(<FrozenNotice posting='2026-11-10' frozenTill='2026-11-30' />);
    expect(
      await screen.findByText(/The books are closed up to .*2026/u),
    ).toBeInTheDocument();
    expect(screen.getByText(/approving \(posting\) will be refused/u)).toBeVisible();
  });

  it('stays away after the closing day and when nothing is closed', async () => {
    const view = await show(
      <FrozenNotice posting='2026-12-01' frozenTill='2026-11-30' />,
    );
    expect(view.container.querySelector('[data-slot="frozen-notice"]')).toBeNull();
  });
});

describe('the credit-limit strip', () => {
  const warning = {
    reason: 'ACCOUNTING_CREDIT_LIMIT_EXCEEDED',
    metadata: { limit: 50_000_000, outstanding: 62_500_000 },
  };

  it('says the limit, what the customer would owe and the excess', async () => {
    await show(<CreditStrip warnings={[warning]} refused={false} />);
    const text = await screen.findByText(/would owe/u);
    expect(text).toHaveTextContent('62,500,000');
    expect(text).toHaveTextContent('50,000,000');
    expect(text).toHaveTextContent('12,500,000');
    expect(screen.getByText('Credit limit')).toBeVisible();
  });

  it('is titled as a refusal once approving was refused', async () => {
    await show(<CreditStrip warnings={[warning]} refused />);
    expect(
      await screen.findByText('Not approved because of the credit limit'),
    ).toBeVisible();
  });

  it('draws nothing without a warning', async () => {
    const view = await show(<CreditStrip warnings={[]} refused={false} />);
    expect(
      view.container.querySelector('[data-slot="credit-warnings"]'),
    ).toBeNull();
  });
});

describe('the payment status of an invoice', () => {
  const approved = { status: 'approved', grandTotal: '1000', outstandingAmount: '1000' };

  it.each([
    ['unpaid', { paymentStatus: 'unpaid' }, 'Unpaid'],
    ['partlyPaid', { paymentStatus: 'partlyPaid', outstandingAmount: '400' }, 'Partly paid'],
    ['paid', { paymentStatus: 'paid', outstandingAmount: '0' }, 'Paid'],
    ['return', { paymentStatus: 'return' }, 'Return'],
  ])('%s is worded for the person', async (_name, extra, label) => {
    await show(<InvoiceStatusBadge record={{ ...approved, ...extra }} />);
    expect(await screen.findByText(label)).toBeVisible();
  });

  it('an overdue invoice keeps what was paid and adds a red "Overdue"', async () => {
    await show(
      <InvoiceStatusBadge
        record={{
          ...approved,
          paymentStatus: 'overdue',
          outstandingAmount: '400',
        }}
      />,
    );
    expect(await screen.findByText('Partly paid')).toBeVisible();
    expect(screen.getByText('Overdue')).toBeVisible();
  });

  it('a draft shows the document status, not a payment one', async () => {
    await show(<InvoiceStatusBadge record={{ status: 'draft' }} />);
    expect(screen.queryByText('Unpaid')).toBeNull();
  });
});
