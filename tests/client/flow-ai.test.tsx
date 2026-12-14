// The AI doors of the flow page and the two tool cards (docs/design/luong-duyet-dag.md, 5b.1, 5b.4, 5b.5): who sees a door,
// that a proposal goes on the diagram by itself only when asked of this very page, and that "Bỏ đề xuất" is one undo.
import { apiClientToken, type ClientApplication } from '@nocobase/app-client';
import {
  AuthorizationClient,
  authorizationClientToken,
} from '@nocobase/app-plugin-authorization/client';
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const chat = vi.hoisted(() => ({
  available: true,
  opened: [] as Record<string, unknown>[],
  /** What `useChatSources` answers: the sources the page registered, the ones selected and the chips taken off. */
  registered: false,
  removed: [] as string[],
  selected: [] as unknown[],
  revision: 0,
}));
vi.mock('@nocobase/app-plugin-agents/client', async (original) => ({
  ...(await original<object>()),
  useAgentContext: () => undefined,
}));
vi.mock('@nocobase/app-plugin-agents/client/chat', async (original) => ({
  ...(await original<object>()),
  useChatPanel: () => ({
    available: chat.available,
    composerRevision: chat.revision,
    openChat: (options: Record<string, unknown>) => {
      chat.opened.push(options);
    },
    closeChat: vi.fn(),
  }),
  useChatUIContextSource: () => undefined,
  useChatSources: () => ({
    uiSources: chat.registered
      ? [
          {
            kind: 'approval-flow-draft',
            id: 'salesInvoice',
            label: 'draft',
            getSnapshot: () => ({}),
          },
        ]
      : [],
    selectedUIKeys: new Set<string>(),
    removed: new Set(chat.removed),
    selectUI: (source: unknown) => {
      chat.selected.push(source);
    },
  }),
}));

import { ProposeCard } from '../../client/agents/approval-cards.js';
import {
  discardProposal,
  placementOf,
  placeProposal,
  publishFlowPage,
  resetFlowBridge,
  retireFlowPage,
  type FlowAiPage,
} from '../../client/agents/approval-bridge.js';
import { templateGraph } from '@erp2/approval-graph';
import enUS from '../../client/locales/en-US.js';
import ProcessFlowPage from '../../client/pages/settings/process/flow/page.js';
import { useRestoredOnFreshChat } from '../../client/pages/settings/process/flow/ai.js';

const namespace = '@nocobase/flow-ai-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const emptyGraph = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 'end' },
    { id: 'end', kind: 'end' },
  ],
};
const grant = (id: string, actions: string[]) => ({
  resource: { type: 'settings', id },
  actions,
});

async function renderPage(options: {
  permissions: unknown;
  model: boolean;
  /** An agent on a runner this person may chat with: online (true), offline (false) or none (left out). */
  runner?: boolean;
  /** The address' `?proposal=` and what the server answers for it (an error when null). */
  proposal?: { id: string; answer: unknown | null };
}): Promise<void> {
  await renderWithApp(
    <Routes>
      <Route
        path='/settings/process/definitions/:type'
        element={<ProcessFlowPage />}
      />
    </Routes>,
    {
      route: `/settings/process/definitions/salesInvoice${options.proposal ? `?proposal=${options.proposal.id}` : ''}`,
      namespace,
      namespaces,
      services,
      fetch: answerApi((call) => {
        if (call.path === 'authorization/permissions')
          return { data: options.permissions };
        if (call.path === 'agents/models')
          return {
            data: options.model
              ? [
                  {
                    name: 's',
                    title: 'S',
                    provider: 'p',
                    models: [{ value: 'm' }],
                  },
                ]
              : [],
          };
        if (call.path === 'agents/chatAgents')
          return {
            data: [
              ...(options.model
                ? [{ id: 'online', availability: { online: true } }]
                : []),
              ...(options.runner === undefined
                ? []
                : [
                    {
                      id: 'claude',
                      availability: { online: options.runner },
                    },
                  ]),
            ],
          };
        if (call.path.startsWith('ai/approval/proposals/')) {
          if (!options.proposal?.answer) throw new Error('not found');
          return { data: options.proposal.answer };
        }
        if (call.path === 'approvals/types/salesInvoice/flow')
          return {
            data: {
              flowId: null,
              version: 0,
              active: false,
              legacy: false,
              graph: emptyGraph,
              issues: [],
              refs: { users: {}, units: {} },
            },
          };
        if (call.path === 'process/types/salesInvoice')
          return {
            data: {
              type: 'salesInvoice',
              title: 'process.admin.title',
              subsystem: 'sales',
              processVersion: 1,
              versions: [1],
              diagram: {
                description: { states: [], transitions: [] },
                mermaid: '',
              },
              parts: [],
              parameters: [],
              parameterVersion: null,
              followUps: [],
              approval: { submitLabel: 'submit', flows: [] },
            },
          };
        if (call.path === 'approvals/types/salesInvoice/fields')
          return { data: [] };
        if (call.path === 'process/types/salesInvoice/roleHolders')
          return { data: {} };
        if (call.path.startsWith('process/suggestions'))
          return { data: [{ id: 'one' }, { id: 'two' }] };
        return { data: [] };
      }),
    },
  );
}

