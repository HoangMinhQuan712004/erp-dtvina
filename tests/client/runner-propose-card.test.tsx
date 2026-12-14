// The card of `erp2 approval propose` of an agent on a runner (client/agents/bash-card.tsx): it is the proposal card of the
// application's own agent, so a proposal seen being made goes on the open diagram by itself, once, under the same rules.
import { answerApi, renderWithApp } from '@nocobase/app-testing/client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const messages = vi.hoisted(() => ({ items: [] as unknown[] }));
vi.mock('@nocobase/app-plugin-agents/client/chat', async (original) => ({
  ...(await original<object>()),
  useChatPanel: () => ({ conversationId: 'c1', closeChat: vi.fn() }),
  useConversationMessages: () => ({ items: messages.items }),
}));

import {
  publishFlowPage,
  resetFlowBridge,
  type FlowAiPage,
} from '../../client/agents/approval-bridge.js';
import { BashCard } from '../../client/agents/bash-card.js';
import {
  parseCommand,
  proposalRefOf,
} from '../../client/agents/bash-command.js';
import enUS from '../../client/locales/en-US.js';

const namespace = '@nocobase/runner-propose-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};

const emptyGraph = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 'end' },
    { id: 'end', kind: 'end' },
  ],
};
const proposed = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 'a' },
    {
      id: 'a',
      kind: 'step',
      title: 'Head',
      who: [{ kind: 'role', role: 'head' }],
      next: 'end',
    },
    { id: 'end', kind: 'end' },
  ],
};

const asked: string[] = [];
const fetch = answerApi((call) => {
  if (call.path.startsWith('ai/approval/proposals/')) {
    asked.push(`${call.path}?type=${String(call.query?.type)}`);
    if (call.path.endsWith('/GONE')) throw new Error('not found');
    return {
      data: {
        type: 'A',
        graph: proposed,
        issues: [],
        changes: ['Added Head.'],
      },
    };
  }
  return { data: [] };
});

function pageOf(partial: Partial<FlowAiPage> = {}): FlowAiPage & {
  placed: unknown[];
} {
  const spy = { placed: [] as unknown[] };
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
    undo: () => undefined,
    tryWith: () => undefined,
    ...partial,
    get placed() {
      return spy.placed;
    },
  } as never;
}

const COMMAND = 'erp2 approval propose --file de-xuat.json --json';
const result = (id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ data: { proposalId: id, path: '/x', errors: 0, ...extra } });

