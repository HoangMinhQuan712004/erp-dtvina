// The tabs "Trạng thái" and "Nhật ký" of a type's flow page (docs/design/luong-duyet-dag.md, 5.10; mock-v4 30-46):
// the parameters edited in the block of their state with their own save bar and the 409 that keeps what was typed,
// and the log with its day groups, the sentences of each version, the pane and the comparison.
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
import { beforeAll, describe, expect, it, vi } from 'vitest';

import ProcessFlowPage from '../../client/pages/settings/process/flow/page.js';
import enUS from '../../client/locales/en-US.js';

// The diagram of states is React Flow and ELK, which need a browser's layout; the tab's own blocks are what is tested.
vi.mock('#components/lifecycle-diagram', () => ({
  LifecycleDiagram: ({
    description,
    onStateClick,
  }: {
    description: { stateInfo?: { name: string; title: string }[] };
    onStateClick?: (state: { name: string; title: string }) => void;
  }) => (
    <div data-testid='state-diagram'>
      {(description.stateInfo ?? []).map((state) => (
        <button
          key={state.name}
          type='button'
          onClick={() => onStateClick?.(state)}
        >
          {`diagram ${state.title}`}
        </button>
      ))}
    </div>
  ),
}));

const namespace = '@nocobase/process-flow-tabs-test';
// Titles of a type's own parameters and work live in the type's locale; the test brings two.
const locale = {
  ...enUS,
  testType: { overrun: 'Overrun allowed', notify: 'Notify the maker' },
};
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: locale }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const step = (id: string, next: string, title: string) => ({
  id,
  kind: 'step',
  next,
  title,
  who: [{ kind: 'role', role: 'accountant' }],
  decide: 'one',
  whenEmpty: 'skip',
  remindAfterHours: null,
  dueAfterHours: null,
  onOverdue: 'none',
  returnTo: 'submitter',
  resubmit: 'restart',
  allowAdd: false,
  allowTransfer: true,
});
const v2 = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 's1' },
    step('s1', 'end', 'Head of unit'),
    { id: 'end', kind: 'end' },
  ],
};
const v3 = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 's1' },
    step('s1', 's2', 'Head of unit'),
    step('s2', 'end', 'Chief accountant'),
    { id: 'end', kind: 'end' },
  ],
};
const refs = { users: {}, units: {} };
const stored = (version: number, graphOf: unknown, usedTo: string | null) => ({
  data: {
    flowId: 'f1',
    version,
    title: 'Default',
    graph: graphOf,
    definition: { levels: [] },
    savedById: 'u1',
    savedByName: 'An',
    savedAt: '2026-12-10T03:00:00.000Z',
    usedFrom: '2026-12-10T03:00:00.000Z',
    usedTo,
    refs,
  },
});

const detail = {
  type: 'salesInvoice',
  title: 'process.admin.title',
  subsystem: 'sales',
  processVersion: 1,
  versions: [1],
  diagram: {
    description: {
      states: [],
      transitions: [
        {
          name: 'submit',
          title: 'process.transitions.submit',
          from: ['draft'],
          to: ['review'],
          manual: true,
        },
      ],
      stateInfo: [
        { name: 'draft', title: 'docs.statuses.draft', final: false },
        { name: 'review', title: 'docs.statuses.review', final: false },
        { name: 'approved', title: 'docs.statuses.approved', final: true },
      ],
    },
    mermaid: '',
  },
  parts: [],
  parameters: [
    {
      name: 'overrunB',
      type: 'percent',
      title: 'testType.overrun',
      description: null,
      default: 5,
      min: 0,
      max: 100,
      value: 5,
      binding: { state: 'review' },
    },
  ],
  parameterVersion: {
    id: 'pv2',
    version: 2,
    savedById: 'u1',
    savedAt: '2026-12-09T03:00:00.000Z',
  },
  followUps: [
    {
      name: 'notify',
      title: 'testType.notify',
      on: ['approved'],
      attempts: 3,
      retry: { attempts: 3 },
      version: 1,
    },
  ],
  approval: { submitLabel: 'submit', flows: [] },
};

