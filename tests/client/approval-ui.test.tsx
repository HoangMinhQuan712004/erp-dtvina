// The approval screens (docs/design/approval.md, "Giao diện: chi tiết"): the decision bar's calls, the reject dialog's
// required reason, the progress block's levels and groups, the flow editor's checks and sentences, and the Inbox's
// selection parameter. The pages read real application locales; the API answers through the test fixture.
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
import { describe, expect, it, vi } from 'vitest';

import { ApprovalRounds } from '../../client/components/approval/approval-progress.js';
import { ApprovalDecisionBar } from '../../client/components/approval/decision-bar.js';
import type {
  ProgressRound,
  TaskDetail,
} from '../../client/components/approval/model.js';
import enUS from '../../client/locales/en-US.js';
import { CollectionDetail } from '../../client/pages/approval/inbox.js';
import { readSelection } from '../../client/pages/approval/inbox-model.js';
import {
  conditionSentence,
  draftProblems,
  groupSentence,
  move,
  newLevel,
  toDefinition,
  type FlowNames,
} from '../../client/pages/settings/process/flow-model.js';

const namespace = '@nocobase/approval-ui-test';
const namespaces = {
  [namespace]: { 'en-US': async () => ({ default: enUS }) },
};
const services = (app: ClientApplication) =>
  app.container.instance(
    authorizationClientToken,
    new AuthorizationClient(app.container.resolve(apiClientToken)),
  );

const task = (overrides: Partial<TaskDetail> = {}): TaskDetail => ({
  taskId: 't1',
  runId: 'r1',
  type: 'purchaseOrder',
  typeTitle: 'recordKind.role',
  round: 1,
  submitter: { id: 'u1', name: 'Lan' },
  submittedAt: '2026-11-21T03:00:00.000Z',
  delegatedFrom: null,
  addedBy: null,
  decidedAt: null,
  recordId: 'd1',
  number: 'PO-1',
  kind: 'original',
  status: 'pending',
  comment: null,
  dueAt: null,
  level: {
    index: 1,
    title: 'Finance',
    returnTo: 'choose',
    allowAdd: true,
    allowTransfer: true,
  },
  actions: {
    approve: true,
    reject: true,
    answer: false,
    consult: true,
    addAfter: true,
    addWith: true,
    transfer: true,
  },
  returnTargets: [{ index: 0, title: 'Head of unit' }],
  document: { amount: 1200 },
  fields: [{ name: 'amount', type: 'decimal', title: 'Amount' }],
  ...overrides,
});

