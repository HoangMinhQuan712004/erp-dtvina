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
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import { AddPeopleDialog } from '../../client/pages/settings/organization/add-people-dialog.js';
import type { OrgUnitRow } from '../../client/pages/settings/organization/model.js';

/**
 * "Thêm người" of Tổ chức › Thành viên (organization-ui.md, mục 5 "Hộp Thêm người"): a pasted list matched by the
 * server, a seat with "Cũng là thành viên" ticked by default, and one Hoàn tác that takes back exactly what was done.
 */
const namespace = '@nocobase/org-add-people-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const SALES: OrgUnitRow = {
  id: 'sales',
  title: 'Sales',
  parentId: null,
  head: { id: 'an', name: 'An' },
  deputies: [{ id: 'bao', name: 'Bảo' }],
  sortOrder: 0,
  active: true,
  effective: true,
  memberCount: 3,
};

const person = (id: string, name: string, line = id) => ({
  line,
  id,
  name,
  username: id,
  email: null,
});

/** The box as Thành viên holds it: closing takes it away, so the toast with Undo is reachable. */
function Host({ onDone }: { readonly onDone: () => void }) {
  const [shown, setShown] = useState(true);
  return shown ? (
    <AddPeopleDialog
      unit={SALES}
      onClose={() => setShown(false)}
      onDone={onDone}
    />
  ) : null;
}

async function open(answer: (call: ApiCall) => unknown) {
  const calls: ApiCall[] = [];
  const onDone = vi.fn();
  await renderWithApp(<Host onDone={onDone} />, {
    namespace,
    namespaces,
    services,
    fetch: answerApi((call) => {
      calls.push(call);
      if (call.path === 'authorization/permissions')
        return { data: { unrestricted: true, permissions: [] } };
      return answer(call) ?? new Response(null, { status: 204 });
    }),
  });
  return { calls, onDone };
}

it('adds the people a pasted list names, says which lines it could not use, and Undo takes them out again', async () => {
  const user = userEvent.setup();
  const { calls, onDone } = await open((call) => {
    if (call.path === 'org/members/resolve')
      return {
        data: {
          matched: [
            person('cuong', 'Cường'),
            person('dung', 'Dũng', 'dung@x.vn'),
          ],
          alreadyMember: [person('bao', 'Bảo')],
          disabled: [person('em', 'Em')],
          duplicate: [person('cuong', 'Cường', 'CUONG')],
          unknown: ['nobody'],
        },
      };
    if (call.path === 'org/units/sales/members')
      return { data: { replacedPrimary: [] } };
    return undefined;
  });
  const dialog = await screen.findByRole('dialog', {
    name: /Add people\s*Sales$/u,
  });
  await user.click(
    within(dialog).getByRole('button', { name: 'Paste a list' }),
  );
  await user.type(
    within(dialog).getByLabelText('Usernames or email addresses, one per line'),
    'cuong{Enter}dung@x.vn{Enter}bao{Enter}em{Enter}CUONG{Enter}nobody',
  );
  expect(await within(dialog).findByText('Found 2 people')).toBeInTheDocument();
  expect(
    calls.find((call) => call.path === 'org/members/resolve')?.json,
  ).toMatchObject({ unitId: 'sales' });
  expect(within(dialog).getByText('1 already here: Bảo')).toBeInTheDocument();
  expect(
    within(dialog).getByText('Disabled accounts cannot be added: Em'),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText('Same person twice: CUONG'),
  ).toBeInTheDocument();
  expect(within(dialog).getByText('Not found: nobody')).toBeInTheDocument();

  await user.click(
    within(dialog).getByRole('button', { name: 'Add 2 people' }),
  );
  await waitFor(() =>
    expect(
      calls.find(
        (call) =>
          call.path === 'org/units/sales/members' && call.method === 'POST',
      )?.json,
    ).toEqual({ userIds: ['cuong', 'dung'], primary: false }),
  );
  expect(onDone).toHaveBeenCalled();
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(
      calls.find((call) => call.path === 'org/units/sales/members/remove')
        ?.json,
    ).toEqual({ userIds: ['cuong', 'dung'] }),
  );
});

it('makes someone head without making them a member, warns whose place they take, and Undo puts the old head back', async () => {
  const user = userEvent.setup();
  const { calls } = await open((call) => {
    if (call.path === 'org/people')
      return {
        data: [
          {
            id: 'cuong',
            name: 'Cường',
            username: 'cuong',
            email: null,
            disabled: false,
            primaryUnit: { id: 'ops', title: 'Operations' },
            units: [],
            positions: [],
          },
        ],
        meta: { limit: 12, offset: 0, hasMore: false },
      };
    if (call.path === 'org/units/sales' && call.method === 'PATCH')
      return { data: {} };
    return undefined;
  });
  const dialog = await screen.findByRole('dialog', {
    name: /Add people\s*Sales$/u,
  });
  await user.type(within(dialog).getByLabelText('People to add'), 'cuong');
  await user.click(
    await within(dialog).findByRole('button', { name: /Cường/ }),
  );
  await user.click(within(dialog).getByRole('button', { name: 'Head' }));
  // Decision 3: a seat starts with "Also a member" ticked; the head here need not be one.
  const also = within(dialog).getByRole('checkbox', { name: 'Also a member' });
  expect(also).toBeChecked();
  await user.click(also);
  expect(
    within(dialog).getByText('An will no longer be head.'),
  ).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: 'Make head' }));
  await waitFor(() =>
    expect(calls.find((call) => call.method === 'PATCH')?.json).toEqual({
      headId: 'cuong',
      deputyIds: ['bao'],
    }),
  );
  // Not a member: nothing joined the unit.
  expect(
    calls.some(
      (call) =>
        call.path === 'org/units/sales/members' && call.method === 'POST',
    ),
  ).toBe(false);
  await user.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(calls.filter((call) => call.method === 'PATCH')[1]?.json).toEqual({
      headId: 'an',
      deputyIds: ['bao'],
    }),
  );
});

