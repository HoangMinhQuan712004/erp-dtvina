// The page of one document type in Quy trình duyệt (docs/design/vong-2-danh-so-quy-trinh.md): approval off is one line,
// the first turn-on writes the first step and opens it, and "Sơ đồ" exists only while approval is on.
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
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { beforeAll, describe, expect, it } from 'vitest';

import ProcessDefinitionPage from '../../client/pages/settings/process/design-drawer.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/process-definition-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const detail = (subsystem: string) => ({
  type: 'salesInvoice',
  title: 'process.admin.title',
  subsystem,
  processVersion: 1,
  versions: [1],
  diagram: { description: { states: [], transitions: [] }, mermaid: '' },
  parts: [],
  parameters: [],
  parameterVersion: null,
  followUps: [],
  approval: { submitLabel: 'submit', flows: [] },
});

const flow = (levels: unknown[]) => ({
  id: 'f1',
  type: 'salesInvoice',
  title: 'Default',
  sort: 0,
  isDefault: true,
  active: true,
  version: 1,
  definition: { conditions: [], levels },
  levelCount: levels.length,
});

const level = {
  key: 'l1',
  title: 'Head',
  conditions: [],
  groups: [],
  allowTransfer: true,
  remindAfterHours: null,
  dueAfterHours: null,
  onOverdue: 'remind',
  whenEmpty: 'error',
};

function Probe(): ReactElement {
  const location = useLocation();
  return <output data-testid='location'>{location.pathname}</output>;
}

async function renderPage(options: {
  readonly subsystem: string;
  readonly flows: unknown[];
}) {
  const calls: ApiCall[] = [];
  const state = { flows: options.flows };
  await renderWithApp(
    <>
      <Routes>
        <Route
          path='/settings/process/definitions/:type'
          element={<ProcessDefinitionPage />}
        />
      </Routes>
      <Probe />
    </>,
    {
      route: '/settings/process/definitions/salesInvoice',
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        calls.push(call);
        if (call.path === 'authorization/permissions')
          return { data: { unrestricted: true, permissions: [] } };
        if (call.path === 'process/types/salesInvoice')
          return { data: detail(options.subsystem) };
        if (call.path === 'approvals/flows' && call.method === 'GET')
          return { data: state.flows };
        if (call.path === 'approvals/types/salesInvoice/defaultFlow') {
          state.flows = [flow([])];
          return { data: { id: 'f1' } };
        }
        if (call.path === 'approvals/flows/f1' && call.method === 'GET')
          return { data: flow([]) };
        if (call.path === 'approvals/flows/f1' && call.method === 'PATCH') {
          state.flows = [flow([level])];
          return { data: flow([level]) };
        }
        if (call.path.endsWith('/runs'))
          return { data: { items: [], total: 0 } };
        if (call.path === 'approvals/types/salesInvoice/fields')
          return { data: [] };
        if (call.path === 'process/suggestions')
          return { data: { subsystemTypes: 0, fields: [], templates: [] } };
        if (call.path === 'process/types') return { data: [] };
        if (call.path === 'agents/models') return { data: [] };
        if (call.path.endsWith('/sampleDocuments')) return { data: [] };
        if (
          call.path.endsWith('/valueCounts') ||
          call.path.endsWith('/stepStats')
        )
          return { data: { steps: [], people: [], values: [] } };
        if (call.path.startsWith('work/steps')) return { data: [] };
        return new Response(null, { status: 204 });
      }),
    },
  );
  return calls;
}

describe('the page of one approval type', () => {
  // The chain of steps asks the browser whether the screen is narrow; jsdom has no matchMedia.
  beforeAll(() => {
    window.matchMedia ??= ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
  });

  it('is one line when approval is off: no diagram, no cases', async () => {
    await renderPage({ subsystem: 'accounting', flows: [flow([])] });
    expect(
      await screen.findByText('Posted as soon as it is saved'),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('switch', { name: 'Needs approval' }),
    ).not.toBeChecked();
    expect(screen.queryByText('State diagram')).not.toBeInTheDocument();
    expect(screen.queryByText('Add a case')).not.toBeInTheDocument();
  });

  it('says "approved as soon as it is sent" for a type outside accounting', async () => {
    await renderPage({ subsystem: 'sales', flows: [flow([])] });
    expect(
      await screen.findByText('Approved as soon as it is sent'),
    ).toBeInTheDocument();
  });

  it('offers templates to a type with no flow at all', async () => {
    await renderPage({ subsystem: 'sales', flows: [] });
    // The tabs of the template screen; "Describe in words" shows, dimmed, with the reason, while no chat model is on.
    expect(
      await screen.findByText('Copy from another type'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Describe in words')).toBeInTheDocument();
    expect(
      await screen.findByText(/Needs a chat model switched on/u),
    ).toBeInTheDocument();
  });

  it('writes the first step on the first turn-on', async () => {
    const user = userEvent.setup();
    const calls = await renderPage({ subsystem: 'accounting', flows: [] });
    await user.click(
      await screen.findByRole('switch', { name: 'Needs approval' }),
    );
    await waitFor(() =>
      expect(
        calls.find(
          (call) =>
            call.method === 'PATCH' && call.path === 'approvals/flows/f1',
        ),
      ).toBeDefined(),
    );
    const patch = calls.find(
      (call) => call.method === 'PATCH' && call.path === 'approvals/flows/f1',
    );
    expect(JSON.stringify(patch?.json)).toContain(
      'Head of the unit of the creator',
    );
  });

  it('shows "State diagram" only while approval is on', async () => {
    await renderPage({ subsystem: 'accounting', flows: [flow([level])] });
    expect(
      (await screen.findByText('State diagram')).closest('a'),
    ).toHaveAttribute('href', expect.stringContaining('/diagram'));
    expect(
      await screen.findByRole('switch', { name: 'Needs approval' }),
    ).toBeChecked();
  });
});
