import { dateText, text } from '../accounting/records.js';
import type { DocumentRegistry } from '../documents/registry.js';
import type {
  DocumentCaller,
  DocumentFilterCondition,
  DocumentService,
} from '../documents/service.js';
import { today, type Row } from '../sales/shared.js';
import { JOB_CARD } from './job-card-types.js';
import {
  MANUFACTURE_CONSUMPTION,
  MANUFACTURE_ENTRY,
  MANUFACTURE_TRANSFER,
} from './material-types.js';
import { WORK_ORDER } from './work-order-types.js';

/**
 * What waits on a person in Sản xuất, counted over the records the caller may see; a figure of a type they may not see is left out.
 * No money here: the shop floor reads this page (owner 2026-12-20).
 */
export interface ManufacturingHomeFigures {
  /** Orders confirmed and not finished whose end day has passed; the one latest the longest. */
  readonly late?: {
    readonly count: number;
    readonly number: string | null;
    readonly days: number;
  };
  /** Orders confirmed that nobody has started; the nearest start day. */
  readonly notStarted?: {
    readonly count: number;
    readonly earliest: string | null;
  };
  /** Job cards somebody paused. */
  readonly pausedCards?: { readonly count: number };
  /** Issues, receipts and consumptions still in draft: they have not moved any stock. */
  readonly drafts?: {
    readonly transfer: number;
    readonly entry: number;
    readonly consumption: number;
  };
}

const LIMIT = 500;

export async function manufacturingHome(
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
  day: string = today(),
): Promise<ManufacturingHomeFigures> {
  /** Undefined when the caller may not see the type. */
  const list = async (
    key: string,
    filter: readonly DocumentFilterCondition[],
    sort: string,
  ): Promise<Row[] | undefined> => {
    const type = registry.get(key);
    if (!type || (await documents.roleScope(caller, type, 'view')) === false)
      return undefined;
    return (
      await documents.list(caller, key, { filter, limit: LIMIT, sort: [sort] })
    ).items;
  };
  const late = await list(
    WORK_ORDER,
    [
      { field: 'status', op: 'in', value: ['approved', 'active', 'paused'] },
      { field: 'expectedEndDate', op: 'lt', value: day },
    ],
    'expectedEndDate',
  );
  const waiting = await list(
    WORK_ORDER,
    [{ field: 'status', op: 'eq', value: 'approved' }],
    // Not by the start day: a project may have no such field (`fullEntry`), and a list refuses to sort by what is not there.
    'expectedEndDate',
  );
  const paused = await list(
    JOB_CARD,
    [{ field: 'workStatus', op: 'eq', value: 'onHold' }],
    '-updatedAt',
  );
  const draft: readonly DocumentFilterCondition[] = [
    { field: 'status', op: 'eq', value: 'draft' },
  ];
  const [transfer, entry, consumption] = [
    await list(MANUFACTURE_TRANSFER, draft, '-updatedAt'),
    await list(MANUFACTURE_ENTRY, draft, '-updatedAt'),
    await list(MANUFACTURE_CONSUMPTION, draft, '-updatedAt'),
  ];
  const oldest = late?.[0];
  const due = dateText(oldest?.expectedEndDate);
  return {
    ...(late
      ? {
          late: {
            count: late.length,
            number: oldest ? text(oldest.number) || null : null,
            days: due
              ? Math.round(
                  (Date.parse(`${day}T00:00:00Z`) -
                    Date.parse(`${due}T00:00:00Z`)) /
                    86_400_000,
                )
              : 0,
          },
        }
      : {}),
    ...(waiting
      ? {
          notStarted: {
            count: waiting.length,
            earliest:
              waiting
                .map((row) => dateText(row.plannedStartDate))
                .filter((value) => !!value)
                .sort()[0] ?? null,
          },
        }
      : {}),
    ...(paused ? { pausedCards: { count: paused.length } } : {}),
    ...(transfer || entry || consumption
      ? {
          drafts: {
            transfer: transfer?.length ?? 0,
            entry: entry?.length ?? 0,
            consumption: consumption?.length ?? 0,
          },
        }
      : {}),
  };
}
