import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { ISSUE_KEY, SLIP_PATHS } from '../slip-paths.js';

/** What `GET /api/dtv/orders/:id/next` answers (`server/project/dtvina/order/next.ts`). Quantities are in the stock unit. */
export type LineStep =
  'ship' | 'service' | 'make' | 'making' | 'buy' | 'buying';
export interface NextPaper {
  readonly type: 'workOrder' | 'purchaseOrder' | 'materialRequest';
  /** Null for who may not open it. */
  readonly id: string | null;
  readonly number: string | null;
  readonly date: string | null;
}
export interface NextLine {
  readonly lineId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly step: LineStep;
  readonly left: number;
  readonly onHand: number;
  readonly held: number;
  readonly missing: number;
  readonly uncovered: number;
  /** In the unit of the order line. */
  readonly take: number;
  readonly ready: number;
  readonly covered: number;
  readonly paper: NextPaper | null;
  readonly morePapers: number;
  readonly work: {
    readonly confirmed: boolean;
    readonly done: number;
    readonly operations: number;
  } | null;
  readonly elsewhere: {
    readonly warehouse: string;
    readonly qty: number;
  } | null;
}
export interface OrderNext {
  readonly step: 'none' | 'lines' | 'collect' | 'done';
  /** Some line has a BOM. */
  readonly makes: boolean;
  readonly lines: readonly NextLine[];
  /** Left out for who may not see the price. */
  readonly owed?: number;
}

export const nextPath = (orderId: string): string =>
  `dtv/orders/${encodeURIComponent(orderId)}/next`;
export const REQUEST_PATH = '/purchasing/material-requests';
const PAPER_PATHS: Readonly<Record<NextPaper['type'], string>> = {
  workOrder: WORK_ORDER_PATH,
  purchaseOrder: '/purchasing/purchase-orders',
  materialRequest: REQUEST_PATH,
};
export const paperPath = (paper: NextPaper | null): string | undefined =>
  paper?.id
    ? `${PAPER_PATHS[paper.type]}/${encodeURIComponent(paper.id)}`
    : undefined;

/** Who does the step, for a person who may not. */
export type Department = 'stock' | 'production' | 'buying' | 'accounting';
export type Action = 'ship' | 'make' | 'openWork' | 'buy' | 'openBuy';

const ACTIONS: Readonly<Record<LineStep, Action>> = {
  ship: 'ship',
  service: 'ship',
  make: 'make',
  making: 'openWork',
  buy: 'buy',
  buying: 'openBuy',
};
export const DEPARTMENT: Readonly<Record<Action, Department>> = {
  ship: 'stock',
  make: 'production',
  openWork: 'production',
  buy: 'buying',
  openBuy: 'buying',
};

export interface StepGroup {
  readonly key: string;
  readonly action: Action;
  readonly lines: readonly NextLine[];
}

/** The lines one button serves stand together: a slip, a request and the box of work orders each take several. */
export function groupsOf(lines: readonly NextLine[]): StepGroup[] {
  const groups = new Map<string, { action: Action; lines: NextLine[] }>();
  for (const line of lines) {
    const action = ACTIONS[line.step];
    // Two papers are two buttons.
    const key =
      action === 'openWork' || action === 'openBuy'
        ? `${action}:${line.paper?.id ?? ''}`
        : action;
    const held = groups.get(key);
    if (held) held.lines.push(line);
    else groups.set(key, { action, lines: [line] });
  }
  return [...groups].map(([key, group]) => ({ key, ...group }));
}

/** A new slip of the order; `lines` names what leaves now, left out when all that is left does. */
export function shipPath(orderId: string, lines?: readonly NextLine[]): string {
  const query = new URLSearchParams({
    source: `salesOrder:${orderId}`,
    ...(lines
      ? {
          take: lines
            .filter((line) => line.take > 0)
            .map((line) => `${line.lineId}:${line.take}`)
            .join(','),
        }
      : {}),
  });
  return `${SLIP_PATHS[ISSUE_KEY]}/new?${query.toString()}`;
}

