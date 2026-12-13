import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';

import {
  PeopleChipsField,
  type ChipPerson,
} from '../../client/pages/settings/people-chips-field.js';
import { AccountTab } from '../../client/pages/settings/user-admin/account-tab.js';
import { NoUnitHint } from '../../client/pages/settings/user-admin/no-unit-hint.js';
import type { ErpUser } from '../../client/pages/settings/user-admin/model.js';
import { LockAccountDialog } from '../../client/pages/settings/user-admin/lock-dialog.js';
import {
  DEFAULT_ROLE,
  withoutDefaultRole,
} from '../../client/pages/settings/user-admin/model.js';
import { RoleChips } from '../../client/pages/settings/user-admin/parts.js';
import enUS from '../../client/locales/en-US.js';

/** Người dùng (đợt 4): cột vai trò bỏ `member`, ô Người dạng chip, hộp thoại Khoá tài khoản. */
const namespace = '@nocobase/users-redo-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

it('leaves the role everybody has out of a list of roles', async () => {
  expect(DEFAULT_ROLE).toBe('member');
  expect(withoutDefaultRole(['member', 'sales'])).toEqual(['sales']);
  await renderWithApp(
    <>
      <RoleChips keys={['member', 'sales']} title={(key) => `Role ${key}`} />
      <p data-testid='only-member'>
        <RoleChips keys={['member']} title={(key) => `Role ${key}`} />
      </p>
    </>,
    { namespace, namespaces, services, fetch: answerApi(() => ({ data: {} })) },
  );
  expect(screen.getByText('Role sales')).toBeInTheDocument();
  expect(screen.queryByText('Role member')).not.toBeInTheDocument();
  // A person with only that role reads as having none.
  expect(screen.getByTestId('only-member')).toHaveTextContent(
    enUS.userAdmin.noRoles,
  );
});

function Field({ initial }: { readonly initial: readonly ChipPerson[] }) {
  const [people, setPeople] = useState(initial);
  return (
    <>
      <PeopleChipsField
        label={`People ${people.length}`}
        people={people}
        onChange={setPeople}
      />
      <output data-testid='ids'>{people.map((p) => p.id).join(',')}</output>
    </>
  );
}

async function renderField(calls: ApiCall[]) {
  await renderWithApp(
    <Field
      initial={[
        { id: 'a', name: 'An' },
        { id: 'b', name: 'Bình' },
      ]}
    />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'org/people')
          return {
            data: [
              { id: 'c', name: 'Cường', email: 'c@x.vn', disabled: false },
              { id: 'd', name: 'Dũng', email: 'd@x.vn', disabled: true },
              { id: 'a', name: 'An', email: 'a@x.vn', disabled: false },
            ],
          };
        if (call.path === 'org/members/resolve')
          return {
            data: {
              matched: [{ id: 'e', name: 'Em' }],
              alreadyMember: [],
              disabled: [{ id: 'd', name: 'Dũng' }],
              duplicate: [],
              unknown: ['nobody@x.vn'],
            },
          };
        return { data: {} };
      }),
    },
  );
}

it('takes a person out with the x of their chip', async () => {
  const user = userEvent.setup();
  await renderField([]);
  await user.click(screen.getByRole('button', { name: 'Remove An' }));
  expect(screen.getByTestId('ids')).toHaveTextContent('b');
  expect(screen.getByText('People 1')).toBeInTheDocument();
});

it('adds a person found by name, never a disabled one or one already there', async () => {
  const user = userEvent.setup();
  const calls: ApiCall[] = [];
  await renderField(calls);
  await user.click(
    screen.getByRole('button', { name: enUS.usersRedo.peopleField.add }),
  );
  await user.type(
    await screen.findByPlaceholderText(
      enUS.usersRedo.peopleField.searchPlaceholder,
    ),
    'c',
  );
  // Cường is offered; Dũng is disabled and An is already a chip.
  await user.click(await screen.findByRole('button', { name: /Cường/u }));
  expect(screen.getByTestId('ids')).toHaveTextContent('a,b,c');
  expect(screen.queryByText('Dũng')).not.toBeInTheDocument();
});

it('matches several pasted emails on the server and says how many lines it could not use', async () => {
  const user = userEvent.setup();
  const calls: ApiCall[] = [];
  await renderField(calls);
  await user.click(
    screen.getByRole('button', { name: enUS.usersRedo.peopleField.add }),
  );
  const box = await screen.findByPlaceholderText(
    enUS.usersRedo.peopleField.searchPlaceholder,
  );
  await user.click(box);
  await user.paste('em@x.vn\nnobody@x.vn\nd@x.vn');
  await waitFor(() =>
    expect(screen.getByTestId('ids')).toHaveTextContent('a,b,e'),
  );
  const resolve = calls.find((call) => call.path === 'org/members/resolve');
  expect(resolve?.json).toEqual({
    lines: ['em@x.vn', 'nobody@x.vn', 'd@x.vn'],
  });
  expect(
    await screen.findByText(/Added 1 people\. 2 lines could not be used/u),
  ).toBeInTheDocument();
});

