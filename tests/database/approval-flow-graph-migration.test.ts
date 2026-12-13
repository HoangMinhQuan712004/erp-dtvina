import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { conditionsHold, routeOf, type FlowGraph } from '@erp2/approval-graph';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'approval-flow-graph-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

type Row = Record<string, unknown>;
type Cond = { field: string; op: string; value?: unknown };

/** A row with only what the table demands, plus `values`. */
async function insert(knex: Knex, table: string, values: Row): Promise<void> {
  const columns = await knex(table).columnInfo();
  const row: Row = {};
  for (const [name, info] of Object.entries(columns)) {
    if (info.nullable || info.defaultValue !== null) continue;
    row[name] = /int|decimal|numeric|real|float/iu.test(info.type)
      ? 0
      : /date|time/iu.test(info.type)
        ? '2026-01-01T00:00:00.000Z'
        : /bool/iu.test(info.type)
          ? false
          : `${name}-${String(values.id)}`;
  }
  await knex(table).insert({ ...row, ...values });
}

const user = (id: string) => [{ kind: 'user', userIds: [id] }];
const group = (id: string, extra: Row = {}) => ({
  sources: user(id),
  mode: 'one',
  whenEmpty: 'skip',
  ...extra,
});
const level = (key: string, groups: Row[], extra: Row = {}) => ({
  key,
  title: `Cấp ${key}`,
  conditions: [] as Cond[],
  groups,
  returnTo: 'submitter',
  resubmit: 'restart',
  allowAdd: false,
  allowTransfer: false,
  remindAfterHours: null,
  dueAfterHours: null,
  onOverdue: 'none',
  whenEmpty: 'skip',
  ...extra,
});

interface Flow {
  id: string;
  type: string;
  title: string;
  sort: number;
  isDefault: boolean;
  active: boolean;
  conditions: Cond[];
  levels: Row[];
}

const BIG: Cond[] = [{ field: 'amount', op: 'gte', value: 100 }];
const flows: Flow[] = [
  // Type TA: two live cases (the first with a level that has a skip condition and a level of three groups with a
  // quorum), a disabled case, and a default.
  {
    id: 'ta-big',
    type: 'TA',
    title: 'Lớn',
    sort: 10,
    isDefault: false,
    active: true,
    conditions: BIG,
    levels: [
      level('a', [group('u1')], {
        conditions: [{ field: 'amount', op: 'gte', value: 500 }],
      }),
      level('b', [
        group('u2', { mode: 'quorum', quorum: 2 }),
        group('u3', { whenEmpty: 'error' }),
        group('u4'),
      ]),
    ],
  },
  {
    id: 'ta-off',
    type: 'TA',
    title: 'Tắt',
    sort: 20,
    isDefault: false,
    active: false,
    conditions: [{ field: 'amount', op: 'gte', value: 50 }],
    levels: [level('x', [group('u9')])],
  },
  {
    id: 'ta-small',
    type: 'TA',
    title: 'Có chữ',
    sort: 30,
    isDefault: false,
    active: true,
    conditions: [{ field: 'title', op: 'eq', value: 'rush' }],
    levels: [
      level('a', [group('u5')], { whenEmpty: 'error', returnTo: 'previous' }),
      level(
        'c',
        [{ sources: [], mode: 'all', whenEmpty: 'skip' }, group('u6')],
        {
          whenEmpty: 'error',
        },
      ),
    ],
  },
  {
    id: 'ta-default',
    type: 'TA',
    title: 'Mặc định',
    sort: 1_000_000,
    isDefault: true,
    active: true,
    conditions: [],
    levels: [level('d', [group('u7')])],
  },
  // Type TB: a case and no default at all.
  {
    id: 'tb-case',
    type: 'TB',
    title: 'Một ca',
    sort: 10,
    isDefault: false,
    active: true,
    conditions: BIG,
    levels: [level('a', [group('u1')])],
  },
  // Type TC: only a default, with levels.
  {
    id: 'tc-default',
    type: 'TC',
    title: 'Mặc định',
    sort: 1_000_000,
    isDefault: true,
    active: true,
    conditions: [],
    levels: [level('a', [group('u1')]), level('b', [group('u2')])],
  },
  // Type TD: a disabled default and a case that takes every document.
  {
    id: 'td-case',
    type: 'TD',
    title: 'Mọi phiếu',
    sort: 10,
    isDefault: false,
    active: true,
    conditions: [],
    levels: [level('a', [group('u1')])],
  },
  {
    id: 'td-default',
    type: 'TD',
    title: 'Mặc định',
    sort: 1_000_000,
    isDefault: true,
    active: false,
    conditions: [],
    levels: [level('z', [group('u8')])],
  },
  // Type TE: a disabled default only.
  {
    id: 'te-default',
    type: 'TE',
    title: 'Mặc định',
    sort: 1_000_000,
    isDefault: true,
    active: false,
    conditions: [],
    levels: [level('z', [group('u8')])],
  },
  // Type TF: every group of a level empty, with both kinds of "when empty".
  {
    id: 'tf-default',
    type: 'TF',
    title: 'Mặc định',
    sort: 1_000_000,
    isDefault: true,
    active: true,
    conditions: [],
    levels: [
      level('s', [group('u1', { sources: [] }), group('u2', { sources: [] })], {
        whenEmpty: 'skip',
      }),
      level('e', [group('u1', { sources: [] }), group('u2', { sources: [] })], {
        whenEmpty: 'error',
      }),
    ],
  },
];