/** What the head of the order says in place of "Cần xuất kho" when the goods are not there; undefined where the core's word stays. */
export type OrderState = 'ship' | 'short' | 'making' | 'buying';
export function stateOf(next: OrderNext | undefined): OrderState | undefined {
  if (next?.step !== 'lines') return undefined;
  const steps = new Set(next.lines.map((line) => line.step));
  if (steps.has('make') || steps.has('buy')) return 'short';
  if (steps.has('making')) return 'making';
  return steps.has('buying') ? 'buying' : 'ship';
}

type Translate = (key: string, values?: Record<string, unknown>) => string;

/** What stands in the way of one line, in whole sentences: how much, why, and what to do. */
export function sentencesOf(
  line: NextLine,
  t: Translate,
  number: (value: number) => string,
  day: (value: string) => string,
): string[] {
  const words = (key: string, values: Record<string, unknown> = {}): string =>
    t(`dtvOrder.next.${key}`, { uom: line.uom, ...values });
  const paper = line.paper?.number
    ? line.morePapers > 0
      ? words('papers', { number: line.paper.number, more: line.morePapers })
      : words('paper', { number: line.paper.number })
    : '';
  const due = line.paper?.date
    ? words('due', { date: day(line.paper.date) })
    : '';
  const covered = number(line.covered);
  const short = words(line.held > 0 ? 'shortHeld' : 'short', {
    left: number(line.left),
    onHand: number(line.onHand),
    held: number(line.held),
    missing: number(line.missing),
  });
  const rest = number(line.uncovered);
  const said: string[] = [];
  switch (line.step) {
    case 'ship':
      said.push(words('ship', { left: number(line.left) }));
      break;
    case 'service':
      said.push(words('service'));
      break;
    case 'make':
      said.push(
        short,
        line.covered > 0
          ? words('makeRest', { covered, paper, rest })
          : words('make'),
      );
      break;
    case 'making': {
      const { confirmed, done, operations } = line.work ?? {
        confirmed: true,
        done: 0,
        operations: 0,
      };
      said.push(
        !confirmed
          ? words('makingDraft', { covered, paper })
          : !operations
            ? words('makingPlain', { covered, paper })
            : done >= operations
              ? words('makingDone', { covered, paper })
              : words('making', { covered, paper, done, operations }),
      );
      break;
    }
    case 'buy':
      said.push(
        short,
        line.covered > 0
          ? words('buyRest', { covered, paper, rest })
          : words('buy'),
      );
      break;
    case 'buying':
      said.push(
        words(line.paper?.type === 'materialRequest' ? 'requested' : 'buying', {
          covered,
          paper,
          due,
        }),
      );
      break;
  }
  if (line.missing > 0 && line.ready > 0)
    said.push(words('partly', { ready: number(line.ready) }));
  if (line.missing > 0 && line.elsewhere)
    said.push(
      words('elsewhere', {
        warehouse: line.elsewhere.warehouse,
        qty: number(line.elsewhere.qty),
      }),
    );
  return said;
}

/** What `GET /api/dtv/orders/:id/materials` answers (`server/project/dtvina/order/requests.ts`). */
export interface MaterialNeed {
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly need: number;
  readonly onHand: number;
  readonly held: number;
  readonly holders: readonly {
    readonly type: 'workOrder' | 'salesOrder';
    readonly id: string | null;
    readonly number: string | null;
    readonly qty: number;
  }[];
  readonly coming: number;
  readonly asked: number;
  readonly missing: number;
}
export interface OrderMaterials {
  readonly lines: readonly {
    readonly lineId: string;
    readonly itemName: string;
    readonly qty: number;
    readonly uom: string;
  }[];
  readonly materials: readonly MaterialNeed[];
  /** Those the order already has for these materials. */
  readonly requests: readonly {
    readonly id: string | null;
    readonly number: string | null;
  }[];
}
