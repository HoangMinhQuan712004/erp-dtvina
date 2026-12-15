import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CompanyPreview } from '../../client/pages/settings/accounting/company-preview.js';
import { UserCell } from '../../client/pages/settings/user-admin/parts.js';
import { readableObjectLabel } from '../../client/pages/settings/audit/labels.js';
import enUS from '../../client/locales/en-US.js';

/**
 * The six system settings screens, redone from the user's tasks (docs/design/soat-phien-truoc-lam.md): the company's
 * print-header preview, the role's "what can they do" sentences and the user row with its email in one place.
 */
const namespace = '@nocobase/soat-six-screens-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

describe('company print header preview', () => {
  const form = (values: Record<string, string>) =>
    // The preview also marks the fields being edited; nothing is edited in these tests.
    ({
      value: (name: string) => values[name] ?? '',
      changed: () => false,
    }) as never;

  it('draws a sheet of paper with what was typed and, with the tax code or the address missing, says the header prints the name only', async () => {
    await renderWithApp(
      <CompanyPreview
        form={form({ companyName: 'Minh An', taxId: '0312345673' })}
      />,
      { namespace, namespaces },
    );
    const preview = await screen.findByLabelText('Print header');
    expect(within(preview).getByText('Minh An')).toBeInTheDocument();
    expect(within(preview).getByText('0312345673')).toBeInTheDocument();
    // The sample invoice under the header and the dashed place of its item table.
    expect(within(preview).getByText('SALES INVOICE')).toBeInTheDocument();
    expect(
      within(preview).getByText("the document's item table"),
    ).toBeInTheDocument();
    expect(
      within(preview).getByText(
        'No tax ID or address yet, so the header prints the name only.',
      ),
    ).toBeInTheDocument();
    // Address, phone, email and website are not typed: no line, no box that looks like something to type in.
    for (const label of ['Address:', 'Phone:', 'Email:', 'Website:'])
      expect(within(preview).queryByText(label, { exact: false })).toBeNull();
  });

  it('shows a typed address on its line and no sentence when the tax code and the address are both there', async () => {
    await renderWithApp(
      <CompanyPreview
        form={form({
          companyName: 'Minh An',
          taxId: '0312345673',
          address: '12 Nguyễn Huệ',
        })}
      />,
      { namespace, namespaces },
    );
    const preview = await screen.findByLabelText('Print header');
    expect(within(preview).getByText('12 Nguyễn Huệ')).toBeInTheDocument();
    expect(within(preview).getByText(/^Address:/u)).toBeInTheDocument();
    expect(within(preview).queryByText(/the header prints the name only/u)).toBeNull();
  });
});

describe('user row', () => {
  it('keeps the email under the name in the stacked form, whatever its length', async () => {
    await renderWithApp(
      <UserCell
        id='u1'
        name='Phan Thanh Tùng'
        email='phan.thanh.tung@anphat.example'
        stacked
      />,
      { namespace, namespaces },
    );
    const email = await screen.findByText(/phan\.thanh\.tung@/u);
    const name = screen.getByText('Phan Thanh Tùng');
    // The name and the email are two lines of one column, not two items that wrap beside each other.
    expect(name.closest('span.flex-col')).toBe(email.closest('span.flex-col'));
  });
});

describe('audit object labels', () => {
  const names: Record<string, string> = {
    processPaymentReconciliation: 'Đối trừ tự động',
    salesInvoice: 'Hoá đơn bán',
    paymentEntry: 'Phiếu thanh toán',
  };
  const nameOf = (code: string) => names[code] ?? null;
  const now = new Date(2026, 11, 12);

  it('turns a document type key into its name, alone or before a title', () => {
    expect(
      readableObjectLabel('processPaymentReconciliation', nameOf, now),
    ).toBe('Đối trừ tự động');
    expect(
      readableObjectLabel('salesInvoice: Luồng mặc định', nameOf, now),
    ).toBe('Hoá đơn bán: Luồng mặc định');
    expect(
      readableObjectLabel('salesInvoice-20261211-2135.xlsx', nameOf, now),
    ).toBe('Hoá đơn bán-20261211-2135.xlsx');
  });

  it('shows a numbering pattern with a sample number and the year', () => {
    expect(
      readableObjectLabel(
        'processPaymentReconciliation: DTTD-{#####}',
        nameOf,
        now,
      ),
    ).toBe('Đối trừ tự động: DTTD-00001');
    expect(
      readableObjectLabel('paymentEntry: ZZT-{YYYY}-{#####}', nameOf, now),
    ).toBe('Phiếu thanh toán: ZZT-2026-00001');
  });

  it('turns a notification type id with its channel into the channel name', () => {
    const channel = (code: string) =>
      code === 'channel:inbox' ? 'Hộp thư' : null;
    expect(
      readableObjectLabel('erp2.approval.assigned › inbox', channel, now),
    ).toBe('Hộp thư');
  });

  it('leaves a name that is not a known code alone', () => {
    expect(readableObjectLabel('thu.baocao', nameOf, now)).toBe('thu.baocao');
    expect(readableObjectLabel('Mẫu thử vòng 2', nameOf, now)).toBe(
      'Mẫu thử vòng 2',
    );
  });
});
