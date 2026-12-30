import { useListData } from '#hooks/use-list-data';

export const INSPECTION = 'dtvInspection';
export const INSPECTIONS_PATH = '/manufacturing/inspections';
export const inspectionHref = (id: string): string =>
  `${INSPECTIONS_PATH}/${encodeURIComponent(id)}`;
/** With the operation to inspect again: only an inspection of the same one takes a failure away. */
export const newInspectionHref = (
  orderId: string,
  operationId?: string | null,
): string =>
  `${INSPECTIONS_PATH}/new?${new URLSearchParams({
    order: orderId,
    ...(operationId ? { operation: operationId } : {}),
  }).toString()}`;

/** As the server has them (`server/project/dtvina/quality/types.ts`). */
export const DEFECT_KINDS = ['broken', 'overdue', 'spec', 'dirty'] as const;
export type DefectKind = (typeof DEFECT_KINDS)[number];
export type Result = 'pass' | 'fail';

export const numberOf = (value: unknown): number => Number(value) || 0;

/** `GET /api/dtv/inspections/orders/:id`. */
export interface InspectedOrder {
  readonly id: string;
  readonly number: string;
  readonly open: boolean;
  readonly itemName: string;
  readonly qty: number;
  readonly operations: readonly {
    readonly id: string;
    readonly name: string;
  }[];
  readonly salesOrders: readonly {
    readonly id: string;
    readonly number: string;
  }[];
  /** An inspection that holds the order back, else the newest. */
  readonly latest: {
    readonly id: string;
    readonly number: string;
    readonly operationId: string | null;
    readonly result: Result;
    readonly waived: boolean;
    readonly canOpen: boolean;
  } | null;
  /** The inspections that hold the order back. */
  readonly holding: readonly string[];
  readonly mayWaive: boolean;
  readonly me: string;
}

/** The work order as an inspection sees it. One read for every place of the screen that asks. */
export function useInspectedOrder(
  orderId: string,
  active = true,
): { readonly order?: InspectedOrder; readonly failed: boolean } {
  const read = useListData<{ data: InspectedOrder }>(
    `dtv/inspections/orders/${encodeURIComponent(orderId)}`,
    {
      active: active && Boolean(orderId),
      scopes: [`documents/${INSPECTION}`, 'documents/workOrder'],
    },
  );
  const order = read.data?.data;
  return {
    order: order?.id === orderId ? order : undefined,
    failed: Boolean(read.error),
  };
}

/** A defect on the form; `key` is of the form alone. */
export interface DefectRow {
  readonly key: string;
  readonly kind: DefectKind;
  readonly qty: string;
  readonly note: string;
}

export interface InspectionDraft {
  readonly orderId: string;
  readonly operationId: string;
  readonly inspectedOn: string;
  readonly inspector: string;
  readonly checkedQty: string;
  readonly failedQty: string;
  readonly result: Result;
  readonly note: string;
  readonly defects: readonly DefectRow[];
}

/** Something is wrong with what was checked, so the form asks what. */
export const asksDefects = ({
  result,
  failedQty,
}: Pick<InspectionDraft, 'result' | 'failedQty'>): boolean =>
  result === 'fail' || numberOf(failedQty) > 0;

/** What is missing, as the key of its sentence, by cell. */
export function problemsOf(
  draft: InspectionDraft,
): Readonly<Record<string, string>> {
  const found: Record<string, string> = {};
  if (!draft.orderId) found.orderId = 'order';
  if (!draft.inspectedOn) found.inspectedOn = 'day';
  if (!draft.inspector.trim()) found.inspector = 'inspector';
  if (!(numberOf(draft.checkedQty) > 0)) found.checkedQty = 'checked';
  if (numberOf(draft.failedQty) > numberOf(draft.checkedQty))
    found.failedQty = 'failed';
  if (asksDefects(draft) && !draft.defects.length) found.defects = 'defects';
  return found;
}

export function bodyOf(draft: InspectionDraft): Record<string, unknown> {
  return {
    values: {
      workOrderId: draft.orderId,
      operationId: draft.operationId || null,
      inspectedOn: draft.inspectedOn,
      inspector: draft.inspector.trim(),
      checkedQty: numberOf(draft.checkedQty),
      failedQty: numberOf(draft.failedQty),
      result: draft.result,
      note: draft.note.trim() || null,
    },
    lines: {
      defects: asksDefects(draft)
        ? draft.defects.map(({ kind, qty, note }) => ({
            values: { kind, qty: numberOf(qty), note: note.trim() || null },
          }))
        : [],
    },
  };
}
