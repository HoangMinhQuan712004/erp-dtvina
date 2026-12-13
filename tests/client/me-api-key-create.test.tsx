// The new-key screen (ca-nhan-v4, 04-tao-khoa): starts at "Chỉ xem", greys out expiry beyond the company's limit, and the
// right column changes with each choice. The form is rendered with the answers the server gives, no network.
import {
  TestI18nProvider,
  createTestI18nRuntime,
} from '@nocobase/i18n/testing';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';

vi.mock('@nocobase/app-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nocobase/app-client')>()),
  useApiClient: () => ({ request: vi.fn() }),
}));

const { CreateForm } = await import('../../client/pages/me/api-keys/create.js');

const runtime = await createTestI18nRuntime({
  application: { namespace: 'app', resources: enUS },
});

function I18n({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <TestI18nProvider runtime={runtime}>
      <MemoryRouter>{children}</MemoryRouter>
    </TestI18nProvider>
  );
}

const view = { action: 'view', humanOnly: null };
const grantable = {
  unrestricted: false,
  objectSources: [],
  mayCreate: true,
  allowSameAsMe: false,
  maxScopedKeyDays: 90 as number | null,
  defaultExpiresInDays: 30,
  templates: [],
  grants: [
    {
      resource: { type: 'composite', id: 'doc.invoice' },
      actions: [view, { action: 'create', humanOnly: null }],
    },
    { resource: { type: 'composite', id: 'doc.journal' }, actions: [view] },
    { resource: { type: 'composite', id: 'doc.customer' }, actions: [view] },
  ],
};
const modules = [
  {
    subsystem: 'accounting',
    types: [
      { type: 'invoice', title: 'x', actions: ['view', 'create'] },
      { type: 'journal', title: 'y', actions: ['view'] },
    ],
  },
  {
    subsystem: 'sales',
    types: [{ type: 'customer', title: 'z', actions: ['view'] }],
  },
];

function form(max: number | null = 90): ReactElement {
  return (
    <CreateForm
      grantable={{ ...grantable, maxScopedKeyDays: max } as never}
      modules={modules}
      onCreated={() => undefined}
      onCancel={() => undefined}
    />
  );
}

describe('new key', () => {
  it('starts at View only with the first module ticked, and says what that means', () => {
    render(form(), { wrapper: I18n });
    expect(screen.getByRole('radio', { name: 'View only' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Accounting' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Sales' })).not.toBeChecked();
    expect(
      screen.getByText(/Starts from View only\. When a key is refused/),
    ).toBeVisible();
    const outcome = screen.getByRole('complementary', {
      name: 'What this key would do',
    });
    expect(
      within(outcome).getByText('View 2 document types in Accounting'),
    ).toBeVisible();
    expect(
      within(outcome).getByText('Create or change anything'),
    ).toBeVisible();
  });

  it('starts expiry on the longest the company allows and dims what goes beyond it', () => {
    render(form(90), { wrapper: I18n });
    expect(screen.getByRole('radio', { name: '90 days' })).toBeChecked();
    expect(screen.getByRole('radio', { name: '180 days' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '365 days' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Never' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: '30 days' })).toBeEnabled();
    expect(
      screen.getByText('The company allows at most 90 days.'),
    ).toBeVisible();
  });

  it('allows every expiry when the company sets no limit', () => {
    render(form(null), { wrapper: I18n });
    expect(screen.getByRole('radio', { name: 'Never' })).toBeEnabled();
    expect(screen.getByRole('radio', { name: '365 days' })).toBeEnabled();
  });

  it('changes the result column as soon as the choices change', async () => {
    const user = userEvent.setup();
    render(form(), { wrapper: I18n });
    const outcome = screen.getByRole('complementary', {
      name: 'What this key would do',
    });
    const before = screen.getByTestId('key-ends').textContent;
    await user.click(screen.getByRole('checkbox', { name: 'Sales' }));
    expect(
      within(outcome).getByText('View 3 document types in Accounting, Sales'),
    ).toBeVisible();
    await user.click(screen.getByRole('checkbox', { name: 'Accounting' }));
    await user.click(screen.getByRole('checkbox', { name: 'Sales' }));
    expect(within(outcome).getByText(/Nothing yet/)).toBeVisible();
    await user.click(screen.getByRole('radio', { name: '30 days' }));
    expect(screen.getByTestId('key-ends').textContent).not.toBe(before);
  });

  it('shows a try-out command with a place for the key and never a real one', () => {
    render(form(), { wrapper: I18n });
    const command = screen.getByTestId('key-command').textContent ?? '';
    expect(command).toContain('x-api-key: <API_KEY>');
    expect(command).toContain('/swagger');
  });
});