const lines = [
  {
    id: 'f:3',
    kind: 'flowVersion',
    at: '2026-12-10T03:00:00.000Z',
    actor: { id: 'u1', name: 'An' },
    flowId: 'f1',
    flowTitle: 'Default',
    archived: false,
    version: 3,
    schema: 2,
    current: true,
    auto: false,
    steps: 2,
    first: false,
    changes: [
      {
        op: 'add',
        what: 'step',
        node: 's2',
        title: 'Chief accountant',
        after: 'Head of unit',
      },
    ],
    more: 1,
  },
  {
    id: 'a:e1',
    kind: 'flowActive',
    at: '2026-12-10T02:00:00.000Z',
    actor: { id: 'u2', name: 'Binh' },
    eventId: 'e1',
    active: true,
  },
  {
    id: 'p:2',
    kind: 'parameters',
    at: '2026-12-09T03:00:00.000Z',
    actor: { id: 'u1', name: 'An' },
    eventId: 'e2',
    parameterVersion: 2,
    parameters: [{ name: 'overrunB', from: 5, to: 8 }],
  },
  {
    id: 'f:1',
    kind: 'flowVersion',
    at: '2026-12-01T03:00:00.000Z',
    actor: { id: 'u1', name: 'An' },
    flowId: 'f1',
    flowTitle: 'Default',
    archived: false,
    version: 1,
    schema: 2,
    current: false,
    auto: false,
    steps: 1,
    first: true,
    changes: [],
    more: 0,
  },
];

const permissions = (actions: Record<string, readonly string[]>) => ({
  data: {
    unrestricted: false,
    permissions: Object.entries(actions).map(([id, list]) => ({
      resource: { type: 'settings', id },
      actions: [...list],
    })),
  },
});

async function renderPage(
  search: string,
  options: {
    can?: Record<string, readonly string[]>;
    put?: (call: ApiCall) => unknown;
    log?: readonly unknown[];
  } = {},
) {
  const calls: ApiCall[] = [];
  await renderWithApp(
    <Routes>
      <Route
        path='/settings/process/definitions/:type'
        element={<ProcessFlowPage />}
      />
    </Routes>,
    {
      route: `/settings/process/definitions/salesInvoice${search}`,
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return options.can
            ? permissions(options.can)
            : { data: { unrestricted: true, permissions: [] } };
        if (call.path === 'approvals/types/salesInvoice/flow')
          return {
            data: {
              flowId: 'f1',
              version: 3,
              active: true,
              legacy: false,
              graph: v3,
              issues: [],
              refs,
            },
          };
        if (call.path === 'process/types/salesInvoice/parameters')
          return call.method === 'PUT'
            ? (options.put?.(call) ?? { data: { version: 3 } })
            : { data: [] };
        if (call.path === 'process/types/salesInvoice') return { data: detail };
        if (call.path === 'process/types/salesInvoice/log')
          return {
            data: options.log ?? lines,
            meta: { nextCursor: null },
          };
        if (call.path === 'approvals/flows/f1/versions/3')
          return stored(3, v3, null);
        if (call.path === 'approvals/flows/f1/versions/2')
          return stored(2, v2, '2026-12-10T03:00:00.000Z');
        if (call.path === 'approvals/flows/f1/versions/1')
          return stored(1, v2, '2026-12-10T03:00:00.000Z');
        if (call.path === 'approvals/types/salesInvoice/fields')
          return { data: [] };
        if (call.path === 'process/types/salesInvoice/roleHolders')
          return { data: { accountant: { total: 2, people: [] } } };
        if (call.path === 'agents/models') return { data: [] };
        return new Response(null, { status: 204 });
      }),
    },
  );
  return calls;
}

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: query.includes('min-width'),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

