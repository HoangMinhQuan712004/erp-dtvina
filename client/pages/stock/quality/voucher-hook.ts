import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';

import { QUALITY_KEY, QUALITY_PATH } from './config.js';

export interface QualityRowState {
  readonly index: number;
  readonly lineId: string;
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly batchNo: string | null;
  readonly required: boolean;
  readonly inspection: {
    readonly id: string;
    readonly number: string | null;
    readonly docStatus: string;
    readonly result: string | null;
  } | null;
  readonly problems: readonly { readonly kind: string; readonly blocks: boolean }[];
  readonly recent: {
    readonly total: number;
    readonly rejected: number;
    readonly parameters: readonly string[];
  } | null;
}

export interface VoucherQualityState {
  readonly inspected: boolean;
  readonly direction: 'Incoming' | 'Outgoing';
  readonly settings: {
    readonly notSubmitted: 'Stop' | 'Warn';
    readonly rejected: 'Stop' | 'Warn';
    readonly allowAfter: boolean;
  };
  readonly rows: readonly QualityRowState[];
  readonly counts: {
    readonly required: number;
    readonly passed: number;
    readonly failed: number;
    readonly pending: number;
  };
}

export interface VoucherQuality {
  readonly type: string;
  readonly id: string;
  readonly state: VoucherQualityState;
}

/**
 * What a voucher's rows need of the quality inspection (`GET /api/stock/quality/voucher`): which rows are inspected, by which check and
 * what holds the approval back. `undefined` while the switch is off, the voucher is new, or nothing on it is inspected, so the screen
 * draws no column and no box at all.
 */
export function useVoucherQuality(
  type: string,
  id: string | undefined,
  refresh: number | string = 0,
): VoucherQuality | undefined {
  const off = useFeatureOff('qualityInspection');
  const read = useListData<{ data: VoucherQualityState | null }>(
    `stock/quality/voucher?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id ?? '')}&v=${refresh}`,
    {
      active: !off && Boolean(id),
      scopes: ['stock/quality', `documents/${QUALITY_KEY}`, `documents/${type}`],
    },
  );
  const state = read.data?.data;
  if (off || !id || !state || !state.inspected) return undefined;
  return { type, id, state };
}

/** The address that opens a new check already pointing at one row of a voucher. */
export const newInspectionHref = (
  quality: VoucherQuality,
  row: QualityRowState,
): string => {
  const query = new URLSearchParams({
    type: quality.type,
    id: quality.id,
    row: row.lineId,
    item: row.itemCode,
  });
  return `${QUALITY_PATH}/new?${query.toString()}`;
};

