import { dayText } from '#lib/day-text';

import type { Beyond } from '../../../../server/project/dtvina/order/next.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { ISSUE_KEY, RECEIPT_KEY, SLIP_PATHS } from '../slip-paths.js';

/** What `GET /api/dtv/orders/:id/next` answers (`server/project/dtvina/order/next.ts`). Quantities are in the stock unit. */
export type LineStep =
  'ship' | 'service' | 'make' | 'making' | 'buy' | 'buying';
export interface NextPaper {
  readonly type: 'workOrder' | 'purchaseOrder' | 'materialRequest';
  /** Null for who may not open it. */
  readonly id: string | null;
  readonly number: string | null;
  readonly date: string | null;
  /** Of a request. */
  readonly status: string | null;
  /** All it still brings of the item. */
  readonly qty: number;
  /** Days a purchase is past its day. */
  readonly late: number;
}
/** Work that cannot be done by its day; `delivery`: the day of delivery, else the end the work order says of itself. */
export interface Late {
  readonly due: string;
  readonly days: number;
  readonly delivery: boolean;
}
/** Somebody who needs the same stock, where there is not enough for all. */
export interface Rival {
  readonly type: 'workOrder' | 'salesOrder';
  readonly id: string | null;
  readonly number: string | null;
  readonly need: number;
  /** Due before this one; else what is there was bought or made for it. */
  readonly earlier: boolean;
}
export interface NextLine {
  readonly lineId: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly step: LineStep;
  readonly left: number;
  readonly onHand: number;
  readonly held: number;
  readonly rivals: readonly Rival[];
  /** Bought to be sold, not made here. */
  readonly bought: boolean;
  readonly missing: number;
  readonly uncovered: number;
  /** Of `uncovered`, what no work order of the line can be made for: they bring all that was ordered already. */
  readonly beyond: Beyond | null;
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
    readonly late: Late | null;
  } | null;
  readonly elsewhere: {
    readonly warehouse: string;
    readonly qty: number;
  } | null;
  /** The work orders that make it: where each stands, and when it is planned to end, or else due. */
  readonly works: readonly WorkOfLine[];
}
export interface WorkOfLine {
  readonly id: string | null;
  readonly number: string | null;
  readonly end: string | null;
  readonly plannedEnd: string | null;
  /** Null once every step is done. */
  readonly step: StepNow | null;
}
/** A step of the road of a work order (`../plan/road-model.ts`). */
export interface StepNow {
  readonly key: string;
  readonly state: 'waiting' | 'doing' | 'done' | 'blocked';
  readonly operation: string | null;
  readonly done: number | null;
  readonly total: number | null;
}
export interface OrderNext {
  readonly step: 'none' | 'lines' | 'collect' | 'done';
  /** Some line has a BOM. */
  readonly makes: boolean;
  readonly lines: readonly NextLine[];
  /** For what no work order makes yet, the short ones first. */
  readonly materials: readonly MaterialNeed[];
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
/** A new slip that takes in what a purchase order brings. */
export const receiptPath = (paper: NextPaper | null): string | undefined =>
  paper?.id && paper.type === 'purchaseOrder'
    ? `${SLIP_PATHS[RECEIPT_KEY]}/new?${new URLSearchParams({ source: `purchaseOrder:${paper.id}` }).toString()}`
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
export function shipPath(
  orderId: string,
  lines?: readonly Pick<NextLine, 'lineId' | 'take'>[],
): string {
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

/** What a work order of the line can still be made for. */
export const toMakeOf = ({
  uncovered,
  beyond,
}: Pick<NextLine, 'uncovered' | 'beyond'>): number =>
  Math.max(uncovered - (beyond?.qty ?? 0), 0);

type Translate = (key: string, values?: Record<string, unknown>) => string;

/** "Không kịp ngày giao 31/12/2026: còn ít nhất 166 ngày làm." */
export const lateWords = (
  late: Late,
  t: Translate,
  number: (value: number) => string,
  day: (value: string) => string,
): string =>
  t(`dtvOrder.next.${late.delivery ? 'late' : 'lateEnd'}`, {
    date: day(late.due),
    days: number(late.days),
  });

/** How many of them a sentence names. */
const RIVALS = 2;
/**
 * "DBH-2026-00023 hẹn trước cũng cần 300: xuất ở đây thì đơn đó phải chờ hàng về.": the stock is there and may go out, and this says
 * whom that leaves waiting. Nothing where nobody else needs it.
 */
export function rivalWords(
  rivals: readonly Rival[],
  t: Translate,
  number: (value: number) => string,
): string {
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`dtvOrder.rivals.${key}`, values);
  const name = (rival: Rival): string =>
    rival.number ?? t(`dtvOrder.waiting.${rival.type}`);
  const [first] = rivals;
  if (!first) return '';
  if (rivals.length === 1)
    return words(first.earlier ? 'earlier' : 'own', {
      paper: name(first),
      qty: number(first.need),
    });
  const said = rivals
    .slice(0, RIVALS)
    .map((rival) => `${name(rival)} (${number(rival.need)})`);
  if (rivals.length > RIVALS)
    said.push(words('more', { count: rivals.length - RIVALS }));
  return words('many', { papers: said.join(', ') });
}

/** Who has the stock, the first few by number. */
const namesOf = (rivals: readonly Rival[], t: Translate): string[] => [
  ...rivals
    .slice(0, RIVALS)
    .map(({ number, type }) => number ?? t(`dtvOrder.materials.${type}`)),
  ...(rivals.length > RIVALS
    ? [t('dtvOrder.rivals.more', { count: rivals.length - RIVALS })]
    : []),
];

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
    ? words(line.paper.type === 'purchaseOrder' ? 'promised' : 'due', {
        date: day(line.paper.date),
      }) +
      (line.paper.late > 0
        ? words('overdue', { days: number(line.paper.late) })
        : '')
    : '';
  const covered = number(line.covered);
  // Goods there that others are to have are named as theirs, not counted as this order's.
  const kept =
    line.held > 0 && line.rivals.length
      ? [
          words('kept', {
            qty: number(line.held),
            papers: namesOf(line.rivals, t).join(', '),
          }),
        ]
      : [];
  const short = [
    words(kept.length ? 'lacks' : 'short', {
      left: number(line.left),
      onHand: number(line.onHand),
      missing: number(line.missing),
    }),
    ...kept,
  ].join(' ');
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
      said.push(short);
      // Else the note under the line says why no order can be made (`../plan/beyond-note.tsx`).
      if (toMakeOf(line) > 0)
        said.push(
          line.covered > 0
            ? words('makeRest', {
                covered,
                paper,
                rest: number(toMakeOf(line)),
              })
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
        ...kept,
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
        short,
        words(line.paper?.type === 'materialRequest' ? 'requested' : 'buying', {
          covered,
          paper,
          due,
        }),
      );
      break;
  }
  if (line.work?.late) said.push(lateWords(line.work.late, t, number, day));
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