const props = (
  state: string,
  options: {
    output?: unknown;
    visit?: string;
    revision?: number;
    readOnly?: boolean;
    errorText?: string;
  } = {},
) =>
  ({
    toolName: 'Bash',
    part: {
      type: 'dynamic-tool',
      toolName: 'Bash',
      toolCallId: 'c1',
      state,
      input: { command: COMMAND },
      output: state === 'output-available' ? options.output : undefined,
      errorText: options.errorText,
    },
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

afterEach(() => {
  resetFlowBridge();
  asked.length = 0;
  messages.items = [];
});

async function live(
  page: ReturnType<typeof pageOf>,
  options: Parameters<typeof props>[1] = {},
): Promise<void> {
  publishFlowPage(page);
  function Flip(): ReactElement {
    const [done, setDone] = useState(false);
    return (
      <>
        <button type='button' onClick={() => setDone(true)}>
          finish
        </button>
        <BashCard
          {...(props(done ? 'output-available' : 'input-available', {
            output: result('P1'),
            ...options,
          }) as never)}
        />
      </>
    );
  }
  await renderWithApp(<Flip />, {
    route: '/',
    namespace,
    namespaces,
    fetch,
  });
  await userEvent
    .setup()
    .click(await screen.findByRole('button', { name: 'finish' }));
}

describe('the proposal card of an agent on a runner', () => {
  it('reads the proposal id from the output, whole or wrapped, or from text around it', () => {
    expect(proposalRefOf(result('P1', { type: 'A' }))).toEqual({
      id: 'P1',
      type: 'A',
    });
    expect(
      proposalRefOf(JSON.stringify({ proposalId: 'P2', type: 'B' })),
    ).toEqual({
      id: 'P2',
      type: 'B',
    });
    expect(
      proposalRefOf('log line\n{"proposalId": "P3", "x": 1} trailing'),
    ).toEqual({
      id: 'P3',
    });
    expect(proposalRefOf('{"data":[]}')).toBeNull();
    expect(proposalRefOf(undefined)).toBeNull();
  });

  it('takes the last erp2 approval command of a script, and never one inside a heredoc', () => {
    expect(
      parseCommand(
        `cat > a.json <<'EOF'\n{"x":"erp2 approval flow z"}\nEOF\nerp2 approval propose --file a.json --json`,
      ).kind,
    ).toBe('propose');
    expect(
      parseCommand('erp2 approval flow A && erp2 approval status A PI-1').kind,
    ).toBe('status');
    expect(parseCommand('echo hi; erp2 approval types').kind).toBe('types');
    expect(parseCommand('cat a | erp2 approval types').kind).toBe('other');
    expect(parseCommand(`cat > a <<EOF\nerp2 approval propose\nEOF`).kind).toBe(
      'other',
    );
    expect(
      proposalRefOf(
        '{"ok":true,"command":"approval propose","result":{"data":{"proposalId":"Q","type":"B"}}}',
      ),
    ).toEqual({ id: 'Q', type: 'B' });
  });

  it('puts a proposal seen being made on the open diagram by itself, once, with the same card as the native agent', async () => {
    const page = pageOf();
    await live(page);
    await waitFor(() => expect(page.placed).toHaveLength(1));
    expect(page.placed[0]).toEqual(proposed);
    expect(
      await screen.findByText('Put on the diagram, not saved'),
    ).toBeTruthy();
    expect(screen.getByText('Added Head.')).toBeTruthy();
    // The command that made it stays one click away.
    expect(screen.getByRole('button', { name: 'Show command' })).toBeTruthy();
    // Read from the stored proposal, for the type of the page open (the output named none).
    expect(asked).toEqual(['ai/approval/proposals/P1?type=A']);
    await new Promise((done) => setTimeout(done, 100));
    expect(page.placed).toHaveLength(1);
  });

  it('places nothing of history (a command finished when the card was first drawn) but offers the button', async () => {
    const page = pageOf();
    publishFlowPage(page);
    await renderWithApp(
      <BashCard
        {...(props('output-available', { output: result('P1') }) as never)}
      />,
      { route: '/', namespace, namespaces, fetch },
    );
    expect(
      await screen.findByRole('button', { name: 'Put on the diagram' }),
    ).toBeTruthy();
    expect(page.placed).toHaveLength(0);
  });

  it('places nothing for a shared reader view', async () => {
    const page = pageOf();
    await live(page, { readOnly: true });
    expect(
      await screen.findByRole('button', { name: 'Put on the diagram' }),
    ).toBeTruthy();
    expect(page.placed).toHaveLength(0);
  });

  it('offers the replacing button after a hand edit since the question', async () => {
    const page = pageOf({ revision: 5 });
    await live(page);
    expect(
      await screen.findByRole('button', {
        name: 'Put on the diagram (replacing unsaved edits)',
      }),
    ).toBeTruthy();
    expect(page.placed).toHaveLength(0);
  });

  it('reads a script that writes the file and runs the command in one go, with the CLI envelope as output', async () => {
    const command = `cat > de-xuat.json <<'EOF'\n{"note":"erp2 approval flow x","type":"A"}\nEOF\nerp2 approval propose --file de-xuat.json --json`;
    const envelope = JSON.stringify({
      schemaVersion: 1,
      ok: true,
      command: 'approval propose',
      status: 'success',
      result: {
        data: { proposalId: 'P1', path: '/main/x', type: 'A', changes: ['x'] },
      },
    });
    const page = pageOf();
    publishFlowPage(page);
    function Flip(): ReactElement {
      const [done, setDone] = useState(false);
      const base = props(done ? 'output-available' : 'input-available', {
        output: envelope,
      }) as { part: Record<string, unknown> };
      return (
        <>
          <button type='button' onClick={() => setDone(true)}>
            finish
          </button>
          <BashCard
            {...({
              ...base,
              part: {
                ...base.part,
                input: { command, description: 'Gửi đề xuất luồng' },
              },
            } as never)}
          />
        </>
      );
    }
    await renderWithApp(<Flip />, { route: '/', namespace, namespaces, fetch });
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'finish' }));
    await waitFor(() => expect(page.placed).toHaveLength(1));
    expect(
      await screen.findByText('Put on the diagram, not saved'),
    ).toBeTruthy();
  });

  it('reads the question from the user message before it when the plugin linked none, and places by itself', async () => {
    const page = pageOf();
    messages.items = [
      {
        id: 'u1',
        role: 'user',
        metadata: {
          context: {
            ui: {
              items: [
                {
                  kind: 'approval-flow-draft',
                  id: 'A',
                  visit: 'v1',
                  revision: 2,
                },
              ],
            },
          },
        },
      },
      { id: 'm1', role: 'assistant', metadata: {} },
    ];
    const base = props('output-available', { output: result('P1') }) as {
      context: Record<string, unknown>;
    };
    base.context.sourceContext = null;
    publishFlowPage(page);
    function Flip(): ReactElement {
      const [done, setDone] = useState(false);
      const current = props(done ? 'output-available' : 'input-available', {
        output: result('P1'),
      }) as { context: Record<string, unknown> };
      current.context.sourceContext = null;
      return (
        <>
          <button type='button' onClick={() => setDone(true)}>
            finish
          </button>
          <BashCard {...(current as never)} />
        </>
      );
    }
    await renderWithApp(<Flip />, { route: '/', namespace, namespaces, fetch });
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'finish' }));
    await waitFor(() => expect(page.placed).toHaveLength(1));
  });

  it('offers a one-click button when it cannot place by itself, and puts the proposal on the diagram', async () => {
    const page = pageOf({ visit: 'v2' });
    await live(page);
    const button = await screen.findByRole('button', {
      name: 'Put on the diagram (replacing unsaved edits)',
    });
    expect(page.placed).toHaveLength(0);
    await userEvent.setup().click(button);
    expect(page.placed).toHaveLength(1);
  });

  it('with no flow page of that type open, has no button and says which page to open', async () => {
    publishFlowPage(pageOf({ type: 'B' }));
    await live(pageOf({ type: 'B' }), {
      output: result('P1', { type: 'A' }),
    });
    expect(await screen.findByText(/Open the A flow page/u)).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: /Put on the diagram/u }),
    ).toBeNull();
  });

  it('uses the type the output names over the page open', async () => {
    const page = pageOf({ type: 'A' });
    await live(page, { output: result('P1', { type: 'A' }) });
    await waitFor(() => expect(page.placed).toHaveLength(1));
    expect(asked).toEqual(['ai/approval/proposals/P1?type=A']);
  });

  it('keeps the plain line when the proposal cannot be read any more', async () => {
    publishFlowPage(pageOf());
    await renderWithApp(
      <BashCard
        {...(props('output-available', { output: result('GONE') }) as never)}
      />,
      { route: '/', namespace, namespaces, fetch },
    );
    expect(await screen.findByText('Drafted a flow proposal')).toBeTruthy();
  });

  it('says "Command failed" for a failing propose command', async () => {
    publishFlowPage(pageOf());
    await renderWithApp(
      <BashCard
        {...(props('output-error', {
          errorText: 'Exit code 1\nboom',
        }) as never)}
      />,
      { route: '/', namespace, namespaces, fetch },
    );
    expect(await screen.findByText(/Command failed/u)).toBeTruthy();
    expect(asked).toHaveLength(0);
  });
});
