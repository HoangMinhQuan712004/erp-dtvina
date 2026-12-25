/** The finished goods of a work order of several items, read from its record: how far each is at each operation. */
import { textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';
import { stepsOfRows, type FlowStep } from '../flow/model.js';
import { progressOf, type Progress } from '../job-card/progress.js';

export type Row = Readonly<Record<string, unknown>>;

export const rowsOf = (record: Row, key: string): readonly Row[] =>
  (record.lines as Record<string, readonly Row[]> | undefined)?.[key] ?? [];

export const isMultiRecord = (record: Row): boolean =>
  rowsOf(record, 'products').length > 0;

export interface Part {
  readonly orderId: string;
  readonly number: string;
  readonly qty: number;
}

/** The sales order lines a finished good is made for. */
export const partsOf = (product: Row): readonly Part[] => {
  const text = textOf(product.orderParts);
  return text ? (JSON.parse(text) as Part[]) : [];
};

const round = (value: number): number =>
  Math.max(0, Math.round(value * 1e6) / 1e6);

/**
 * The operations all the finished goods go through: the steps (those of the first good, their rows are the same for all), and
 * each good's own row and progress at one of them.
 */
export function mergedSteps(record: Row): {
  readonly steps: readonly FlowStep[];
  readonly rowOf: (step: FlowStep, product: Row) => Row | undefined;
  readonly progress: (step: FlowStep, product: Row) => Progress;
} {
  const products = rowsOf(record, 'products');
  const operations = rowsOf(record, 'operations');
  const of = (productId: unknown): readonly Row[] =>
    operations.filter((row) => row.workOrderProductId === productId);
  const first = of(products[0]?.id);
  const steps = stepsOfRows(
    first.map((row) => ({
      key: textOf(row.id),
      values: Object.fromEntries(
        [
          'sequence',
          'previousSteps',
          'operationId',
          'workstationId',
          'timeInMins',
        ].map((name) => [name, textOf(row[name])]),
      ),
    })),
  );
  const sequenceOf = new Map(
    first.map((row) => [textOf(row.id), numberOf(row.sequence)]),
  );
  const rowOf = (step: FlowStep, product: Row): Row | undefined =>
    of(product.id).find(
      (row) => numberOf(row.sequence) === sequenceOf.get(step.key),
    );
  const byKey = new Map(steps.map((step) => [step.key, step]));
  return {
    steps,
    rowOf,
    progress: (step, product) =>
      progressOf(
        step.previous.map((key) => rowOf(byKey.get(key)!, product)),
        rowOf(step, product),
        numberOf(product.qty),
      ),
  };
}

/** Made at every operation of the good and not yet brought into the warehouse. */
export function toReceive(record: Row, product: Row): number {
  const rows = rowsOf(record, 'operations').filter(
    (row) => row.workOrderProductId === product.id,
  );
  const made = rows.length
    ? Math.min(...rows.map((row) => numberOf(row.completedQty)))
    : record.skipTransfer ||
        !rowsOf(record, 'items').length ||
        rowsOf(record, 'items').some((row) => numberOf(row.transferredQty) > 0)
      ? numberOf(product.qty) - numberOf(product.processLossQty)
      : 0;
  return round(made - numberOf(product.producedQty));
}

export const stillToMake = (product: Row, row: Row | undefined): number =>
  textOf(row?.status) === 'completed'
    ? 0
    : round(
        numberOf(product.qty) -
          numberOf(row?.completedQty) -
          numberOf(row?.processLossQty),
      );

/** The unit of all the goods; `''` when they differ. */
export const oneUnit = (products: readonly Row[]): string => {
  const units = new Set(products.map((row) => textOf(row.uomId)));
  return units.size === 1 ? [...units][0] : '';
};

/** What all the items together have done at an operation, and whether any item has something to work on there. */
export function stepTotals(
  record: Row,
  merged: ReturnType<typeof mergedSteps>,
  step: FlowStep,
): {
  readonly done: number;
  readonly finished: boolean;
  readonly open: boolean;
} {
  const products = rowsOf(record, 'products');
  const rows = products.map((product) => merged.rowOf(step, product));
  return {
    done: rows.reduce((sum, row) => sum + numberOf(row?.completedQty), 0),
    finished: rows.every((row) => textOf(row?.status) === 'completed'),
    open: products.some(
      (product) => merged.progress(step, product).available > 0,
    ),
  };
}

/** The operation to write on now: the first that is not finished and has something to work on. */
export function currentStep(record: Row): FlowStep | undefined {
  if (
    [
      'draft',
      'review',
      'returned',
      'closed',
      'cancelled',
      'paused',
      'completed',
    ].includes(textOf(record.status))
  )
    return undefined;
  const merged = mergedSteps(record);
  return merged.steps.find((step) => {
    const at = stepTotals(record, merged, step);
    return !at.finished && at.open;
  });
}
