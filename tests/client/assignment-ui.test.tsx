// The work assignment screens (docs/design/assignment.md, "Giao diện"): an item's action bar in the Inbox ("Lập B",
// "Trả lại" with its required reason, "Nhận" told someone was first) and a unit's "Nhận việc" tab (Giao thẳng needs its
// person, Chia tự động keeps the order set with the buttons).
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import {
  answerApi,
  renderWithApp,
  type ApiCall,
} from '@nocobase/app-testing/client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import type {
  UnitIntake,
  WorkDetail,
} from '../../client/components/assignment/model.js';
import { WorkPanel } from '../../client/components/assignment/work-panel.js';
import enUS from '../../client/locales/en-US.js';
import type { OrgUnitRow } from '../../client/pages/settings/organization/model.js';
import { UnitIntakeTab } from '../../client/pages/settings/organization/unit-intake.js';

const namespace = '@nocobase/assignment-ui-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const none = {
  create: false,
  giveBack: false,
  dispatch: false,
  selfAssign: false,
  split: false,
  claim: false,
  takeBack: false,
};

const detail = (overrides: Partial<WorkDetail> = {}): WorkDetail => ({
  id: 'w1',
  stepId: 'A.b',
  status: 'assigned',
  queueKind: null,
  source: {
    type: 'A',
    typeTitle: 'assignment.fields.source',
    tone: 'blue',
    id: 'a1',
    number: 'A-001',
  },
  // Titles are translation keys, as the server sends them; the test reuses keys the locale has.
  target: { type: 'B', typeTitle: 'assignment.inbox.kind', tone: 'violet' },
  lineIds: null,
  splitLines: false,
  unit: { id: 'T1', title: 'Team 1' },
  assignee: { id: 'u1', name: 'Hung' },
  arrivedAt: '2026-11-21T03:00:00.000Z',
  assignedAt: '2026-11-21T04:00:00.000Z',
  dueAt: null,
  overdue: false,
  downstream: null,
  doneAt: null,
  cancelledAt: null,
  note: null,
  updatedAt: '2026-11-21T04:00:00.000Z',
  sourceStatus: 'approved',
  lines: [],
  actions: { ...none, create: true, giveBack: true },
  ...overrides,
});

function render(element: React.ReactElement, api: (call: ApiCall) => unknown) {
  return renderWithApp(
    <Routes>
      <Route path='/' element={element} />
      <Route path='*' element={<p>Navigated</p>} />
    </Routes>,
    {
      route: '/',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: true, permissions: [] } };
        return api(call);
      }),
    },
  );
}

