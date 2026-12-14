// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { agentsToken } from '@nocobase/app-plugin-agents/server/tokens';
import type { OnlineAgentToolContext } from '@nocobase/app-plugin-agents/server/online-agent';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { expect } from 'vitest';
import { z } from 'zod';

import { REPORT_ACCESS } from '../../server/accounting/reports/shared.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { runnerReportInstructions } from '../../server/agents/report-guide.js';
import { REPORT_SCOPE } from '../../server/agents/reports-provider.js';
import {
  AI_MAX_DAYS,
  AI_MAX_ROWS,
  AI_REPORT_ACTION,
  AI_REPORTS,
} from '../../server/ai-reports/catalog.js';
import { AI_REPORT_WORDS } from '../../server/ai-reports/catalog-words.js';
import { cutLists, type AiReportCut } from '../../server/ai-reports/service.js';
import { CLI_ACTIONS } from '../../server/providers/cli-action-gate.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * The accounting reports an AI assistant reads (`.agents/rules/agents.md`, "AI đọc dữ liệu"): the command line (`erp2 report …`,
 * routes under `/api/ai/reports`) and the chat tools answer with the figures of the screens, only to a person who may view the
 * reports, cut to 200 rows, with an audit row. A small ledger with known figures; the viewer holds only `accounting.reports` view.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
const PASSWORD = 'Member-test-123!';
const YEAR = Number(
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
    .format(new Date())
    .slice(0, 4),
);
const at = (month: string, dayOfMonth: string) =>
  `${YEAR}-${month}-${dayOfMonth}`;

type Session = Awaited<ReturnType<typeof signIn>>;
interface Row {
  [key: string]: unknown;
}
const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
async function call(
  session: Pick<Session, 'fetch'>,
  url: string,
  init?: Parameters<Session['fetch']>[1],
) {
  const response = await session.fetch(url, init);
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as {
      data?: any;
      error?: { reason: string };
    },
  };
}
const ok = async (
  session: Session,
  url: string,
  init?: Parameters<Session['fetch']>[1],
) => {
  const reply = await call(session, url, init);
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return reply.body.data;
};

interface World {
  admin: Session;
  viewer: Session;
  viewerId: string;
  stranger: Session;
  strangerId: string;
}
let built: Promise<World> | undefined;
const create = async (
  admin: Session,
  type: string,
  values: Row,
  extra: Row = {},
) => {
  const reply = await call(
    admin,
    `/documents/${type}/records`,
    send({ values, ...withItemCode(type, extra) }),
  );
  if (reply.status !== 201)
    throw new Error(
      `${type}: ${reply.status} ${JSON.stringify(reply.body.error)}`,
    );
  return reply.body.data.id as string;
};
const step = async (admin: Session, type: string, id: string, name: string) => {
  const reply = await call(
    admin,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send({}),
  );
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
};

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'mini' })))
        .status,
    ).toBe(200);
    await create(admin, 'fiscalYear', {
      name: String(YEAR),
      yearStartDate: `${YEAR}-01-01`,
      yearEndDate: `${YEAR}-12-31`,
    });
    const customer = await create(admin, 'customer', { name: 'Khách A' });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const item = await create(admin, 'item', {
      name: `Bút ${mark}`,
      uom,
      itemGroup,
    });
    for (const [date, rate] of [
      [at('02', '10'), 2_000_000],
      [at('04', '20'), 300_000],
    ] as const) {
      const id = await create(
        admin,
        'salesInvoice',
        { customer, postingDate: date, dueDate: at('06', '30') },
        { lines: { items: [{ values: { itemCode: item, qty: 1, rate } }] } },
      );
      await step(admin, 'salesInvoice', id, 'submit');
    }
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'aiReportViewer',
      grants: [
        {
          resource: { type: 'settings', id: 'accounting.reports' },
          actions: [{ action: 'view' }],
        },
      ] as never,
    });
    const person = async (name: string, roles: string[]) => {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      const { data } = (await response.json()) as { data: { id: string } };
      for (const role of roles)
        await authz.permissionSets.assign({
          permissionSet: role,
          subject: { type: 'user', id: data.id },
        });
      return {
        id: data.id,
        session: await signIn(testApp, { username, password: PASSWORD }),
      };
    };
    const viewer = await person('viewer', ['aiReportViewer']);
    const stranger = await person('stranger', []);
    return {
      admin,
      viewer: viewer.session,
      viewerId: viewer.id,
      stranger: stranger.session,
      strangerId: stranger.id,
    };
  })();
  return built;
}