const OLD_ONLY = (type: string) => flows.filter((flow) => flow.type === type);

/** The steps a document takes by the old rules: the first live case it satisfies, else the live default. */
function legacySteps(type: string, record: Row): string[] {
  const live = OLD_ONLY(type)
    .filter((flow) => flow.active)
    .sort((a, b) => a.sort - b.sort);
  const chosen =
    live.find(
      (flow) =>
        flow.isDefault ||
        conditionsHold(flow.conditions as never, record, () => false),
    ) ?? undefined;
  if (!chosen) return [];
  const steps: string[] = [];
  for (const lvl of chosen.levels as ReturnType<typeof level>[]) {
    if (!conditionsHold(lvl.conditions as never, record, () => false)) continue;
    for (const g of lvl.groups as Row[])
      steps.push(
        JSON.stringify([
          lvl.groups.length > 1 ? 'group' : lvl.title,
          g.sources,
          g.mode,
          g.quorum ?? null,
          lvl.returnTo,
          lvl.resubmit,
        ]),
      );
  }
  return steps;
}

function graphSteps(graph: FlowGraph, record: Row): string[] {
  const plan = routeOf(graph, record, () => false);
  return plan.steps.map((entry) =>
    JSON.stringify([
      entry.node.title.startsWith('Cấp ') && !/ \d$/u.test(entry.node.title)
        ? entry.node.title
        : 'group',
      entry.node.who,
      entry.node.decide,
      entry.node.quorum ?? null,
      entry.node.returnTo,
      entry.node.resubmit,
    ]),
  );
}

/** One document a day for 90 days: the amount and the title walk through every range the cases look at. */
const documents = (): Row[] =>
  Array.from({ length: 90 }, (_, day) => ({
    amount: [0, 20, 49, 50, 99, 100, 101, 499, 500, 900][day % 10] + (day % 3),
    title: day % 4 === 0 ? 'rush' : `doc ${day}`,
  }));

/** A json column as the knex client returns it: the application writes the text of the JSON, which the column encodes again. */
const decoded = (value: unknown): unknown => {
  let out = value;
  while (typeof out === 'string') out = JSON.parse(out);
  return out;
};

const current = async (knex: Knex, type: string): Promise<Row[]> =>
  (await knex('approval_flows')
    .where('type', type)
    .whereNull('archived_at')
    .select()) as Row[];

