import type { LineDraft } from '../../../pages/catalogs/form-model.js';

export const COSTING = 'dtvCosting';
export const COSTINGS_PATH = '/sales/costings';
export const costingHref = (id: string): string =>
  `${COSTINGS_PATH}/${encodeURIComponent(id)}`;

/** The groups of cost in the order of the paper, each with its colour in the mix. */
export const COST_GROUPS = ['mat', 'add', 'depr', 'labor', 'mgmt'] as const;
export type CostGroup = (typeof COST_GROUPS)[number];

/** The four figures of the card: the two kinds of material are one. */
export const FIGURES: readonly {
  readonly key: 'material' | 'labor' | 'depr' | 'mgmt';
  readonly groups: readonly CostGroup[];
  readonly colour: string;
}[] = [
  { key: 'material', groups: ['mat', 'add'], colour: 'bg-tone-blue' },
  { key: 'labor', groups: ['labor'], colour: 'bg-tone-green' },
  { key: 'depr', groups: ['depr'], colour: 'bg-tone-amber' },
  { key: 'mgmt', groups: ['mgmt'], colour: 'bg-tone-violet' },
];

export const numberOf = (value: unknown): number => Number(value) || 0;

export const lineAmount = (row: LineDraft): number =>
  numberOf(row.values.qty) * numberOf(row.values.price);

export const amountOf = (
  rows: readonly LineDraft[],
  groups: readonly string[] = COST_GROUPS,
): number =>
  rows
    .filter((row) => groups.includes(row.values.group ?? ''))
    .reduce((sum, row) => sum + lineAmount(row), 0);

/** As the server prices the quotation (`server/project/dtvina/costing/formula.ts`), so the slider shows what will be written. */
export const priceOf = (unitCost: number, margin: number): number =>
  Math.round((unitCost * (1 + margin / 100)) / 100) * 100;

export interface SuggestedLine {
  readonly group: CostGroup;
  readonly itemId?: string | null;
  readonly workstationId?: string | null;
  readonly name: string;
  readonly basis: string;
  readonly qty: number;
  readonly price: number;
}
export interface Suggestion {
  readonly bomId: string | null;
  readonly lot: number;
  readonly lines: readonly SuggestedLine[];
}

const text = (value: string | number | null | undefined): string =>
  value == null ? '' : String(value);

export const rowOf = (line: SuggestedLine, key: string): LineDraft => ({
  key,
  values: {
    group: line.group,
    itemId: text(line.itemId),
    workstationId: text(line.workstationId),
    name: line.name,
    basis: line.basis,
    qty: text(line.qty),
    price: text(line.price),
  },
});