const AI = '/ai/reports';
const YEAR_RANGE = { from: at('01', '01'), to: at('12', '31') };

const manifestOf = async (
  session: Session,
): Promise<{ offered: string[]; withheld: string[] }> => {
  const reply = await call(session, '/cli/manifest');
  expect(reply.status).toBe(200);
  const body = reply.body.data as {
    commands: { id: string }[];
    withheld: { id: string }[];
  };
  return {
    offered: body.commands.map((command) => command.id),
    withheld: body.withheld.map((command) => command.id),
  };
};

test('every report has its words, its tool, a distinct key, and a tool schema a model can read', () => {
  expect(new Set(AI_REPORTS.map((entry) => entry.key)).size).toBe(
    AI_REPORTS.length,
  );
  expect(new Set(AI_REPORTS.map((entry) => entry.tool)).size).toBe(
    AI_REPORTS.length,
  );
  for (const entry of AI_REPORTS) {
    expect(AI_REPORT_WORDS[entry.key]).toBeDefined();
    expect(entry.tool).toMatch(/^accounting_[a-z0-9_]+$/u);
    // A schema with a transform cannot be written as JSON Schema, which the model needs.
    expect(() => z.toJSONSchema(entry.input, { io: 'input' })).not.toThrow();
  }
  expect(Object.keys(AI_REPORT_WORDS).sort()).toEqual(
    AI_REPORTS.map((entry) => entry.key).sort(),
  );
});

test('the gate checks the very permission the report screens check', () => {
  expect(CLI_ACTIONS[AI_REPORT_ACTION]).toEqual({
    resource: { type: 'settings', id: REPORT_ACCESS.id },
    action: 'view',
  });
});

test('a list longer than 200 rows is cut, says so, and keeps the biggest rows of what it dropped', () => {
  const rows = Array.from({ length: 450 }, (_, index) => ({
    id: index,
    debit: index === 300 ? 9_999 : index,
  }));
  const cuts: AiReportCut[] = [];
  const out = cutLists(
    { summary: { total: 1 }, rows: { lines: rows }, small: [1, 2] },
    cuts,
  ) as { summary: unknown; rows: { lines: unknown[] }; small: number[] };
  expect(out.rows.lines).toHaveLength(AI_MAX_ROWS);
  expect(out.small).toEqual([1, 2]);
  expect(out.summary).toEqual({ total: 1 });
  expect(cuts).toHaveLength(1);
  expect(cuts[0]).toMatchObject({
    path: 'rows.lines',
    shown: AI_MAX_ROWS,
    total: 450,
  });
  expect((cuts[0]!.largest![0] as { id: number }).id).toBe(300);
});