describeMigration('202612141000_approval_flow_graph', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    for (const flow of flows) {
      const versionId = `v-${flow.id}`;
      await insert(knex, 'approval_flow_versions', {
        id: versionId,
        flow_id: flow.id,
        version: 1,
        title: flow.title,
        definition: JSON.stringify({
          conditions: flow.conditions,
          levels: flow.levels,
        }),
        saved_at: '2026-01-01T00:00:00.000Z',
      });
      await insert(knex, 'approval_flows', {
        id: flow.id,
        type: flow.type,
        title: flow.title,
        sort: flow.sort,
        is_default: flow.isDefault,
        active: flow.active,
        version: 1,
        version_id: versionId,
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      });
    }
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('approvalFlows').toHaveField('archivedAt');
    await expectCollection('approvalRuns').toHaveField('active');
    const knex = await connection.client<Knex>();
    for (const type of ['TA', 'TB', 'TC', 'TD', 'TE', 'TF']) {
      // One live flow row per type, holding the diagram as its current version.
      const live = await current(knex, type);
      expect(live).toHaveLength(1);
      const version = (await knex('approval_flow_versions')
        .where('id', live[0].version_id as string)
        .first()) as Row;
      expect(version.saved_by_id).toBe('migration:approval_flow_graph');
      const graph = decoded(version.definition) as FlowGraph;
      expect(graph.schema).toBe(2);
      // The same steps for every document of 90 days, in the same order, with the same settings.
      for (const record of documents())
        expect(
          graphSteps(graph, record),
          `${type} ${JSON.stringify(record)}`,
        ).toEqual(legacySteps(type, record));
    }
    // Hand cases of shape: the disabled case left no branch, the 3-group level is a Song song with the level's
    // "when empty", a level with a skip condition is a Điều kiện node around its step.
    const ta = (await current(knex, 'TA'))[0];
    const graphOfTa = decoded(
      (
        (await knex('approval_flow_versions')
          .where('id', ta.version_id as string)
          .first()) as Row
      ).definition,
    ) as FlowGraph;
    const cond = graphOfTa.nodes.find((node) => node.id === 'cond');
    expect(
      cond && 'branches' in cond ? cond.branches.map((b) => b.key) : [],
    ).toEqual(['ta-big', 'ta-small', 'rest']);
    const parallels = graphOfTa.nodes.filter(
      (node) => node.kind === 'parallel',
    );
    expect(parallels).toHaveLength(2);
    expect(
      parallels
        .map((node) => (node as { whenAllEmpty: string }).whenAllEmpty)
        .sort(),
    ).toEqual(['error', 'skip']);
    // The archived rows are the other flows of the type; nothing is deleted.
    expect(await knex('approval_flows').where('type', 'TA')).toHaveLength(4);
    // TD: the case with no condition is "Còn lại"; TE: nothing at all.
    expect(legacySteps('TE', { amount: 1 })).toEqual([]);
    expect(
      await knex('approval_flows_before_graph').count({ n: '*' }),
    ).toBeTruthy();
  },
  down: async ({ connection, expectCollection }) => {
    await expectCollection('approvalFlows').not.toHaveField('archivedAt');
    await expectCollection('approvalRuns').not.toHaveField('active');
    const knex = await connection.client<Knex>();
    // Every flow row is as it was: its own version, default flag, switch and place.
    for (const flow of flows) {
      const row = (await knex('approval_flows')
        .where('id', flow.id)
        .first()) as Row;
      expect(row).toMatchObject({
        version: 1,
        version_id: `v-${flow.id}`,
        sort: flow.sort,
      });
      expect(Boolean(row.is_default)).toBe(flow.isDefault);
      expect(Boolean(row.active)).toBe(flow.active);
    }
    expect(
      await knex('approval_flow_versions')
        .where('saved_by_id', 'migration:approval_flow_graph')
        .count({ n: '*' })
        .first(),
    ).toMatchObject({ n: expect.toSatisfy((n: unknown) => Number(n) === 0) });
    expect(await knex.schema.hasTable('approval_flows_before_graph')).toBe(
      false,
    );
  },
});
