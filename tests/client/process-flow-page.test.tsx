// The flow page of one approval type (docs/design/luong-duyet-dag.md, 5): the diagram, the "+" menu, the "Từ chối →"
// line of a card, the panel, the checker's findings, undo and the save bar with its expected version.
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
import { beforeAll, describe, expect, it } from 'vitest';

import ProcessFlowPage from '../../client/pages/settings/process/flow/page.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/process-flow-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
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

const graph = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 's1' },
    step('s1', 's2', 'Head of unit'),
    step('s2', 'end', 'Chief accountant'),
    { id: 'end', kind: 'end' },
  ],
};

const detail = {
  type: 'salesInvoice',
  title: 'process.admin.title',
  subsystem: 'sales',
  processVersion: 1,
  versions: [1],
  diagram: { description: { states: [], transitions: [] }, mermaid: '' },
  parts: [],
  parameters: [],
  parameterVersion: null,
  followUps: [],
  approval: { submitLabel: 'submit', flows: [] },
};

async function renderPage(options: { empty?: boolean } = {}) {
  const calls: ApiCall[] = [];
  await renderWithApp(
    <Routes>
      <Route
        path='/settings/process/definitions/:type'
        element={<ProcessFlowPage />}
      />
    </Routes>,
    {
      route: '/settings/process/definitions/salesInvoice',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: true, permissions: [] } };
        if (call.path === 'approvals/types/salesInvoice/flow') {
          if (call.method === 'PUT')
            return { data: { version: 4, flowId: 'f1' } };
          return {
            data: {
              flowId: options.empty ? null : 'f1',
              version: options.empty ? 0 : 3,
              active: !options.empty,
              legacy: false,
              graph: options.empty
                ? {
                    schema: 2,
                    nodes: [
                      { id: 'start', kind: 'start', next: 'end' },
                      { id: 'end', kind: 'end' },
                    ],
                  }
                : graph,
              issues: [],
              refs: { users: {}, units: {} },
            },
          };
        }
        if (call.path === 'process/types/salesInvoice') return { data: detail };
        if (call.path === 'approvals/types/salesInvoice/fields')
          return { data: [] };
        if (call.path === 'process/types/salesInvoice/roleHolders')
          return { data: { accountant: { total: 2, people: [] } } };
        if (call.path === 'agents/models') return { data: [] };
        if (call.path === 'process/types/salesInvoice/log')
          return {
            data: [
              {
                id: 'f:3',
                kind: 'flowVersion',
                at: '2026-12-02T03:00:00.000Z',
                actor: { id: 'u1', name: 'An' },
                flowId: 'f1',
                version: 3,
                schema: 2,
                current: true,
                steps: 2,
                first: true,
                changes: [],
                more: 0,
              },
            ],
            meta: { nextCursor: null },
          };
        if (call.path.startsWith('approvals/types/salesInvoice/flowVersions'))
          return {
            data: [
              {
                version: 3,
                savedAt: '2026-12-02T03:00:00Z',
                savedByName: 'An',
                steps: 2,
                schema: 2,
              },
            ],
          };
        if (call.path.startsWith('process/suggestions'))
          return {
            data: [
              { id: 'one' },
              { id: 'two' },
              { id: 'ranges', field: null, bound: 20000000 },
              { id: 'copy', types: [] },
            ],
          };
        return new Response(null, { status: 204 });
      }),
    },
  );
  return calls;
}

describe('the flow page of one approval type', () => {
  // The page asks the browser whether the screen is wide; jsdom has no matchMedia, so it reads as wide there.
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

  it('draws a card per step with the line that says where a rejection goes', async () => {
    await renderPage();
    const first = await screen.findByText('Head of unit');
    expect(first).toBeTruthy();
    expect(screen.getByText('Chief accountant')).toBeTruthy();
    // Both steps send a rejection back to the maker: the line is on the card, not hidden in a panel.
    expect(screen.getAllByText(/Rejected → The maker, resubmit: from the start/u)).toHaveLength(2);
    expect(screen.getByText('Submitted by the maker')).toBeTruthy();
    // Nothing is changed yet, so there is no save bar.
    expect(screen.queryByRole('button', { name: 'Save the flow' })).toBeNull();
  });

  it('opens the menu of a rejection from the line on the card and counts the change', async () => {
    const user = userEvent.setup();
    const calls = await renderPage();
    await screen.findByText('Head of unit');
    // The line is a button once the viewer's permissions have loaded.
    await waitFor(() =>
      expect(document.querySelectorAll('[data-reject-line]')).toHaveLength(2),
    );
    await user.click(
      document.querySelectorAll<HTMLElement>('[data-reject-line]')[1]!,
    );
    const menu = await screen.findByRole('menu');
    await user.click(
      within(menu).getByRole('menuitem', { name: /step before/iu }),
    );
    expect(
      await screen.findByRole('button', { name: 'Save the flow' }),
    ).toBeTruthy();
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('starts an empty type from a template and lists the versions in the log tab', async () => {
    const user = userEvent.setup();
    await renderPage({ empty: true });
    await user.click(
      await screen.findByRole('button', { name: /One approver/u }),
    );
    expect(
      await screen.findByRole('button', { name: 'Save the flow' }),
    ).toBeTruthy();
  });

  it('shows the versions of the flow in the Log tab', async () => {
    const user = userEvent.setup();
    await renderPage();
    await screen.findByText('Head of unit');
    await user.click(screen.getByRole('tab', { name: 'Log' }));
    expect(await screen.findByText('Version 3')).toBeTruthy();
    expect(screen.getByText('An')).toBeTruthy();
  });

  it('adds a step from a "+", counts the change and saves with the version it loaded', async () => {
    const user = userEvent.setup();
    const calls = await renderPage();
    await screen.findByText('Head of unit');
    const plus = await screen.findAllByRole('button', { name: 'Add here' });
    await user.click(plus[1]);
    const menu = await screen.findByRole('menu');
    await user.click(
      within(menu).getByRole('menuitem', { name: 'Approval step' }),
    );
    // A blank step has nobody to approve it: the checker names it and the flow cannot be saved yet.
    expect(await screen.findByText(/1 errors? left/u)).toBeTruthy();
    expect(
      (
        screen.getByRole('button', {
          name: 'Save the flow',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    // Undo takes the step back and the bar says nothing changed.
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(screen.getByText(/no changes/u)).toBeTruthy());
    expect(calls.some((call) => call.method === 'PUT')).toBe(false);
  });

  it('saves an edited title as the next version', async () => {
    const user = userEvent.setup();
    const calls = await renderPage();
    const card = await screen.findByText('Head of unit');
    await user.click(card);
    const title = await screen.findByLabelText('Step name');
    await user.clear(title);
    await user.type(title, 'Head');
    await user.click(screen.getByRole('button', { name: 'Save the flow' }));
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'PUT')).toBe(true),
    );
    const put = calls.find((call) => call.method === 'PUT')!;
    expect(put.json).toMatchObject({ expectedVersion: 3 });
  });
});