test('the command line: signed out 401, no permission 403, the viewer reads the same figures as the screen, each read is audited', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const anonymous = await request(`${AI}/trial-balance`, { method: 'POST' });
  expect(anonymous.status).toBe(401);

  const denied = await call(w.stranger, `${AI}/trial-balance`, send({}));
  expect(denied.status).toBe(403);
  expect(denied.body.error?.reason).toBe('ACCOUNTING_REPORTS_FORBIDDEN');

  // Trial balance: the answer's data is the screen's.
  const filters = { ...YEAR_RANGE, showZeroValues: false };
  const asked = await ok(w.viewer, `${AI}/trial-balance`, send(filters));
  const screen = await ok(
    w.viewer,
    `/accounting/reports/trialBalance?${new URLSearchParams({ ...YEAR_RANGE, showZeroValues: 'false' })}`,
  );
  expect(asked.data).toEqual(screen);
  expect(asked.source).toContain('Cân đối phát sinh');
  expect(asked.truncated).toBe(false);

  // General ledger: the same summary and lines.
  const ledger = await ok(w.viewer, `${AI}/general-ledger`, send(YEAR_RANGE));
  const ledgerScreen = await ok(
    w.viewer,
    `/accounting/reports/generalLedger?${new URLSearchParams(YEAR_RANGE)}`,
  );
  expect(ledger.data.summary).toEqual(ledgerScreen.summary);
  expect(ledger.data.rows).toEqual(ledgerScreen.rows);
  expect(ledger.data.rows.length).toBeGreaterThan(0);

  // A statement through the run service, as the screen's route.
  const sheet = await ok(w.viewer, `${AI}/balance-sheet`, send({}));
  const sheetScreen = await ok(
    w.viewer,
    '/accounting/financial/balanceSheet',
    send({}),
  );
  expect(sheet.data).toEqual(sheetScreen);

  // Ageing summary totals.
  const aging = await ok(
    w.viewer,
    `${AI}/aging`,
    send({ accountType: 'receivable', reportDate: at('05', '31') }),
  );
  const agingScreen = await ok(
    w.viewer,
    `/accounting/reports/aging?${new URLSearchParams({ accountType: 'receivable', reportDate: at('05', '31'), mode: 'summary' })}`,
  );
  expect(aging.data.totals).toEqual(agingScreen.totals);

  // A period longer than a year is refused with its reason; so is a bad input.
  const long = await call(
    w.viewer,
    `${AI}/general-ledger`,
    send({ from: `${YEAR - 1}-01-01`, to: `${YEAR}-12-31` }),
  );
  expect(long.status).toBe(400);
  expect(long.body.error?.reason).toBe('AI_REPORT_RANGE_TOO_LONG');
  expect(AI_MAX_DAYS).toBe(366);
  expect(
    (await call(w.viewer, `${AI}/general-ledger`, send({ from: 'x', to: 'y' })))
      .status,
  ).toBe(400);

  // Every read and the refusal left an audit row of this action.
  const rows = await app.container
    .resolve(databaseManagerToken)
    .connection()
    .query.selectFrom('auditEvents')
    .select(['action', 'result', 'objectId'])
    .where('action', '=', 'accounting.aiReportRead')
    .execute<{ action: string; result: string; objectId: string }>();
  expect(
    rows.some(
      (row) => row.result === 'denied' && row.objectId === 'trial-balance',
    ),
  ).toBe(true);
  for (const key of [
    'trial-balance',
    'general-ledger',
    'balance-sheet',
    'aging',
  ])
    expect(
      rows.some((row) => row.result === 'success' && row.objectId === key),
    ).toBe(true);
});

