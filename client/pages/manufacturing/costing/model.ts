/**
 * Giá thành kỳ on the client (docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md, mock gia-thanh-*): the cost of each work order in a period.
 * The server works every figure out (`POST /api/manufacturing/costings/:id/run`); the screen draws them and takes the one thing a person
 * writes, the work in progress left at the end of the period.
 */
export const COSTING_KEY = 'productionCosting';
export const COSTING_PATH = '/manufacturing/costings';

/** The columns of a costing line the server writes (the money ones are in the group "Giá và chi phí"). */
export interface CostingLine {
  readonly id: string;
  readonly workOrderId: string;
  /** The order's number and the product's name as they were when the costing was run. */
  readonly workOrderNumber?: string | null;
  readonly itemName?: string | null;
  readonly itemId?: string | null;
  readonly uomId?: string | null;
  readonly openingWipValue?: number | string | null;
  readonly directMaterialCost?: number | string | null;
  readonly directLaborCost?: number | string | null;
  readonly overheadCost?: number | string | null;
  readonly excessLossValue?: number | string | null;
  readonly excessLossQty?: number | string | null;
  readonly completedQty?: number | string | null;
  readonly lossQty?: number | string | null;
  readonly totalCost?: number | string | null;
  readonly endingWipQty?: number | string | null;
  readonly endingWipMaterialPercent?: number | string | null;
  readonly endingWipLaborPercent?: number | string | null;
  readonly endingWipOverheadPercent?: number | string | null;
  readonly openingWipMaterial?: number | string | null;
  readonly openingWipLabor?: number | string | null;
  readonly openingWipOverhead?: number | string | null;
  readonly endingWipMaterial?: number | string | null;
  readonly endingWipLabor?: number | string | null;
  readonly endingWipOverhead?: number | string | null;
  readonly endingWipValue?: number | string | null;
  readonly actualUnitCost?: number | string | null;
  readonly provisionalUnitCost?: number | string | null;
  readonly provisionalCost?: number | string | null;
  readonly variance?: number | string | null;
  readonly unabsorbedOverhead?: number | string | null;
  readonly workHours?: number | string | null;
}

/** What `GET /manufacturing/costings/:id/books` answers: the cost cards (S37-DN, S18-DNN) and the ledgers the costing keeps. */
export interface CardRow {
  readonly total: number;
  readonly material: number;
  readonly labor: number;
  readonly overhead: number;
}

export interface CostCard {
  readonly itemId: string | null;
  readonly itemName: string;
  readonly orders: readonly { readonly id: string; readonly number: string }[];
  readonly completedQty: number;
  readonly opening: CardRow;
  readonly incurred: CardRow;
  readonly cost: CardRow;
  readonly ending: CardRow;
}

export interface CostBooks {
  readonly framework: 'tt99' | 'tt133';
  readonly from: string;
  readonly to: string;
  readonly costCenterName: string | null;
  readonly cards: readonly CostCard[];
  readonly capacity: {
    readonly hours: number;
    readonly normalHours: number;
  } | null;
  readonly accounts: readonly {
    readonly number: string;
    readonly name: string;
  }[];
}

export interface LedgerLine {
  readonly postingDate: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string;
  readonly remarks: string;
  readonly contra: string;
  readonly debit: number;
  readonly credit: number;
}

export interface CostLedger {
  readonly account: string;
  readonly accountName: string;
  readonly opening: number;
  readonly lines: readonly LedgerLine[];
  readonly debit: number;
  readonly credit: number;
  readonly closing: number;
}