/** One material (`server/project/dtvina/order/next.ts`). Missing = needed - (on hand + coming - held). */
export interface MaterialNeed {
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly need: number;
  readonly onHand: number;
  readonly coming: number;
  readonly held: number;
  readonly holders: readonly PaperPart[];
  /** More than the warehouse holds. */
  readonly short: number;
  /** What the stock does not cover once everybody has theirs. */
  readonly unserved: number;
  readonly rivals: readonly Rival[];
  /** Of that, what nobody was asked to buy. */
  readonly missing: number;
  readonly papers: readonly NextPaper[];
}
/** Part of a quantity, and the paper it is for. */
export interface PaperPart {
  readonly type: 'workOrder' | 'salesOrder';
  readonly id: string | null;
  readonly number: string | null;
  readonly qty: number;
}
export const partPath = (part: PaperPart): string | undefined =>
  part.id
    ? `${part.type === 'workOrder' ? WORK_ORDER_PATH : '/sales/orders'}/${encodeURIComponent(part.id)}`
    : undefined;

export const missingOf = (
  materials: readonly MaterialNeed[],
): readonly MaterialNeed[] =>
  materials.filter((row) => row.short > 0 && row.missing > 0);
/** All there, but others need it too. */
export const sharedOf = (
  materials: readonly MaterialNeed[],
): readonly MaterialNeed[] =>
  materials.filter((row) => row.short <= 0 && row.unserved > 0);
/** Not there yet, and nothing left to ask for. */
export const awaitedOf = (
  materials: readonly MaterialNeed[],
): readonly MaterialNeed[] =>
  materials.filter((row) => row.short > 0 && row.missing <= 0);

/** "Dao phay: cần 134, kho có 128, thiếu 6." and, after the papers, whether that is the end of it. Never "đủ": it is not there. */
export function awaitedWords(
  row: MaterialNeed,
  t: Translate,
  number: (value: number) => string,
): { readonly have: string; readonly then: string } {
  const has = (type: NextPaper['type']): boolean =>
    row.papers.some((paper) => paper.type === type);
  return {
    have: [
      t('dtvOrder.short.waits', {
        item: row.itemName,
        need: number(row.need),
        uom: row.uom.toLocaleLowerCase(),
        onHand: number(row.onHand),
        short: number(row.short),
      }),
      ...(row.rivals.length ? [rivalWords(row.rivals, t, number)] : []),
    ].join(' '),
    then: t(
      `dtvOrder.short.${has('materialRequest') ? 'thenOrder' : has('purchaseOrder') ? 'thenReceive' : 'thenMade'}`,
    ),
  };
}