test('a scoped credential, as a run on a runner calls with, reads a report its scope holds; the screens still refuse it', async ({
  app,
  testApp,
  request,
}) => {
  // The first run on the VPS runner (2026-12-09) was refused 403 SCOPED_KEY_FORBIDDEN: the authentication plugin counts a
  // run's credential as a scoped key. A scoped API key is the same kind of credential.
  const w = await world(app, testApp);
  const made = await call(
    w.admin,
    '/apiKeys',
    send({
      name: 'ai-report-scoped',
      expiresInDays: 1,
      permissions: {
        grants: [
          {
            resource: { type: 'settings', id: REPORT_ACCESS.id },
            actions: [{ action: 'view' }],
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const secret = (made.body.data as { secret: string }).secret;
  expect(typeof secret).toBe('string');
  const keyed = (url: string, body: unknown) =>
    request(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': secret,
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
      body: JSON.stringify(body),
    });

  const asked = await keyed(`${AI}/trial-balance`, {
    ...YEAR_RANGE,
    showZeroValues: false,
  });
  expect(asked.status).toBe(200);
  const answer = (await asked.json()) as { data: { data: unknown } };
  const screen = await ok(
    w.admin,
    `/accounting/reports/trialBalance?${new URLSearchParams({ ...YEAR_RANGE, showZeroValues: 'false' })}`,
  );
  expect(answer.data.data).toEqual(screen);

  // Only the AI routes take it: a screen's route keeps refusing scoped keys.
  const screenByKey = await request(
    `/accounting/reports/trialBalance?${new URLSearchParams(YEAR_RANGE)}`,
    { headers: { 'x-api-key': secret } },
  );
  expect(screenByKey.status).toBe(403);
});

test('the manifest lists the report commands only to a person who may view the reports', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const commands = AI_REPORTS.map((entry) => `report:${entry.key}`);
  const viewer = await manifestOf(w.viewer);
  const admin = await manifestOf(w.admin);
  const stranger = await manifestOf(w.stranger);
  for (const command of commands) {
    expect(viewer.offered, `viewer ${command}`).toContain(command);
    expect(admin.offered, `admin ${command}`).toContain(command);
    expect(stranger.offered, `stranger ${command}`).not.toContain(command);
    expect(stranger.withheld, `stranger ${command}`).toContain(command);
  }
  // The same people the screens' route admits and refuses.
  expect((await call(w.viewer, '/accounting/reports/defaults')).status).toBe(
    200,
  );
  expect((await call(w.stranger, '/accounting/reports/defaults')).status).toBe(
    403,
  );
});

test('the chat tools: the viewer gets the figures, the stranger is refused, and the scope carries the tools', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const agents = app.container.resolve(agentsToken);
  const configurator = agents.onlineAgent.configurator;
  const authorization = app.container.resolve(authorizationToken);
  const contextOf = async (userId: string): Promise<OnlineAgentToolContext> => {
    const principal = { type: 'user', id: userId };
    const subjects = [
      { type: 'authenticated', id: '*' },
      ...(await authorization.subjects.resolveFor(principal)),
    ];
    return {
      user: { id: userId },
      authorization: authorization.for({ principal, subjects }),
      credentials: {},
      sessionId: 'test',
      signal: new AbortController().signal,
    } as unknown as OnlineAgentToolContext;
  };
  const run = async (tool: string, userId: string, input: unknown) => {
    const definition = configurator.toolDefinition(tool, app.container);
    expect(definition).toBeDefined();
    return (await definition!.execute!(
      input as never,
      {
        toolCallId: 'x',
        messages: [],
        context: await contextOf(userId),
      } as never,
    )) as { source: string; data: any; truncated: boolean };
  };

  const answer = await run('accounting_general_ledger', w.viewerId, YEAR_RANGE);
  expect(answer.source).toContain('Sổ cái');
  const screen = await ok(
    w.viewer,
    `/accounting/reports/generalLedger?${new URLSearchParams(YEAR_RANGE)}`,
  );
  expect(answer.data.summary).toEqual(screen.summary);
  await expect(
    run('accounting_general_ledger', w.strangerId, YEAR_RANGE),
  ).rejects.toThrow('Bạn không có quyền xem báo cáo kế toán.');
  await expect(
    run('accounting_general_ledger', w.viewerId, {
      from: `${YEAR - 1}-01-01`,
      to: `${YEAR}-12-31`,
    }),
  ).rejects.toThrow('366');

  // The tools sit in one native scope, never in the global layer a Runner conversation shares.
  const context = {
    user: { id: w.viewerId },
    authorization: (await contextOf(w.viewerId)).authorization,
    credentials: {},
  } as never;
  const plain = await configurator.resolve(context, {});
  expect(plain.tool).toEqual([]);
  const scoped = await configurator.resolve(context, { scope: [REPORT_SCOPE] });
  expect([...scoped.tool].sort()).toEqual(
    AI_REPORTS.map((entry) => entry.tool).sort(),
  );
  expect(scoped.systemPrompt).toContain('accounting_general_ledger');
  expect(scoped.systemPrompt).toContain('không bịa số');
});

test('agents are offered the report action, on by default, and told the reports in Vietnamese', ({
  app,
}) => {
  const agents = app.container.resolve(agentsToken);
  expect(agents.actions.keys()).toContain(AI_REPORT_ACTION);
  expect(agents.actions.defaults()).toEqual(
    expect.arrayContaining([AI_REPORT_ACTION]),
  );
  const text = runnerReportInstructions('erp2');
  for (const entry of AI_REPORTS)
    expect(text).toContain(`erp2 report ${entry.key}`);
  expect(text).toContain('không bịa số');
});
