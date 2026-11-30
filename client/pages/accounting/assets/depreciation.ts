import { createUuid, useApiClient } from '@nocobase/app-client';
import { useCallback } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';

/** The scopes a depreciation view reads: the card, the entries it made and the schedules themselves. */
export const DEPRECIATION_SCOPES = [
  'documents/asset',
  'documents/journalEntry',
] as const;

/** One row of a depreciation schedule as `GET /api/accounting/assetSchedule` answers (a row of the preview has no id). */
export interface ScheduleRowView {
  readonly id: string | null;
  readonly scheduleDate: string;
  readonly depreciationAmount: number;
  readonly accumulatedDepreciationAmount: number;
  readonly journalEntry: string | null;
  readonly shift: string | null;
  readonly booked: boolean;
}

/** The schedule of one depreciation book of a card. */
export interface ScheduleView {
  readonly id: string | null;
  readonly financeBook: string | null;
  readonly financeBookId: number;
  readonly status: 'draft' | 'active' | 'cancelled';
  readonly depreciationMethod: string | null;
  readonly rateOfDepreciation: number;
  readonly totalNumberOfDepreciations: number;
  readonly frequencyOfDepreciation: number;
  readonly expectedValueAfterUsefulLife: number;
  readonly valueAfterDepreciation: number;
  readonly dailyProrataBased: boolean;
  readonly shiftBased: boolean;
  readonly notes: string | null;
  readonly preview: boolean;
  readonly rows: readonly ScheduleRowView[];
}

/** One run of the depreciation job (`GET /api/accounting/depreciationRuns`). */
export interface DepreciationRun {
  readonly id: string;
  readonly asset: string;
  readonly scheduleId: string;
  readonly rowId: string;
  readonly scheduleDate: string;
  readonly source: string;
  readonly status: 'pending' | 'running' | 'done' | 'failed' | 'skipped';
  readonly attempts: number;
  readonly journalEntry: string | null;
  readonly error: string | null;
  readonly createdAt: string;
  readonly finishedAt: string | null;
}

/** What `POST .../bookDepreciation` answers. */
export interface BookedResult {
  readonly booked: readonly {
    readonly rowId: string;
    readonly journalEntry: string;
    readonly scheduleDate: string;
  }[];
  readonly skipped: number;
}

/** The state a schedule row is in today: its entry is made, it is due and has none, or it is still to come. */
export type RowState = 'booked' | 'due' | 'coming';

export const rowState = (row: ScheduleRowView, today: string): RowState =>
  row.booked ? 'booked' : row.scheduleDate <= today ? 'due' : 'coming';

/** Whether a "Ghi khấu hao" button belongs on the row: asset.js / asset_depreciation_schedule.js (`docstatus == 1`, no entry, date reached). */
export const canBookRow = (
  schedule: ScheduleView,
  row: ScheduleRowView,
  today: string,
): boolean =>
  schedule.status === 'active' &&
  !schedule.preview &&
  Boolean(row.id) &&
  rowState(row, today) === 'due';

/** The figures over a schedule: what it depreciates in all, what is booked and what is left to book. */
export function scheduleTotals(rows: readonly ScheduleRowView[]): {
  readonly total: number;
  readonly booked: number;
  readonly remaining: number;
} {
  const sum = (items: readonly ScheduleRowView[]): number =>
    Math.round(
      items.reduce((all, row) => all + row.depreciationAmount, 0) * 1e6,
    ) / 1e6;
  const booked = sum(rows.filter((row) => row.booked));
  const total = sum(rows);
  return { total, booked, remaining: Math.round((total - booked) * 1e6) / 1e6 };
}

/** The schedules of a card, one for each of its depreciation books. */
export function useAssetSchedules(
  assetId: string,
  enabled: boolean,
): {
  readonly schedules: readonly ScheduleView[] | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly reload: () => void;
} {
  const read = useListData<{ data: { schedules: ScheduleView[] } }>(
    `accounting/assetSchedule?asset=${encodeURIComponent(assetId)}`,
    { active: enabled && Boolean(assetId), scopes: DEPRECIATION_SCOPES },
  );
  return {
    schedules: read.data?.data.schedules,
    loading: read.loading,
    failed: Boolean(read.error),
    reload: read.reload,
  };
}