/** "Thép SKD11: kho có 284,8 kg, đủ để xuất. DBH-2026-00023 hẹn trước cũng cần 300: …" */
export const sharedWords = (
  row: MaterialNeed,
  t: Translate,
  number: (value: number) => string,
): string =>
  [
    t('dtvOrder.short.shared', {
      item: row.itemName,
      onHand: number(row.onHand),
      uom: row.uom.toLocaleLowerCase(),
    }),
    rivalWords(row.rivals, t, number),
  ].join(' ');

/** "Đang về 40 theo §, hẹn 30/12/2026, trễ 2 ngày.": what a paper brings; `name` is where the paper is called. */
export function paperWords(
  paper: NextPaper,
  name: string,
  t: Translate,
  number: (value: number) => string,
): string {
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`dtvOrder.next.${key}`, values);
  return t(`dtvOrder.short.by.${paper.type}`, {
    qty: number(paper.qty),
    paper: name,
    status: paper.status
      ? ` (${t(`dtvOrder.requestStates.${paper.status}`, { defaultValue: paper.status })})`
      : '',
    due: paper.date
      ? words(paper.type === 'purchaseOrder' ? 'promised' : 'due', {
          date: dayText(paper.date),
        }) +
        (paper.late > 0 ? words('overdue', { days: number(paper.late) }) : '')
      : '',
  });
}

/** "Nhôm A7075 thiếu 16.505 kg (cần 16.665, có 160)." */
export function missingWords(
  row: MaterialNeed,
  t: Translate,
  number: (value: number) => string,
): string {
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`dtvOrder.short.${key}`, values);
  return words('item', {
    item: row.itemName,
    missing: number(row.missing),
    uom: row.uom.toLocaleLowerCase(),
    why: [
      words('need', { qty: number(row.need) }),
      words('have', { qty: number(row.onHand) }),
      ...(row.coming > 0 ? [words('coming', { qty: number(row.coming) })] : []),
      ...(row.held > 0 ? [words('held', { qty: number(row.held) })] : []),
    ].join(', '),
  });
}

/** What `GET /api/dtv/orders/:id/materials` answers (`server/project/dtvina/order/requests.ts`). */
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
    readonly status: string;
  }[];
}

/** What `GET /api/dtv/workOrders/:id/next` answers. */
export interface WorkNext {
  readonly materials: readonly MaterialNeed[];
  readonly late: Late | null;
  /** The pieces the material issued is enough for, by finished good; null for an order that takes none. */
  readonly issued: {
    readonly none: boolean;
    readonly goods: readonly {
      readonly productId: string | null;
      readonly enough: number;
      readonly total: number;
    }[];
  } | null;
  /** Pieces made that cannot be taken in, for want of material in the workshop. */
  readonly held: {
    readonly qty: number;
    readonly uom: string;
    readonly lacking: readonly {
      readonly itemId: string;
      readonly itemName: string;
      readonly uom: string;
      readonly need: number;
      readonly inShop: number;
      readonly missing: number;
    }[];
  } | null;
}

/** One order of `GET /api/dtv/goodsReceipts/:id/waiting` (`server/project/dtvina/order/waiting.ts`). */
export interface Waiting {
  readonly type: PaperPart['type'];
  readonly id: string | null;
  readonly number: string | null;
  readonly what: 'materials' | 'goods';
  readonly confirmed: boolean;
  readonly lacks: readonly {
    readonly itemName: string;
    readonly uom: string;
    readonly qty: number;
  }[];
}
/** How many things a sentence names. */
const LACKS = 3;

/** "LSX-2026-00012 vẫn thiếu 6 cái dao phay.", or that it has everything and what to do now. */
export function waitingWords(
  { type, number: paper, what, confirmed, lacks }: Waiting,
  t: Translate,
  number: (value: number) => string,
): string {
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`dtvOrder.waiting.${key}`, values);
  const name = paper ?? words(type);
  if (!lacks.length)
    return words(
      what === 'goods'
        ? 'ship'
        : type === 'salesOrder'
          ? 'make'
          : confirmed
            ? 'issue'
            : 'confirm',
      { paper: name },
    );
  const said = lacks.slice(0, LACKS).map((row) =>
    words('lack', {
      qty: number(row.qty),
      uom: row.uom.toLocaleLowerCase(),
      item: row.itemName,
    }),
  );
  if (lacks.length > LACKS)
    said.push(words('kinds', { count: lacks.length - LACKS }));
  return words('short', { paper: name, lacks: said.join(', ') });
}

/** One item of `GET /api/dtv/shortages`: over every open order and work order. */
export interface Shortage {
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly short: number;
  readonly coming: number;
  readonly missing: number;
  readonly papers: readonly NextPaper[];
  readonly wanted: readonly PaperPart[];
}