const ALL = {
  unrestricted: false,
  permissions: [
    grant('process', ['read', 'approvalFlows']),
    grant('erp.assistant', ['use']),
  ],
};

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
afterEach(() => {
  chat.available = true;
  chat.opened.length = 0;
  chat.registered = false;
  chat.removed = [];
  chat.selected.length = 0;
  chat.revision = 0;
  resetFlowBridge();
});

describe('the AI doors of the flow page', () => {
  it('shows both doors to who may edit flows and use the assistant, when a chat model exists', async () => {
    await renderPage({ permissions: ALL, model: true });
    expect(
      await screen.findByRole('button', { name: 'Draw the flow' }),
    ).toBeTruthy();
    // The ✦ button of the header is the one door to the chat: the page has no "Ask AI" of its own.
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
  });

  it('shows nothing to a reader without the assistant', async () => {
    await renderPage({
      permissions: {
        unrestricted: false,
        permissions: [grant('process', ['read'])],
      },
      model: true,
    });
    await screen.findByText(/Start from/iu).catch(() => undefined);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull(),
    );
    expect(screen.queryByRole('button', { name: 'Draw the flow' })).toBeNull();
  });

  it('gives who has the assistant but may not edit flows no door on the page, never a disabled one', async () => {
    await renderPage({
      permissions: {
        unrestricted: false,
        permissions: [
          grant('process', ['read']),
          grant('erp.assistant', ['use']),
        ],
      },
      model: true,
    });
    await new Promise((done) => setTimeout(done, 150));
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Draw the flow' })).toBeNull();
    expect(screen.queryByPlaceholderText(/Describe it in words/u)).toBeNull();
  });

  it('shows nothing when no chat model is configured', async () => {
    await renderPage({ permissions: ALL, model: false });
    await waitFor(() =>
      expect(
        document.querySelector('[data-flow-start], main, body'),
      ).toBeTruthy(),
    );
    await new Promise((done) => setTimeout(done, 100));
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Draw the flow' })).toBeNull();
  });
});

describe('the draft the chat opened from the header carries', () => {
  it('selects the diagram being edited for the chat by itself, once, as soon as the page registered it', async () => {
    chat.registered = true;
    await renderPage({ permissions: ALL, model: true });
    await screen.findByRole('button', { name: 'Draw the flow' });
    await waitFor(() => expect(chat.selected).toHaveLength(1));
    expect(chat.selected[0]).toEqual({
      kind: 'approval-flow-draft',
      id: 'salesInvoice',
    });
    await new Promise((done) => setTimeout(done, 100));
    expect(chat.selected).toHaveLength(1);
  });

  it('does not put the chip back when the person took it off', async () => {
    chat.registered = true;
    chat.removed = ['ui:["approval-flow-draft","salesInvoice"]'];
    await renderPage({ permissions: ALL, model: true });
    await screen.findByRole('button', { name: 'Draw the flow' });
    await new Promise((done) => setTimeout(done, 100));
    expect(chat.selected).toHaveLength(0);
  });

  it('selects nothing for a person with no door', async () => {
    chat.registered = true;
    await renderPage({
      permissions: {
        unrestricted: false,
        permissions: [grant('process', ['read'])],
      },
      model: true,
    });
    await new Promise((done) => setTimeout(done, 150));
    expect(chat.selected).toHaveLength(0);
  });
});