describe('the tab Trạng thái', () => {
  it('puts each parameter, each follow-up and where the state goes next in the block of its state', async () => {
    await renderPage('?tab=states');
    const review = await screen.findByRole('article', { name: 'In review' });
    // The field is a field once the viewer's permissions have loaded.
    expect(
      await within(review).findByLabelText('Overrun allowed'),
    ).toBeTruthy();
    const draft = screen.getByRole('article', { name: 'Draft' });
    expect(within(draft).getByText(/Moves on to:/u)).toBeTruthy();
    expect(within(draft).getByText(/Submit for approval/u)).toBeTruthy();
    const approved = screen.getByRole('article', { name: 'Approved' });
    // Follow-ups are read only: a line of words, no field.
    expect(within(approved).getByText(/Notify the maker/u)).toBeTruthy();
    expect(within(approved).queryByRole('textbox')).toBeNull();
    // Nothing changed: no save bar.
    expect(
      screen.queryByRole('button', { name: 'Save parameters' }),
    ).toBeNull();
  });

  it('shows what was there before, counts the change and saves the version it loaded', async () => {
    const user = userEvent.setup();
    const calls = await renderPage('?tab=states');
    const input = await screen.findByLabelText('Overrun allowed');
    await user.clear(input);
    await user.type(input, '8');
    expect(await screen.findByText('Before: 5')).toBeTruthy();
    expect(screen.getByText('1 parameter changed.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Save parameters' }));
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'PUT')).toBe(true),
    );
    const put = calls.find((call) => call.method === 'PUT')!;
    expect(put.json).toEqual({
      values: { overrunB: 8 },
      expectedVersion: 2,
    });
  });

  it('does not save a value outside its bounds and says which one is wrong', async () => {
    const user = userEvent.setup();
    const calls = await renderPage('?tab=states');
    const input = await screen.findByLabelText('Overrun allowed');
    await user.clear(input);
    await user.type(input, '500');
    await user.click(screen.getByRole('button', { name: 'Save parameters' }));
    expect(await screen.findByText('1 field is wrong.')).toBeTruthy();
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('keeps what was typed when someone saved first and names what they put in the same field', async () => {
    const user = userEvent.setup();
    await renderPage('?tab=states', {
      put: () =>
        new Response(
          JSON.stringify({
            error: {
              status: 'ABORTED',
              reason: 'CONFLICT',
              message: 'A newer version exists.',
              metadata: {
                version: 3,
                savedByName: 'Binh',
                savedAt: '2026-12-10T04:00:00.000Z',
                values: { overrunB: 9 },
              },
            },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        ),
    });
    const input = (await screen.findByLabelText(
      'Overrun allowed',
    )) as HTMLInputElement;
    await user.clear(input);
    await user.type(input, '8');
    await user.click(screen.getByRole('button', { name: 'Save parameters' }));
    expect(
      await screen.findByText(/Binh just saved the parameters/u),
    ).toBeTruthy();
    expect(screen.getByText('Binh just set 9')).toBeTruthy();
    expect(input.value).toBe('8');
    // The version in force now is what the field is compared with.
    expect(screen.getByText('Before: 9')).toBeTruthy();
  });

  it('is plain text for a viewer who may not change the parameters', async () => {
    await renderPage('?tab=states', { can: { process: ['read'] } });
    const review = await screen.findByRole('article', { name: 'In review' });
    await waitFor(() =>
      expect(
        screen.getByText(/can see the parameters but not change/u),
      ).toBeTruthy(),
    );
    expect(within(review).queryByRole('textbox')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Save parameters' }),
    ).toBeNull();
  });

  it('scrolls to and lights the block of a state picked on the diagram', async () => {
    const user = userEvent.setup();
    await renderPage('?tab=states');
    await screen.findByRole('article', { name: 'Approved' });
    await user.click(
      screen.getByRole('button', { name: 'diagram docs.statuses.approved' }),
    );
    expect(
      screen
        .getByRole('article', { name: 'Approved' })
        .className.includes('bg-accent'),
    ).toBe(true);
  });
});

describe('the tab Nhật ký', () => {
  it('lists the changes newest first with a sentence for each and the count of the rest', async () => {
    const calls = await renderPage('?tab=log');
    expect(
      await screen.findByText(
        'Added step Chief accountant after step Head of unit',
      ),
    ).toBeTruthy();
    expect(screen.getByText('and 1 other change')).toBeTruthy();
    expect(screen.getByText(/Approval required turned on/u)).toBeTruthy();
    expect(screen.getByText('Overrun allowed: 5 to 8')).toBeTruthy();
    expect(screen.getByText(/First version, 1 steps/u)).toBeTruthy();
    const log = calls.find((call) => call.path.endsWith('/log'))!;
    expect(log.query).toMatchObject({ limit: '30' });
  });

  it('asks for one kind of change when the address names it', async () => {
    const calls = await renderPage('?tab=log&logKind=parameters');
    await screen.findByText('Overrun allowed: 5 to 8');
    await waitFor(() =>
      expect(
        calls.some(
          (call) =>
            call.path.endsWith('/log') && call.query?.kinds === 'parameters',
        ),
      ).toBe(true),
    );
  });

  it('opens the details of a line that is not a version only for a viewer who may read the audit trail', async () => {
    await renderPage('?tab=log');
    const links = await screen.findAllByRole('link', {
      name: /Operation details/u,
    });
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      expect.stringContaining('/log/e1'),
      expect.stringContaining('/log/e2'),
    ]);
    expect(document.querySelectorAll('a[data-log-line]')).toHaveLength(2);
  });

  it('shows the same lines as plain text without the permission to read the audit trail', async () => {
    await renderPage('?tab=log', { can: { process: ['read'] } });
    await screen.findByText(/Approval required turned on/u);
    expect(document.querySelectorAll('a[data-log-line]')).toHaveLength(0);
  });

  it('opens a version in the pane and draws it read only', async () => {
    const user = userEvent.setup();
    const calls = await renderPage('?tab=log');
    await user.click(
      (
        await screen.findByText(
          'Added step Chief accountant after step Head of unit',
        )
      ).closest('button')!,
    );
    const pane = await screen.findByRole('region', { name: 'Version 3' });
    expect(await within(pane).findByText('Chief accountant')).toBeTruthy();
    expect(within(pane).getByText(/An saved it at/u)).toBeTruthy();
    expect(
      calls.filter((call) => call.path === 'approvals/flows/f1/versions/3'),
    ).toHaveLength(1);
    // Read only: no "+" and no save bar.
    expect(within(pane).queryByRole('button', { name: 'Add here' })).toBeNull();
  });

  it('compares with the version before: the sentences, and what was added on the diagram', async () => {
    const user = userEvent.setup();
    await renderPage('?tab=log&version=3&compare=2');
    const pane = await screen.findByRole('region', { name: 'Version 3' });
    const summary = await within(pane).findByLabelText(
      'Changes since Version 2',
    );
    expect(summary).toBeTruthy();
    expect(
      await within(pane).findByRole('button', {
        name: 'Added step Chief accountant after step Head of unit',
      }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        pane.querySelector('[data-node-id="s2"]')?.getAttribute('data-mark'),
      ).toBe('add'),
    );
    // Back to the plain view.
    await user.click(
      within(pane).getByRole('button', { name: 'View this version' }),
    );
    await waitFor(() => expect(pane.querySelector('[data-mark]')).toBeNull());
  });

  it('offers to build the flow when the type has no history yet', async () => {
    await renderPage('?tab=log', { log: [] });
    expect(
      await screen.findByRole('button', { name: 'Build the approval flow' }),
    ).toBeTruthy();
  });
});
