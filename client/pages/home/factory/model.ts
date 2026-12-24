/**
 * The data and the rules of the "Nhà máy hôm nay" home page that draw nothing: the shape of `accounting/homeWork` and of the
 * boards of the modules, where each area stands on the picture, and what each row of work is called.
 */
import type { ModuleKey } from '#lib/module-map';

export type ZoneKey =
  'purchasing' | 'sales' | 'stock' | 'manufacturing' | 'assets';

/** The zones in the order of the labels, and the subsystem each opens. */
export const ZONES: readonly {
  readonly key: ZoneKey;
  readonly module: ModuleKey;
}[] = [
  { key: 'purchasing', module: 'purchasing' },
  { key: 'sales', module: 'sales' },
  { key: 'stock', module: 'stock' },
  { key: 'manufacturing', module: 'manufacturing' },
  { key: 'assets', module: 'fixedAssets' },
];

export const isZone = (value: string | null): value is ZoneKey =>
  ZONES.some((zone) => zone.key === value);

/** The picture is 1120 by 697; every position below is in those units (`mau-trang-chu/anh-goc/nm-sang.png.json`). */
export const MAP_WIDTH = 1120;
export const MAP_HEIGHT = 697;
export const MAP_RATIO = MAP_WIDTH / MAP_HEIGHT;

type Point = readonly [number, number];

/** Where the label of each zone is pinned, and the corners of its floor. */
export const PLACES: Readonly<
  Record<ZoneKey, { readonly pin: Point; readonly floor: readonly Point[] }>
> = {
  stock: {
    pin: [340.5, 215.4],
    floor: [
      [194.2, 369.9],
      [385.1, 473.8],
      [607.7, 352.5],
      [416.9, 248.6],
    ],
  },
  manufacturing: {
    pin: [588.6, 102.3],
    floor: [
      [416.9, 248.6],
      [607.7, 352.5],
      [862.2, 214.0],
      [671.3, 110.0],
    ],
  },
  purchasing: {
    pin: [461.4, 417.2],
    floor: [
      [385.1, 473.8],
      [575.9, 577.7],
      [734.9, 491.1],
      [544.1, 387.2],
    ],
  },
  sales: {
    pin: [734.9, 272.1],
    floor: [
      [544.1, 387.2],
      [734.9, 491.1],
      [894.0, 404.5],
      [703.1, 300.6],
    ],
  },
  assets: {
    pin: [862.2, 167.5],
    floor: [
      [703.1, 300.6],
      [894.0, 404.5],
      [1053.0, 317.9],
      [862.2, 214.0],
    ],
  },
};

export interface WorkRow {
  readonly module: string;
  readonly step: string;
  readonly id: string;
  readonly number: string;
  readonly date: string | null;
  /** Days past its day; 0 when it is not late. */
  readonly late: number;
  readonly party: string | null;
  readonly item: {
    readonly id: string;
    readonly name: string;
    readonly imageFileId: string | null;
    readonly more: number;
  } | null;
  readonly qty: number | null;
  readonly uom: string | null;
  readonly amount?: number;
  /** The store a count or a move is in, and how far a count has gone (items counted of all). */
  readonly warehouse?: string;
  readonly received?: { readonly done: number; readonly of: number };
  /** What a stock level row says of itself: `lot:<expiry>:<days left>` or `low:<level>:…` (`server/stock/board.ts`). */
  readonly note?: string;
  readonly to: string;
  readonly action: { readonly key: string; readonly to: string } | null;
}

export interface HomeWork {
  readonly today: string;
  readonly currency: string;
  readonly zones: readonly {
    readonly key: ZoneKey;
    readonly total: number;
    readonly late: number;
  }[];
  readonly late: { readonly count: number; readonly rows: readonly WorkRow[] };
}

/** `<module>/home/board`: what the module's own overview reads. */
export interface ModuleBoard {
  readonly total: number;
  readonly late: number;
  readonly steps: readonly {
    readonly key: string;
    readonly count: number;
    readonly late: number;
    readonly counted: boolean;
  }[];
  readonly open: string;
  readonly rows: readonly WorkRow[];
}

/** `assets/home/board`: the cards and movements not yet confirmed. */
export interface AssetsBoard {
  readonly drafts?: number;
  readonly movements?: number;
  readonly open: string;
  readonly rows: readonly {
    readonly id: string;
    readonly number: string;
    readonly date: string | null;
    readonly name: string;
    readonly more: number;
    readonly place: string | null;
    readonly holder: string | null;
  }[];
}

export type Kind =
  | 'deliver'
  | 'receive'
  | 'request'
  | 'makeOrder'
  | 'issue'
  | 'receiveMade'
  | 'work'
  | 'collect'
  | 'pay'
  | 'expired'
  | 'expiring'
  | 'short'
  | 'other';

/**
 * What a row of work asks to be done, from the step it stands in and the button the module gives it: the same record
 * reads the same wherever it is listed.
 */
export function kindOf(row: WorkRow): Kind {
  const { module, step } = row;
  const button = row.action?.key;
  if (step === 'collect') return 'collect';
  if (step === 'pay') return 'pay';
  if (step === 'requests') return 'request';
  if (step === 'stockLevel') {
    if (row.note?.startsWith('lot:'))
      return row.late > 0 ? 'expired' : 'expiring';
    return 'short';
  }
  if (module === 'sales' && step === 'orders') return 'deliver';
  if (module === 'stock' && step === 'deliver') return 'deliver';
  if (module === 'purchasing' && step === 'orders') return 'receive';
  if (module === 'stock' && step === 'receive') return 'receive';
  if (module === 'manufacturing' || module === 'stock') {
    if (step === 'sales') return 'makeOrder';
    if (step === 'orders' || step === 'issue') {
      if (button === 'issue') return 'issue';
      if (button === 'receiveMade') return 'receiveMade';
      return 'work';
    }
  }
  return 'other';
}

/** Whether a row is about money owed rather than goods. */
export const isMoney = (kind: Kind): boolean =>
  kind === 'collect' || kind === 'pay';

export type TabKey = 'late' | 'approval' | 'open';
export const TABS: readonly TabKey[] = ['late', 'approval', 'open'];