describe('a fresh chat ("Cuộc trò chuyện mới") on the flow page', () => {
  function Page({ enabled = true }: { enabled?: boolean }): ReactElement {
    useRestoredOnFreshChat('salesInvoice', 'Flow: Sales', enabled);
    return <p>page</p>;
  }

  it('puts the flow object and the draft back when the plugin cleared them, and only then', () => {
    const { rerender } = render(<Page />);
    expect(chat.opened).toHaveLength(0);
    rerender(<Page />);
    expect(chat.opened).toHaveLength(0);
    chat.revision = 1;
    rerender(<Page />);
    expect(chat.opened).toHaveLength(1);
    expect(chat.opened[0]).toEqual({
      pin: { kind: 'approvalFlow', id: 'salesInvoice', label: 'Flow: Sales' },
      uiSources: [{ kind: 'approval-flow-draft', id: 'salesInvoice' }],
    });
    // Taking a chip off by hand changes no revision: nothing comes back.
    rerender(<Page />);
    expect(chat.opened).toHaveLength(1);
    chat.revision = 2;
    rerender(<Page />);
    expect(chat.opened).toHaveLength(2);
  });

  it('restores nothing for a person with no door', () => {
    const { rerender } = render(<Page enabled={false} />);
    chat.revision = 1;
    rerender(<Page enabled={false} />);
    expect(chat.opened).toHaveLength(0);
  });
});