it('names only the new dispatchers, says who already dispatches, and Undo takes back only those it named', async () => {
  const user = userEvent.setup();
  // Dũng is a named dispatcher already, Bảo dispatches as deputy; "gone" left the unit but is still dealt work.
  let named = ['dung'];
  const { calls } = await open((call) => {
    if (call.path === 'org/members/resolve')
      return {
        data: {
          matched: [person('cuong', 'Cường')],
          alreadyMember: [person('bao', 'Bảo'), person('dung', 'Dũng')],
          disabled: [],
          duplicate: [],
          unknown: [],
        },
      };
    if (call.path === 'work/units/sales/intake' && call.method === 'PUT') {
      named = (call.json as { dispatcherIds: string[] }).dispatcherIds;
      return { data: {} };
    }
    if (call.path === 'work/units/sales/intake')
      return {
        data: {
          unitId: 'sales',
          mode: 'auto',
          assignee: null,
          autoMode: 'roundRobin',
          dispatchers: [
            { id: 'an', name: 'An', default: true },
            { id: 'bao', name: 'Bảo', default: true },
            ...named.map((id) => ({ id, name: id, default: false })),
          ],
          autoAssignees: [
            { id: 'dung', name: 'Dũng' },
            { id: 'gone', name: 'Gone' },
          ],
          members: ['an', 'bao', 'dung', 'cuong'].map((id) => ({
            id,
            name: id,
            open: 0,
          })),
        },
      };
    if (call.path === 'org/units/sales/members')
      return { data: { replacedPrimary: [] } };
    return undefined;
  });
  const dialog = await screen.findByRole('dialog', {
    name: /Add people\s*Sales$/u,
  });
  await user.click(
    within(dialog).getByRole('button', { name: 'Paste a list' }),
  );
  await user.type(
    within(dialog).getByLabelText('Usernames or email addresses, one per line'),
    'cuong{Enter}bao{Enter}dung',
  );
  await within(dialog).findByText('Found 1 person');
  await user.click(within(dialog).getByRole('button', { name: 'Dispatcher' }));
  expect(
    await within(dialog).findByText('Already Dispatcher: Bảo, Dũng'),
  ).toBeInTheDocument();
  await user.click(
    within(dialog).getByRole('button', {
      name: 'Save the position for 3 people',
    }),
  );
  const puts = () =>
    calls.filter(
      (call) =>
        call.path === 'work/units/sales/intake' && call.method === 'PUT',
    );
  await waitFor(() => expect(puts()).toHaveLength(1));
  // Gone is no longer a member: sending them back would make the server refuse the whole write.
  expect(puts()[0]?.json).toMatchObject({
    dispatcherIds: ['dung', 'cuong'],
    autoAssigneeIds: ['dung'],
  });
  expect(
    await screen.findByText('Made 1 person Dispatcher of Sales'),
  ).toBeInTheDocument();
  expect(screen.getByText('Already Dispatcher: Bảo, Dũng')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(puts()).toHaveLength(2));
  expect(puts()[1]?.json).toMatchObject({ dispatcherIds: ['dung'] });
  await waitFor(() =>
    expect(
      calls.find((call) => call.path === 'org/units/sales/members/remove')
        ?.json,
    ).toEqual({ userIds: ['cuong'] }),
  );
});

it('takes the people back out when their seat is refused, and says nothing changed', async () => {
  const user = userEvent.setup();
  const { calls } = await open((call) => {
    if (call.path === 'org/people')
      return {
        data: [
          {
            id: 'cuong',
            name: 'Cường',
            username: 'cuong',
            email: null,
            disabled: false,
            primaryUnit: { id: 'ops', title: 'Operations' },
            units: [],
            positions: [],
          },
        ],
        meta: { limit: 12, offset: 0, hasMore: false },
      };
    if (call.path === 'org/units/sales/members' && call.method === 'POST')
      return { data: { replacedPrimary: [] } };
    if (call.path === 'org/units/sales' && call.method === 'PATCH')
      return Response.json(
        {
          error: {
            status: 'INVALID_ARGUMENT',
            reason: 'ORG_STALE',
            message: 'Changed meanwhile',
          },
        },
        { status: 400 },
      );
    return undefined;
  });
  const dialog = await screen.findByRole('dialog', {
    name: /Add people\s*Sales$/u,
  });
  await user.type(within(dialog).getByLabelText('People to add'), 'cuong');
  await user.click(
    await within(dialog).findByRole('button', { name: /Cường/ }),
  );
  await user.click(within(dialog).getByRole('button', { name: 'Head' }));
  await user.click(within(dialog).getByRole('button', { name: 'Make head' }));
  expect(
    await within(dialog).findByText(
      'The position could not be saved, so the people were not added either. Nothing changed.',
    ),
  ).toBeInTheDocument();
  expect(
    calls.find((call) => call.path === 'org/units/sales/members/remove')?.json,
  ).toEqual({ userIds: ['cuong'] });
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
});
