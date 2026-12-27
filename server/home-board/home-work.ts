/**
 * What the home page of a company with the books switched off shows (`GET /api/accounting/homeWork`): for each module the
 * person works in, how much waits and how much of it is late, and the late work of all the modules in one list, the longest
 * late first.
 *
 * Nothing is counted again here: each module is asked through the reader its own board route answers with
 * (`server/home-board/readers.ts`), so a count, a late day, a button and a hidden price are the module's own, and a module
 * switched off or one the person may not view is simply not in the answer. Only the late rows are put together, and a
 * record that is late in two modules (a sales order late to deliver is a late order in Bán hàng, a delivery in Kho and an
 * order without a work order in Sản xuất) is one row, with the button of the module that can go on with it.
 */
import { ApiError } from '@nocobase/app-server/router';
import type { Context } from 'hono';

import type { Closed } from '../features/closed.js';
import type { StepRow } from './board.js';
import { boardReader, type BoardModule } from './readers.js';

/** The modules, in the order the home page draws them, and the feature that closes each. */
export const HOME_MODULES: readonly {
  readonly key: BoardModule;
  readonly feature:
    'purchasing' | 'sales' | 'stock' | 'manufacturing' | 'fixedAssets';
}[] = [
  { key: 'purchasing', feature: 'purchasing' },
  { key: 'sales', feature: 'sales' },
  { key: 'stock', feature: 'stock' },
  { key: 'manufacturing', feature: 'manufacturing' },
  { key: 'assets', feature: 'fixedAssets' },
];

/** The module whose button goes on with a record late in several: where the work can be done right away. */
const PRIORITY: readonly BoardModule[] = [
  'sales',
  'purchasing',
  'stock',
  'manufacturing',
];

/** How many late rows each module is read for, and how many the answer holds in all. */
const READ = 50;
const KEEP = 50;

export interface WorkZone {
  readonly key: BoardModule;
  /** The number the module's own overview says: "46 việc". */
  readonly total: number;
  readonly late: number;
}

export interface LateRow extends Omit<StepRow, 'late'> {
  readonly module: BoardModule;
  /** Days past its day. */
  readonly late: number;
}

export interface HomeWork {
  readonly today: string;
  /** The company's currency: the one of every `amount`. */
  readonly currency: string;
  readonly zones: readonly WorkZone[];
  readonly late: {
    /** Late records, each once. Exact while no module has more than {@link READ} late rows. */
    readonly count: number;
    readonly rows: readonly LateRow[];
  };
}

const refused = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 'PERMISSION_DENIED';

interface Read {
  readonly module: BoardModule;
  readonly today: string;
  readonly total: number;
  readonly late: number;
  readonly rows: readonly LateRow[];
}

async function readModule(
  context: Context,
  module: BoardModule,
): Promise<Read | null> {
  const reader = boardReader(module);
  if (!reader) return null;
  try {
    if (module === 'assets') {
      // No late work; the papers not yet confirmed are its work.
      const board = (await reader(context, undefined)) as {
        drafts?: number;
        movements?: number;
      };
      return {
        module,
        today: '',
        total: (board.drafts ?? 0) + (board.movements ?? 0),
        late: 0,
        rows: [],
      };
    }
    const board = (await reader(context, 'late', {
      rows: READ,
      lateOnly: true,
    })) as {
      today: string;
      total: number;
      late: number;
      rows: StepRow[];
    };
    return {
      module,
      today: board.today,
      total: board.total,
      late: board.late,
      rows: board.rows
        .filter((row) => row.late > 0)
        .map((row) => ({ ...row, module })),
    };
  } catch (error) {
    // A module the person may not view is not theirs to see.
    if (refused(error)) return null;
    throw error;
  }
}

/** One row per record: the same record in two modules keeps the row whose button can be pressed, else the first module's. */
export function mergeLate(reads: readonly Read[]): LateRow[] {
  const byPlace = new Map<string, LateRow>();
  const ordered = [...reads].sort(
    (a, b) => PRIORITY.indexOf(a.module) - PRIORITY.indexOf(b.module),
  );
  for (const read of ordered)
    for (const row of read.rows) {
      const old = byPlace.get(row.to);
      if (!old || (!old.action && row.action)) byPlace.set(row.to, row);
    }
  return [...byPlace.values()].sort(
    (a, b) => b.late - a.late || String(a.date).localeCompare(String(b.date)),
  );
}

export async function homeWork(
  context: Context,
  closed: Closed,
  currency: string,
  /** The modules the person has a place for in the menu; left out: all that are on. */
  only?: readonly string[],
  /** Keeps each module's read until something it reads changes (`kept-answer.ts`); left out: read now. */
  part: <T>(module: BoardModule, read: () => Promise<T>) => Promise<T> = (
    _,
    read,
  ) => read(),
): Promise<HomeWork> {
  const open = HOME_MODULES.filter(
    ({ key, feature }) => !closed.has(feature) && (!only || only.includes(key)),
  );
  const reads = (
    await Promise.all(
      open.map(({ key }) => part(key, () => readModule(context, key))),
    )
  ).filter((read): read is Read => read !== null);
  const merged = mergeLate(reads);
  // Rows a module holds back (more than it was read for) cannot be told apart from the ones in other modules: they count
  // once each, so the number is never below the truth and equals it while nothing is held back.
  const held = reads.reduce(
    (sum, read) => sum + Math.max(0, read.late - read.rows.length),
    0,
  );
  return {
    today: reads.find((read) => read.today)?.today ?? '',
    currency,
    zones: reads.map(({ module, total, late }) => ({
      key: module,
      total,
      late,
    })),
    late: { count: merged.length + held, rows: merged.slice(0, KEEP) },
  };
}