function renderBar(
  detail: TaskDetail,
  api: (call: ApiCall) => unknown,
  onDecided = vi.fn(),
  compact = false,
) {
  return renderWithApp(
    <Routes>
      <Route
        path='/'
        element={
          <ApprovalDecisionBar
            task={detail}
            onDecided={onDecided}
            sticky={!compact}
            variant={compact ? 'compact' : 'block'}
          />
        }
      />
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

describe('approval decision bar', () => {
  it('approves with the comment written in the bar', async () => {
    const calls: ApiCall[] = [];
    const onDecided = vi.fn();
    await renderBar(
      task(),
      (call) => {
        calls.push(call);
        return { data: { ok: true } };
      },
      onDecided,
    );
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Comment' }),
      'Fine by me',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onDecided).toHaveBeenCalled());
    expect(calls).toContainEqual(
      expect.objectContaining({
        method: 'POST',
        path: 'approvals/tasks/t1/approve',
        json: { comment: 'Fine by me' },
      }),
    );
  });

  it('asks for a reason before rejecting, and sends it back where the approver chose', async () => {
    const calls: ApiCall[] = [];
    await renderBar(task(), (call) => {
      calls.push(call);
      return { data: { ok: true } };
    });
    await userEvent.click(screen.getByRole('button', { name: 'Send back' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Send back to Lan' }),
    );
    expect(await within(dialog).findByText('Give a reason.')).toBeTruthy();
    expect(calls.some((call) => call.path.endsWith('/reject'))).toBe(false);
    await userEvent.type(
      within(dialog).getByRole('textbox', { name: 'Reason' }),
      'Price too high',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Send back to Lan' }),
    );
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          method: 'POST',
          path: 'approvals/tasks/t1/reject',
          json: expect.objectContaining({
            reason: 'Price too high',
            returnTo: 'submitter',
          }),
        }),
      ),
    );
  });

  it('asks for the comment in a dialog in the compact header bar', async () => {
    const calls: ApiCall[] = [];
    const onDecided = vi.fn();
    await renderBar(
      task(),
      (call) => {
        calls.push(call);
        return { data: { ok: true } };
      },
      onDecided,
      true,
    );
    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    expect(calls.some((call) => call.path.endsWith('/approve'))).toBe(false);
    await userEvent.type(
      within(dialog).getByRole('textbox', { name: 'Comment' }),
      'OK',
    );
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Approve' }),
    );
    await waitFor(() => expect(onDecided).toHaveBeenCalled());
    expect(calls).toContainEqual(
      expect.objectContaining({
        path: 'approvals/tasks/t1/approve',
        json: { comment: 'OK' },
      }),
    );
  });

  it('offers agree and disagree, not approve, on a consultation', async () => {
    await renderBar(
      task({
        kind: 'consult',
        actions: {
          approve: false,
          reject: false,
          answer: true,
          consult: false,
          addAfter: false,
          addWith: false,
          transfer: false,
        },
      }),
      () => ({ data: { ok: true } }),
    );
    expect(screen.getByRole('button', { name: 'Agree' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Disagree' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });
});

describe('approval progress', () => {
  const round: ProgressRound = {
    runId: 'r1',
    round: 1,
    flowTitle: 'Large purchases',
    flowVersion: 2,
    status: 'running',
    submitter: { id: 'u1', name: 'Lan' },
    submittedAt: '2026-11-21T03:00:00.000Z',
    endedAt: null,
    currentLevel: 1,
    levels: [
      {
        index: 0,
        key: 'L1',
        title: 'Head of unit',
        status: 'passed',
        skipReason: null,
        pass: 1,
        groups: [
          {
            index: 0,
            title: null,
            mode: 'one',
            quorum: null,
            status: 'passed',
            members: [{ id: 'u2', name: 'Minh' }],
          },
        ],
        tasks: [
          {
            taskId: 'a',
            pass: 1,
            assignee: { id: 'u2', name: 'Minh' },
            kind: 'original',
            parentId: null,
            addedBy: null,
            delegatedFrom: null,
            status: 'approved',
            auto: null,
            comment: 'OK',
            dueAt: null,
            decidedAt: '2026-11-21T04:00:00.000Z',
            createdAt: '2026-11-21T03:00:00.000Z',
          },
        ],
      },
      {
        index: 1,
        key: 'L2',
        title: 'Finance',
        status: 'active',
        skipReason: null,
        pass: 1,
        groups: [
          {
            index: 0,
            title: null,
            mode: 'quorum',
            quorum: 2,
            status: 'open',
            members: [
              { id: 'u3', name: 'Hoa' },
              { id: 'u4', name: 'Nam' },
              { id: 'u5', name: 'Thu' },
            ],
          },
        ],
        tasks: [],
      },
      {
        index: 2,
        key: 'L3',
        title: 'Director',
        status: 'skipped',
        skipReason: 'condition',
        pass: 0,
        groups: [],
        tasks: [],
      },
    ],
  };

  it('shows each level with its status, its decision mode and the comments', async () => {
    await renderWithApp(<ApprovalRounds rounds={[round]} />, {
      route: '/',
      namespace,
      namespaces,
      services,
      fetch: answerApi(() => ({
        data: { unrestricted: true, permissions: [] },
      })),
    });
    expect(screen.getByText('Head of unit')).toBeTruthy();
    expect(screen.getByText('Finance')).toBeTruthy();
    expect(screen.getByText('OK')).toBeTruthy();
    expect(screen.getByText('2 of 3')).toBeTruthy();
    expect(
      screen.getByText('Skipped: its conditions did not hold.'),
    ).toBeTruthy();
    expect(screen.getByText('Flow Large purchases, version 2')).toBeTruthy();
  });
});

describe('approval flow editor model', () => {
  const t = (key: string, options?: Record<string, unknown>) =>
    `${key}${options ? JSON.stringify(options) : ''}`;
  const names: FlowNames = {
    user: (id) => ({ u1: 'Lan' })[id],
    unit: (id) => ({ d1: 'Sales' })[id],
    role: (key) => key,
  };
  const fields = [
    { name: 'amount', kind: 'decimal', title: 'Amount' },
    { name: 'unitId', kind: 'string', ref: 'unit' as const, title: 'Unit' },
  ];

  it('finds what the server would refuse before saving', () => {
    const level = newLevel(0, '');
    const problems = draftProblems(
      {
        title: ' ',
        definition: {
          conditions: [{ field: 'amount', op: 'gt', value: '' }],
          levels: [
            {
              ...level,
              remindAfterHours: 48,
              dueAfterHours: 24,
              groups: [
                {
                  sources: [{ kind: 'user', userIds: [] }],
                  mode: 'quorum',
                  whenEmpty: 'skip',
                },
              ],
            },
          ],
        },
      },
      false,
    );
    expect(Object.keys(problems).sort()).toEqual(
      [
        'conditions.0.value',
        'levels.0.groups.0.quorum',
        'levels.0.groups.0.sources.0.userIds',
        'levels.0.remindAfterHours',
        'levels.0.title',
        'title',
      ].sort(),
    );
  });

  it('reads conditions and groups as sentences with names, not ids', () => {
    expect(
      conditionSentence(
        { field: 'unitId', op: 'within', value: 'd1' },
        fields,
        t,
        names,
        'en-US',
      ),
    ).toContain('"value":"Sales"');
    expect(
      groupSentence(
        {
          sources: [{ kind: 'user', userIds: ['u1'] }],
          mode: 'quorum',
          quorum: 2,
          whenEmpty: 'skip',
        },
        fields,
        t,
        names,
      ),
    ).toContain('Lan');
  });

  it('saves only what the server reads and moves levels with buttons', () => {
    const definition = toDefinition({
      conditions: [],
      levels: [
        {
          ...newLevel(0, 'A'),
          groups: [
            {
              title: ' ',
              sources: [{ kind: 'head', level: 1 }],
              mode: 'one',
              quorum: 3,
              whenEmpty: 'skip',
            },
          ],
        },
      ],
    });
    expect(definition.levels[0]!.groups[0]).toEqual({
      sources: [{ kind: 'head', level: 1 }],
      mode: 'one',
      whenEmpty: 'skip',
    });
    expect(move(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(move(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });
});

describe('approval inbox selection', () => {
  it('reads the task and round links of the notices', () => {
    expect(readSelection('task:t1')).toEqual({ kind: 'task', taskId: 't1' });
    expect(readSelection('run:purchaseOrder:d1:r1')).toEqual({
      kind: 'run',
      type: 'purchaseOrder',
      recordId: 'd1',
      runId: 'r1',
    });
    expect(readSelection('run:only-two:parts')).toBeNull();
    expect(readSelection(null)).toBeNull();
  });
});

describe('approval inbox round detail', () => {
  it('names the document of a round I sent, which the progress endpoint does not carry', async () => {
    const calls: ApiCall[] = [];
    await renderWithApp(
      <CollectionDetail id='run:purchaseOrder:d1:r1' onBack={vi.fn()} />,
      {
        route: '/',
        namespace,
        namespaces,
        services,
        fetch: answerApi((call) => {
          calls.push(call);
          if (call.path === 'authorization/permissions')
            return { data: { unrestricted: true, permissions: [] } };
          if (call.path === 'approvals/tasks')
            return {
              data: {
                items: [
                  {
                    runId: 'r1',
                    status: 'running',
                    type: 'purchaseOrder',
                    // Any application key: the server sends the type's title key.
                    typeTitle: 'approval.inbox.title',
                    recordId: 'd1',
                    number: 'PO-7',
                    round: 2,
                    level: { index: 0, title: 'Finance' },
                    flowTitle: 'Large purchases',
                    submittedAt: '2026-11-21T03:00:00.000Z',
                    endedAt: null,
                  },
                ],
                nextCursor: null,
              },
            };
          return { data: [] };
        }),
      },
    );
    expect(
      await screen.findByRole('heading', {
        name: `${enUS.approval.inbox.title} PO-7`,
      }),
    ).toBeInTheDocument();
    expect(calls).toContainEqual(
      expect.objectContaining({
        path: 'approvals/tasks',
        query: { view: 'submitted', type: 'purchaseOrder', limit: '50' },
      }),
    );
  });
});