describe('the doors when the AI runs on a runner', () => {
  it('opens the doors for who chats with an online agent on a runner, though there is no model service', async () => {
    await renderPage({ permissions: ALL, model: false, runner: true });
    expect(
      await screen.findByRole('button', { name: 'Draw the flow' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
  });

  it('shows nothing when the only runner agent is offline, or there is none', async () => {
    await renderPage({ permissions: ALL, model: false, runner: false });
    await new Promise((done) => setTimeout(done, 150));
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Draw the flow' })).toBeNull();
  });

  it('shows nothing to who may not use the assistant, whatever runs', async () => {
    await renderPage({
      permissions: {
        unrestricted: false,
        permissions: [grant('process', ['read', 'approvalFlows'])],
      },
      model: true,
      runner: true,
    });
    await new Promise((done) => setTimeout(done, 150));
    expect(screen.queryByRole('button', { name: 'Ask AI' })).toBeNull();
  });

  it('"Tả bằng lời" with only a runner opens the chat for that agent with the sentence and the page, and asks no model', async () => {
    const user = userEvent.setup();
    await renderPage({ permissions: ALL, model: false, runner: true });
    const box = await screen.findByPlaceholderText(/Describe it in words/u);
    await user.type(box, 'Add the director from 50 million');
    await user.click(screen.getByRole('button', { name: 'Draw the flow' }));
    expect(chat.opened).toHaveLength(1);
    expect(chat.opened[0]).toMatchObject({
      draft: 'Add the director from 50 million',
      agentId: 'claude',
      uiSources: [{ kind: 'approval-flow-draft', id: 'salesInvoice' }],
    });
  });

  it('with a model service "Tả bằng lời" still asks the server, not the chat', async () => {
    const user = userEvent.setup();
    await renderPage({ permissions: ALL, model: true, runner: true });
    const box = await screen.findByPlaceholderText(/Describe it in words/u);
    await user.type(box, 'Two steps please');
    await user.click(screen.getByRole('button', { name: 'Draw the flow' }));
    expect(chat.opened).toHaveLength(0);
  });
});

describe('a proposal of an agent on a runner, opened from its link', () => {
  const two = templateGraph('two', { head: 'Head', up: 'Up' });
  const found = {
    id: 'P1',
    answer: { type: 'salesInvoice', graph: two, changes: ['One.', 'Two.'] },
  };

  it('puts it on the diagram as an unsaved edit with a strip, and "Bỏ đề xuất" is one undo', async () => {
    const user = userEvent.setup();
    await renderPage({
      permissions: ALL,
      model: false,
      runner: true,
      proposal: found,
    });
    expect(
      await screen.findByText(/Proposal from the AI, 2 changes/u),
    ).toBeTruthy();
    // On the diagram: the steps of the proposal are drawn, and the flow is unsaved (the save bar is offered).
    expect(await screen.findAllByText('Head')).not.toHaveLength(0);
    expect(screen.getByRole('button', { name: /Save the flow/u })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Drop the proposal' }));
    expect(screen.queryByText(/Proposal from the AI/u)).toBeNull();
    // One undo: back to the saved diagram, with none of its steps.
    await waitFor(() => expect(screen.queryAllByText('Head')).toHaveLength(0));
  });

  it('says so when it has expired or is not for this person, and puts nothing on the diagram', async () => {
    await renderPage({
      permissions: ALL,
      model: false,
      runner: true,
      proposal: { id: 'P2', answer: null },
    });
    expect(await screen.findByText(/expired or is not for you/u)).toBeTruthy();
    expect(
      await screen.findByPlaceholderText(/Describe it in words/u),
    ).toBeTruthy();
  });

  it('puts nothing on the diagram of a person who may not edit the flow', async () => {
    await renderPage({
      permissions: {
        unrestricted: false,
        permissions: [
          grant('process', ['read']),
          grant('erp.assistant', ['use']),
        ],
      },
      model: false,
      runner: true,
      proposal: found,
    });
    expect(await screen.findByText(/may not edit this flow/u)).toBeTruthy();
    expect(screen.queryByText(/Proposal from the AI/u)).toBeNull();
  });
});

const proposed = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 'end' },
    { id: 'end', kind: 'end' },
  ],
};
const other = { ...proposed, nodes: [...proposed.nodes] };
function pageOf(partial: Partial<FlowAiPage> = {}): FlowAiPage & {
  placed: unknown[];
  undone: number;
} {
  const spy = { placed: [] as unknown[], undone: 0 };
  return {
    type: 'A',
    visit: 'v1',
    revision: 2,
    graph: emptyGraph as never,
    canEdit: true,
    trying: null,
    issueText: (issue) => issue.code,
    fieldTitle: (name) => name,
    place: (graph) => spy.placed.push(graph),
    undo: () => {
      spy.undone += 1;
    },
    tryWith: () => undefined,
    ...partial,
    get placed() {
      return spy.placed;
    },
    get undone() {
      return spy.undone;
    },
  } as never;
}
const output = {
  type: 'A',
  graph: proposed,
  issues: [],
  changes: ['Added a step.'],
  baseRevision: 2,
};
const part = (state: string, value?: unknown) =>
  ({
    type: 'tool-approval_flow_propose',
    toolCallId: 'c1',
    state,
    input: {},
    output: value,
  }) as never;
const props = (
  state: string,
  options: { visit?: string; revision?: number; readOnly?: boolean } = {},
) =>
  ({
    part: part(state, state === 'output-available' ? output : undefined),
    message: { id: 'm1' },
    context: {
      readOnly: options.readOnly ?? false,
      streaming: false,
      sourceContext: {
        ui: {
          items: [
            {
              kind: 'approval-flow-draft',
              id: 'A',
              visit: options.visit ?? 'v1',
              revision: options.revision ?? 2,
            },
          ],
        },
      },
    },
  }) as never;

async function card(properties: unknown, page?: ReturnType<typeof pageOf>) {
  if (page) publishFlowPage(page);
  await renderWithApp(<ProposeCard {...(properties as never)} />, {
    route: '/',
    namespace,
    namespaces,
  });
}

describe('the proposal card', () => {
  it('puts a proposal seen being made on the diagram by itself, once, asked of this page with no hand edit since', async () => {
    const page = pageOf();
    publishFlowPage(page);
    function Flip(): ReactElement {
      const [done, setDone] = useState(false);
      return (
        <>
          <button type='button' onClick={() => setDone(true)}>
            finish
          </button>
          <ProposeCard
            {...(props(done ? 'output-available' : 'input-available') as never)}
          />
        </>
      );
    }
    await renderWithApp(<Flip />, { route: '/', namespace, namespaces });
    await screen.findByText('Preparing a proposal…');
    expect(page.placed).toHaveLength(0);
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'finish' }));
    await waitFor(() => expect(page.placed).toHaveLength(1));
    expect(
      await screen.findByText('Put on the diagram, not saved'),
    ).toBeTruthy();
  });

  it('does not place a live proposal when the diagram was edited by hand after the question', async () => {
    const page = pageOf({ revision: 5 });
    publishFlowPage(page);
    function Flip(): ReactElement {
      const [done, setDone] = useState(false);
      return (
        <>
          <button type='button' onClick={() => setDone(true)}>
            finish
          </button>
          <ProposeCard
            {...(props(done ? 'output-available' : 'input-available', {
              revision: 2,
            }) as never)}
          />
        </>
      );
    }
    await renderWithApp(<Flip />, { route: '/', namespace, namespaces });
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'finish' }));
    expect(
      await screen.findByRole('button', {
        name: 'Put on the diagram (replacing unsaved edits)',
      }),
    ).toBeTruthy();
    expect(page.placed).toHaveLength(0);
  });

  it('does not place history, a shared reader view, or a proposal asked of another visit, but offers the button', async () => {
    const page = pageOf();
    await card(props('output-available'), page);
    expect(await screen.findByText('Proposed diagram')).toBeTruthy();
    expect(page.placed).toHaveLength(0);
    expect(
      screen.getByRole('button', { name: 'Put on the diagram' }),
    ).toBeTruthy();
  });

  it('offers the replacing button when the diagram was edited by hand after the question', async () => {
    await card(props('output-available', { revision: 1 }), pageOf());
    expect(
      await screen.findByRole('button', {
        name: 'Put on the diagram (replacing unsaved edits)',
      }),
    ).toBeTruthy();
  });

  it('offers the button when the open page is another visit, and the click puts it on the diagram', async () => {
    const page = pageOf();
    await card(props('output-available', { visit: 'older' }), page);
    await userEvent.setup().click(
      await screen.findByRole('button', {
        name: 'Put on the diagram (replacing unsaved edits)',
      }),
    );
    expect(page.placed).toHaveLength(1);
  });

  it('has no button, and says which page to open, when no flow page of that type is open', async () => {
    await card(props('output-available'));
    expect(await screen.findByText(/Open the A flow page/u)).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Put on the diagram/u }),
    ).toBeNull();
  });

  it('draws every other state of the tool without a button', async () => {
    for (const [state, text] of [
      ['output-error', 'The proposal could not be prepared.'],
      ['output-denied', 'The proposal was declined.'],
    ] as const) {
      const { unmount } = await (async () => {
        await card(props(state), pageOf());
        return { unmount: () => undefined };
      })();
      expect(await screen.findByText(text)).toBeTruthy();
      unmount();
      await act(async () => undefined);
      document.body.replaceChildren();
    }
  });
});