describe('work item panel', () => {
  it('offers Create B and Give back to the assignee; giving back needs a reason', async () => {
    const calls: ApiCall[] = [];
    await render(<WorkPanel itemId='w1' />, (call) => {
      calls.push(call);
      if (call.method === 'GET' && call.path === 'work/items/w1')
        return { data: detail() };
      return { data: { ok: true } };
    });
    expect(
      await screen.findByRole('heading', {
        name: 'Create Work from A-001',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create Work' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Give back' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Give back' }),
    );
    expect(
      within(dialog).getByText(enUS.assignment.errors.REASON_REQUIRED),
    ).toBeTruthy();
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
    await userEvent.type(
      within(dialog).getByRole('textbox', { name: 'Reason' }),
      'Missing the quote',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Give back' }),
    );
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'POST',
          path: 'work/items/w1/return',
          json: { reason: 'Missing the quote' },
        }),
      ),
    );
  });

  it('a paused source shows its label and no Create', async () => {
    await render(<WorkPanel itemId='w1' />, () => ({
      data: detail({
        sourceStatus: 'paused',
        actions: { ...none, giveBack: true },
      }),
    }));
    expect(
      await screen.findByText(enUS.assignment.inbox.sourcePaused),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create Work' })).toBeNull();
  });

  it('Claim in a shared queue reads the item again when someone was first', async () => {
    let reads = 0;
    let claims = 0;
    await render(<WorkPanel itemId='w1' />, (call) => {
      if (call.method === 'GET') {
        reads += 1;
        return {
          data: detail({
            status: 'queued',
            queueKind: 'pool',
            assignee: null,
            actions: { ...none, claim: true },
          }),
        };
      }
      claims += 1;
      return new Response(
        JSON.stringify({
          error: {
            code: 409,
            status: 'ABORTED',
            reason: 'ITEM_TAKEN',
            message: 'Someone has already taken this work.',
          },
        }),
        { status: 409, headers: { 'content-type': 'application/json' } },
      );
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Claim' }));
    await waitFor(() => expect(claims).toBe(1));
    await waitFor(() => expect(reads).toBeGreaterThan(1));
  });
});

describe('operation keys of the work actions', () => {
  it('a lost answer keeps its key for the retry; a refused retry frees the item for another action', async () => {
    const keys: { path: string; key: string | null }[] = [];
    const answers: Response[] = [
      // Claim: the answer is lost (a gateway error), then the retry is refused because someone was first.
      new Response(
        JSON.stringify({
          error: { code: 503, status: 'UNAVAILABLE', message: 'Down.' },
        }),
        {
          status: 503,
          headers: { 'content-type': 'application/json' },
        },
      ),
      new Response(
        JSON.stringify({
          error: {
            code: 409,
            status: 'ABORTED',
            reason: 'ITEM_TAKEN',
            message: 'Someone has already taken this work.',
          },
        }),
        { status: 409, headers: { 'content-type': 'application/json' } },
      ),
      // Take back, afterwards: done.
      new Response(JSON.stringify({ data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ];
    const answered = answerApi((call) => {
      if (call.path === 'authorization/permissions')
        return { data: { unrestricted: true, permissions: [] } };
      return {
        data: detail({
          status: 'queued',
          queueKind: 'pool',
          assignee: null,
          actions: { ...none, claim: true, takeBack: true },
        }),
      };
    });
    const view = await renderWithApp(
      <Routes>
        <Route path='/' element={<WorkPanel itemId='w1' />} />
      </Routes>,
      {
        route: '/',
        namespace,
        namespaces,
        services,
        fetch: async (input, init) => {
          const request = new Request(input, init);
          if (request.method !== 'POST') return answered(input, init);
          keys.push({
            path: new URL(request.url).pathname,
            key: request.headers.get('Idempotency-Key'),
          });
          return answers.shift()!;
        },
      },
    );
    const claim = await screen.findByRole('button', { name: 'Claim' });
    await userEvent.click(claim);
    await waitFor(() => expect(keys).toHaveLength(1));
    await waitFor(() => expect(view.toasts()).toHaveLength(1));

    // Another action while the claim's outcome is unknown is not sent; the message says what to do.
    await userEvent.click(screen.getByRole('button', { name: 'Take back' }));
    await waitFor(() =>
      expect(view.toasts()).toContainEqual(
        expect.objectContaining({ title: enUS.submission.pending }),
      ),
    );
    expect(keys).toHaveLength(1);

    // The claim again: the same key. Refused, so the claim did not happen and the item is free again.
    await userEvent.click(screen.getByRole('button', { name: 'Claim' }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[1]!.key).toBe(keys[0]!.key);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Take back' }),
    );
    await waitFor(() => expect(keys).toHaveLength(3));
    expect(keys[2]!.path).toMatch(/\/takeBack$/u);
    expect(keys[2]!.key).toMatch(/^\d{13}\.[0-9a-f-]{36}$/u);
    expect(keys[2]!.key).not.toBe(keys[0]!.key);
    await waitFor(() =>
      expect(view.toasts()).toContainEqual(
        expect.objectContaining({ type: 'success' }),
      ),
    );
  });
});

const unit = { id: 'T1', title: 'Team 1', active: true } as OrgUnitRow;
const intake = (overrides: Partial<UnitIntake> = {}): UnitIntake => ({
  unitId: 'T1',
  mode: 'dispatch',
  assignee: null,
  autoMode: null,
  dispatchers: [{ id: 'h', name: 'Head', default: true }],
  autoAssignees: [],
  members: [
    { id: 'x', name: 'Xuan', open: 2 },
    { id: 'y', name: 'Yen', open: 0 },
    { id: 'z', name: 'Zung', open: 5 },
  ],
  ...overrides,
});

describe('unit intake tab', () => {
  it('Direct needs the person who receives the work', async () => {
    const calls: ApiCall[] = [];
    await render(<UnitIntakeTab unit={unit} canUpdate />, (call) => {
      calls.push(call);
      return call.method === 'GET'
        ? { data: intake() }
        : { data: { ok: true } };
    });
    // The way in use is a chip and a sentence; "Change intake" opens the four ways.
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change intake' }),
    );
    await userEvent.click(await screen.findByRole('radio', { name: /Direct/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findByText(enUS.assignment.intake.assigneeRequired),
    ).toBeTruthy();
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('Automatic saves the people picked in the order the buttons set', async () => {
    const calls: ApiCall[] = [];
    await render(<UnitIntakeTab unit={unit} canUpdate />, (call) => {
      calls.push(call);
      return call.method === 'GET'
        ? { data: intake() }
        : { data: { ok: true } };
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change intake' }),
    );
    await userEvent.click(
      await screen.findByRole('radio', { name: /Automatic/ }),
    );
    await userEvent.click(screen.getByRole('button', { name: /Least open/ }));
    for (const name of ['Xuan', 'Zung'])
      await userEvent.click(
        within(screen.getByText(name).closest('li') as HTMLElement).getByRole(
          'checkbox',
        ),
      );
    await userEvent.click(screen.getByRole('button', { name: 'Move Zung up' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'PUT',
          path: 'work/units/T1/intake',
          json: {
            mode: 'auto',
            assigneeId: null,
            autoMode: 'leastOpen',
            dispatcherIds: [],
            autoAssigneeIds: ['z', 'x'],
          },
        }),
      ),
    );
  });

  it('marks a picked person who left the unit, offers to drop them and never sends them', async () => {
    const calls: ApiCall[] = [];
    const user = userEvent.setup();
    await render(<UnitIntakeTab unit={unit} canUpdate />, (call) => {
      calls.push(call);
      return call.method === 'GET'
        ? {
            data: intake({
              mode: 'auto',
              autoMode: 'roundRobin',
              autoAssignees: [
                { id: 'gone', name: 'Gia' },
                { id: 'gone2', name: 'Giang' },
                { id: 'y', name: 'Yen' },
              ],
            }),
          }
        : { data: { ok: true } };
    });
    // The tab says so beside the name.
    const gia = await screen.findByText('Gia');
    expect(gia.closest('li')).toHaveTextContent('Left the unit');
    await user.click(screen.getByRole('button', { name: 'Change intake' }));
    const dialog = await screen.findByRole('dialog');
    const row = within(dialog).getByText('Gia').closest('li') as HTMLElement;
    expect(row).toHaveTextContent('Left the unit');
    expect(within(row).queryByRole('checkbox')).toBeNull();
    await user.click(
      within(row).getByRole('button', {
        name: 'Remove Gia, who left the unit',
      }),
    );
    expect(within(dialog).queryByText('Gia')).toBeNull();
    // Giang is left in the list but not sent: the server refuses a non-member.
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'PUT',
          json: expect.objectContaining({ autoAssigneeIds: ['y'] }),
        }),
      ),
    );
  });

  it('a reader sees the intake without a way to change it', async () => {
    await render(<UnitIntakeTab unit={unit} canUpdate={false} />, () => ({
      data: intake({ mode: 'pool' }),
    }));
    expect(
      await screen.findByText(enUS.assignment.intake.modes.pool.title),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Change intake' }),
    ).toHaveProperty('disabled', true);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('asks before closing the dialog on a change, and closes at once without one', async () => {
    const user = userEvent.setup();
    await render(<UnitIntakeTab unit={unit} canUpdate />, () => ({
      data: intake(),
    }));
    await user.click(
      await screen.findByRole('button', { name: 'Change intake' }),
    );
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Change intake' }));
    await user.click(
      await screen.findByRole('radio', { name: /Shared queue/ }),
    );
    await user.keyboard('{Escape}');
    const ask = await screen.findByRole('alertdialog');
    await user.click(within(ask).getByRole('button', { name: 'Keep editing' }));
    expect(
      screen
        .getByRole('radio', { name: /Shared queue/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Discard',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
