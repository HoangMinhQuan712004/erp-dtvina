import { renderWithApp } from '@nocobase/app-testing/client';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CompanyPreview } from '../../client/pages/settings/accounting/company-preview.js';
import { RoleCan } from '../../client/pages/settings/permissions/matrix/role-can.js';
import type {
  Draft,
  MatrixModule,
  MatrixSection,
} from '../../client/pages/settings/permissions/matrix/modules.js';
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
    ({ value: (name: string) => values[name] ?? '' }) as never;

  it('draws what was typed and shows a dashed box for every field still empty', async () => {
    await renderWithApp(
      <CompanyPreview
        form={form({ companyName: 'Minh An', taxId: '0312345673' })}
      />,
      { namespace, namespaces },
    );
    const preview = await screen.findByLabelText('Print header');
    expect(within(preview).getByText('Minh An')).toBeInTheDocument();
    expect(within(preview).getByText('0312345673')).toBeInTheDocument();
    // Address, phone, email and website are not typed: each stands as its own named box.
    for (const label of ['Address', 'Phone', 'Email', 'Website'])
      expect(within(preview).getByText(label)).toBeInTheDocument();
  });

  it('shows a typed address in place of its box', async () => {
    await renderWithApp(
      <CompanyPreview
        form={form({ companyName: 'Minh An', address: '12 Nguyễn Huệ' })}
      />,
      { namespace, namespaces },
    );
    const preview = await screen.findByLabelText('Print header');
    expect(within(preview).getByText('12 Nguyễn Huệ')).toBeInTheDocument();
    expect(within(preview).queryByText('Address')).toBeNull();
  });
});

describe('role sentences', () => {
  const action = (name: string, column: string) => ({ name, column });
  const module = (key: string, title: string): MatrixModule =>
    ({
      key,
      kind: 'admin',
      title,
      section: 'admin',
      actions: [action('read', 'view'), action('update', 'edit')],
      scopes: [],
      groups: [],
      haystack: title,
    }) as unknown as MatrixModule;
  const sections: MatrixSection[] = [
    {
      key: 'admin',
      title: 'Administration',
      admin: true,
      modules: [
        module('a', 'Audit'),
        module('b', 'Numbering'),
        module('c', 'Excel'),
      ],
    },
  ];

  it('names the modules at each level and leaves a module with nothing out', async () => {
    const draft = {
      a: { actions: ['read', 'update'], scope: 'erp.all' },
      b: { actions: ['read'], scope: 'erp.all' },
      c: { actions: [], scope: 'erp.all' },
    } as unknown as Draft;
    await renderWithApp(<RoleCan sections={sections} draft={draft} />, {
      namespace,
      namespaces,
    });
    const box = await screen.findByLabelText('People with this role can');
    expect(within(box).getByText('Full access').nextSibling).toHaveTextContent(
      'Audit',
    );
    expect(within(box).getByText('View only').nextSibling).toHaveTextContent(
      'Numbering',
    );
    expect(within(box).queryByText('Excel')).toBeNull();
  });

  it('says so for a role that holds nothing', async () => {
    await renderWithApp(<RoleCan sections={sections} draft={{}} />, {
      namespace,
      namespaces,
    });
    expect(await screen.findByText(/no permissions yet/u)).toBeInTheDocument();
  });

  it('opens a module from its name', async () => {
    const opened: string[] = [];
    const draft = {
      a: { actions: ['read', 'update'], scope: 'erp.all' },
    } as unknown as Draft;
    await renderWithApp(
      <RoleCan
        sections={sections}
        draft={draft}
        onOpen={(k) => opened.push(k)}
      />,
      { namespace, namespaces },
    );
    (await screen.findByRole('button', { name: 'Audit' })).click();
    expect(opened).toEqual(['a']);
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