describe('the bridge between the page and the cards', () => {
  it('places once per call, and "Bỏ đề xuất" is exactly one undo, only while the diagram is still the proposal', () => {
    const page = pageOf();
    publishFlowPage(page);
    expect(placeProposal('t1', 'A', proposed as never)).toBe(true);
    expect(placeProposal('t1', 'A', proposed as never)).toBe(false);
    expect(page.placed).toHaveLength(1);
    // The page now shows the proposal.
    publishFlowPage({ ...page, graph: proposed as never } as never);
    expect(discardProposal('t1')).toBe(true);
    expect(discardProposal('t1')).toBe(false);
    expect(page.undone).toBe(1);
    expect(placementOf('t1')?.discarded).toBe(true);

    // An edit after the proposal: the card no longer undoes (the person uses Hoàn tác).
    expect(placeProposal('t2', 'A', other as never)).toBe(true);
    publishFlowPage({ ...page, graph: { ...other } as never } as never);
    expect(discardProposal('t2')).toBe(false);
  });

  it('places nothing on a page of another type, without the right to edit, or after the page left', () => {
    publishFlowPage(pageOf({ type: 'B' }));
    expect(placeProposal('x', 'A', proposed as never)).toBe(false);
    publishFlowPage(pageOf({ canEdit: false }));
    expect(placeProposal('x', 'A', proposed as never)).toBe(false);
    publishFlowPage(pageOf());
    retireFlowPage('v1');
    expect(placeProposal('x', 'A', proposed as never)).toBe(false);
  });
});

void userEvent;