/** The runs of the depreciation job, newest first, one page at a time (`limit` and `offset`). */
export function useDepreciationRuns(
  page: number,
  size: number,
  status?: string,
): {
  readonly runs: readonly DepreciationRun[] | undefined;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly reload: () => void;
} {
  const query = new URLSearchParams({
    limit: String(size + 1),
    offset: String((page - 1) * size),
  });
  if (status) query.set('status', status);
  const read = useListData<{ data: DepreciationRun[] }>(
    `accounting/depreciationRuns?${query.toString()}`,
    { keepPreviousData: true, scopes: ['documents/asset'] },
  );
  return {
    runs: read.data?.data,
    loading: read.loading,
    failed: Boolean(read.error),
    reload: read.reload,
  };
}

/** A key that makes a write one operation: the same key, the same answer (Idempotency-Key). */
export const newOperationKey = (): string => `${Date.now()}.${createUuid()}`;

/** The reason code an API refusal carries (`ACCOUNTING_ASSET_*`), if any. */
export const reasonOf = (error: unknown): string | undefined =>
  (error as { reason?: string } | null)?.reason;

/**
 * The writes of the fixed assets that are not a plain write of a document: each sends its own Idempotency-Key and says what changed,
 * so the card, the entries and the lists read again.
 */
export function useAssetWrites(): {
  readonly bookRow: (
    assetId: string,
    body: { rowId?: string; financeBook?: string | null; date?: string },
  ) => Promise<BookedResult>;
  readonly saveRows: (
    scheduleId: string,
    rows: readonly { scheduleDate: string; depreciationAmount: number }[],
  ) => Promise<ScheduleView>;
  readonly scrap: (assetId: string, date: string) => Promise<void>;
  readonly restore: (assetId: string) => Promise<void>;
  readonly split: (
    assetId: string,
    quantity: number,
  ) => Promise<{ id: string; number: string | null }>;
  readonly makeAssets: (invoiceId: string) => Promise<readonly string[]>;
  readonly sweep: () => Promise<{
    due: number;
    booked: number;
    skipped: number;
    failed: number;
    busy: number;
  }>;
} {
  const api = useApiClient();
  const send = useCallback(
    async <T>(
      path: string,
      method: 'POST' | 'PUT',
      json: unknown,
    ): Promise<T> => {
      const { data } = await api.request<{ data: T }>({
        path,
        method,
        json,
        headers: { 'Idempotency-Key': newOperationKey() },
      });
      return data;
    },
    [api],
  );
  const changed = (extra: readonly string[] = []): void =>
    announceDataChange({
      scopes: [
        'documents/asset',
        'documents/journalEntry',
        'documents/assetMovement',
        ...extra,
      ],
    });
  return {
    bookRow: async (assetId, body) => {
      const done = await send<BookedResult>(
        `accounting/assets/${encodeURIComponent(assetId)}/bookDepreciation`,
        'POST',
        body,
      );
      changed();
      return done;
    },
    saveRows: async (scheduleId, rows) => {
      const done = await send<ScheduleView>(
        `accounting/assetSchedule/${encodeURIComponent(scheduleId)}/rows`,
        'PUT',
        { rows },
      );
      changed();
      return done;
    },
    scrap: async (assetId, date) => {
      await send(
        `accounting/assets/${encodeURIComponent(assetId)}/scrap`,
        'POST',
        { date },
      );
      changed();
    },
    restore: async (assetId) => {
      await send(
        `accounting/assets/${encodeURIComponent(assetId)}/restore`,
        'POST',
        {},
      );
      changed();
    },
    split: async (assetId, quantity) => {
      const done = await send<{ id: string; number: string | null }>(
        `accounting/assets/${encodeURIComponent(assetId)}/split`,
        'POST',
        { quantity },
      );
      changed();
      return done;
    },
    makeAssets: async (invoiceId) => {
      const done = await send<{ assets: string[] }>(
        `accounting/purchaseInvoices/${encodeURIComponent(invoiceId)}/makeAssets`,
        'POST',
        {},
      );
      changed(['documents/purchaseInvoice']);
      return done.assets;
    },
    sweep: async () => {
      const done = await send<{
        due: number;
        booked: number;
        skipped: number;
        failed: number;
        busy: number;
      }>('accounting/depreciationRuns/sweep', 'POST', {});
      changed();
      return done;
    },
  };
}
