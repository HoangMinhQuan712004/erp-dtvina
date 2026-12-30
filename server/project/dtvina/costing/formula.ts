import { roundTo } from '../../../accounting/posting-math.js';

/**
 * What one piece costs before it is made, as the demo the owner approved works it out (`CostKit` of its `data-crm.js`): five
 * groups of lines, each a quantity times a price, for one unit of the product. Pure: `suggest.ts` reads what goes in.
 */
export const COST_GROUPS = ['mat', 'add', 'depr', 'labor', 'mgmt'] as const;
export type CostGroup = (typeof COST_GROUPS)[number];

export interface CostLine {
  readonly group: CostGroup;
  readonly itemId?: string | null;
  readonly workstationId?: string | null;
  readonly name: string;
  readonly basis: string;
  readonly qty: number;
  readonly price: number;
}

/** The figures of the workshop. `a + b × kilograms of one piece`, in đồng, to the hundred. */
export const COST_RATES = {
  electricity: [900, 1500],
  water: [150, 250],
  rent: [600, 1200],
  /** The foreman and the inspectors. */
  lead: [500, 600],
  /** Everything else of managing, of what the material costs. */
  otherShare: 0.045,
  /**
   * An hour of the person at a machine. The hourly rate of a station with a machine holds both: this much is labour and the rest
   * wears the machine. The demo has a piece rate of each operation and the capacity of each machine, which nothing here keeps.
   */
  operatorHour: 45_000,
} as const;

/** The item groups that are the product itself or go round it; every other material is a tool, a part or a consumable. */
export const MAIN_GROUPS: readonly string[] = [
  'Phôi kim loại',
  'Nguyên vật liệu',
  'Bao gói',
];

export const round100 = (value: number): number =>
  Math.round(value / 100) * 100;
const byWeight = ([base, perKilo]: readonly [number, number], kilos: number) =>
  round100(base + perKilo * kilos);
/** Lines keep four decimals of a quantity, as the demo's. */
const fine = (value: number): number => roundTo(value, 4);

export const amountOf = (
  lines: readonly Pick<CostLine, 'group' | 'qty' | 'price'>[],
  ...groups: readonly CostGroup[]
): number =>
  lines
    .filter((line) => groups.includes(line.group))
    .reduce((sum, line) => sum + line.qty * line.price, 0);

export interface CostTotals {
  readonly matTotal: number;
  readonly addTotal: number;
  readonly deprTotal: number;
  readonly laborTotal: number;
  readonly mgmtTotal: number;
  readonly unitCost: number;
  readonly lotTotal: number;
}

export function totalsOf(
  lines: readonly Pick<CostLine, 'group' | 'qty' | 'price'>[],
  lot: number,
): CostTotals {
  const of = (group: CostGroup) => roundTo(amountOf(lines, group), 2);
  const unitCost = roundTo(amountOf(lines, ...COST_GROUPS), 2);
  return {
    matTotal: of('mat'),
    addTotal: of('add'),
    deprTotal: of('depr'),
    laborTotal: of('labor'),
    mgmtTotal: of('mgmt'),
    unitCost,
    lotTotal: roundTo(unitCost * lot, 2),
  };
}

/** The price a quotation starts from: the cost and the margin on it, to the hundred. */
export const priceOf = (unitCost: number, margin: number): number =>
  round100(unitCost * (1 + margin / 100));

/** How many pieces a cost is counted over when nobody says: heavy goods are made in smaller lots. */
export const lotOf = (kilos: number): number => (kilos >= 2 ? 500 : 2000);

export interface CostSource {
  /** Kilograms of one piece. */
  readonly kilos: number;
  readonly unit: string;
  /** The materials of the bill, for one piece. */
  readonly materials: readonly {
    readonly itemId: string;
    readonly name: string;
    readonly group: string;
    readonly unit: string;
    readonly qty: number;
    readonly price: number;
  }[];
  /** The operations of the bill, for one piece. */
  readonly operations: readonly {
    readonly name: string;
    readonly workstationId: string;
    readonly station: string;
    readonly hasMachine: boolean;
    readonly hourRate: number;
    readonly minutes: number;
  }[];
}

/** The lines are written on a paper of a Vietnamese workshop, so their words are not translated. */
export function suggestLines(source: CostSource): CostLine[] {
  const { kilos } = source;
  const shared = `Phân bổ / ${source.unit}`;
  const materials = source.materials.map((one): CostLine => ({
    group: MAIN_GROUPS.includes(one.group) ? 'mat' : 'add',
    itemId: one.itemId,
    name: one.name,
    basis: one.unit,
    qty: fine(one.qty),
    price: roundTo(one.price, 2),
  }));
  // One line a machine, however many operations it has.
  const machines = new Map<string, CostLine>();
  const labor: CostLine[] = [];
  for (const one of source.operations) {
    const hours = one.minutes / 60;
    const wage = one.hasMachine
      ? Math.min(one.hourRate, COST_RATES.operatorHour)
      : one.hourRate;
    labor.push({
      group: 'labor',
      name: `Nhân công ${one.name.toLocaleLowerCase('vi')}`,
      basis: 'Giờ công',
      qty: fine(hours),
      price: wage,
    });
    if (!(one.hourRate > wage)) continue;
    const before = machines.get(one.workstationId);
    machines.set(one.workstationId, {
      group: 'depr',
      workstationId: one.workstationId,
      name: one.station,
      basis: 'Giờ máy',
      qty: fine((before?.qty ?? 0) + hours),
      price: one.hourRate - wage,
    });
  }
  labor.push({
    group: 'labor',
    name: 'Lương tổ trưởng, KCS phân bổ',
    basis: shared,
    qty: 1,
    price: byWeight(COST_RATES.lead, kilos),
  });
  const managing = (name: string, price: number, basis = shared): CostLine => ({
    group: 'mgmt',
    name,
    basis,
    qty: 1,
    price,
  });
  return [
    ...materials,
    ...machines.values(),
    ...labor,
    managing('Tiền điện', byWeight(COST_RATES.electricity, kilos)),
    managing('Tiền nước', byWeight(COST_RATES.water, kilos)),
    managing('Thuê mặt bằng', byWeight(COST_RATES.rent, kilos)),
    managing(
      'Chi phí quản lý khác',
      round100(amountOf(materials, 'mat', 'add') * COST_RATES.otherShare),
      '4,5% nguyên vật liệu',
    ),
  ];
}