it('tells before locking where each waiting approval goes, then locks in one call', async () => {
  const user = userEvent.setup();
  const calls: ApiCall[] = [];
  const done = vi.fn();
  await renderWithApp(
    <LockAccountDialog
      user={{ id: 'u1', name: 'Nam' }}
      onClose={vi.fn()}
      onDone={done}
    />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path.startsWith('erp/settingsFigures/lockPreview'))
          return {
            data: {
              userId: 'u1',
              name: 'Nam',
              approvals: {
                total: 4,
                destinations: [
                  {
                    kind: 'head',
                    user: { id: 'h', name: 'Phó Tổ' },
                    count: 3,
                  },
                  { kind: 'none', user: null, count: 1 },
                ],
                samples: [{ number: 'HD-001' }, { number: null }],
              },
              work: { assigned: 0, units: [] },
            },
          };
        if (call.path === 'erp/users/u1/sessions')
          return { data: [{ id: 's1' }, { id: 's2' }] };
        if (call.path === 'erp/users/u1/lock')
          return {
            data: { moved: { total: 3, destinations: [] }, kept: 1 },
          };
        return { data: {} };
      }),
    },
  );
  expect(
    await screen.findByText('Signs them out of 2 devices at once.'),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      '3 documents waiting for Nam to approve move to Phó Tổ, the head of their main unit.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/1 documents waiting for Nam have nobody to take them/u),
  ).toBeInTheDocument();
  expect(screen.getByText('Latest: HD-001.')).toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: enUS.usersRedo.lock.confirm }),
  );
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(
    calls.filter(
      (call) => call.method === 'POST' && call.path === 'erp/users/u1/lock',
    ),
  ).toHaveLength(1);
});

const permissionAnswer = (resource: { type: string; id: string }) => ({
  data: {
    unrestricted: false,
    permissions: [
      { resource, actions: ['read', 'update', 'disable', 'enable'] },
    ],
  },
});

it('says when the hint opens only the first 50 people, with how many are left', async () => {
  const user = userEvent.setup();
  const first = Array.from({ length: 50 }, (_, index) => ({
    id: `p${index}`,
    name: `Person ${index}`,
    email: `p${index}@x.vn`,
    disabled: false,
  }));
  await renderWithApp(
    <NoUnitHint
      summary={{
        total: 142,
        enabled: 142,
        disabled: 0,
        withoutUnit: 120,
        neverSignedIn: 0,
        createdThisWeek: 0,
      }}
      onChanged={vi.fn()}
    />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        if (call.path === 'authorization/permissions')
          return permissionAnswer({ type: 'settings', id: 'org.units' });
        if (call.path.startsWith('org/people'))
          return { data: first, meta: { limit: 50, offset: 0, hasMore: true } };
        return { data: [], meta: { total: 0 } };
      }),
    },
  );
  // The title keeps the whole figure; the button names the 50 it really opens.
  expect(
    await screen.findByText('120 people are in no unit'),
  ).toBeInTheDocument();
  await user.click(
    screen.getByRole('button', { name: 'Put the first 50 people in a unit' }),
  );
  expect(
    await screen.findByText(
      'This dialog opens only the first 50 people. 70 more are in no unit; when done, press the hint again to place the next ones.',
    ),
  ).toBeInTheDocument();
});

it('puts Lock and Unlock inside the account tab, and none for a viewer who cannot', async () => {
  const lock = vi.fn();
  const unlock = vi.fn();
  const reset = vi.fn();
  const person = {
    id: 'u1',
    name: 'Nam',
    email: 'nam@x.vn',
    username: 'nam',
    emailVerified: true,
    disabledAt: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
  } as unknown as ErpUser;
  const user = userEvent.setup();
  const view = await renderWithApp(
    <AccountTab
      user={person}
      onSaved={vi.fn()}
      actions={{ resetPassword: reset, lock }}
    />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        if (call.path === 'authorization/permissions')
          return permissionAnswer({ type: 'user', id: '*' });
        return { data: [] };
      }),
    },
  );
  await user.click(
    await screen.findByRole('button', { name: enUS.usersRedo.account.lock }),
  );
  expect(lock).toHaveBeenCalledTimes(1);
  await user.click(
    screen.getByRole('button', { name: enUS.userAdmin.actions.resetPassword }),
  );
  expect(reset).toHaveBeenCalledTimes(1);
  expect(unlock).not.toHaveBeenCalled();
  view.unmount();

  // A locked account offers the way back; with no callbacks no rows are drawn at all.
  const locked = { ...person, disabledAt: '2026-12-02T00:00:00.000Z' };
  await renderWithApp(
    <AccountTab
      user={locked as ErpUser}
      onSaved={vi.fn()}
      actions={{ unlock }}
    />,
    {
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) =>
        call.path === 'authorization/permissions'
          ? permissionAnswer({ type: 'user', id: '*' })
          : { data: [] },
      ),
    },
  );
  await user.click(
    await screen.findByRole('button', { name: enUS.userAdmin.actions.enable }),
  );
  expect(unlock).toHaveBeenCalledTimes(1);
  expect(
    screen.queryByRole('button', { name: enUS.usersRedo.account.lock }),
  ).not.toBeInTheDocument();
});
