import {
  ApiClientError,
  useApiClient,
  useSubmission,
} from '@nocobase/app-client';
import { useCallback } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

/**
 * What the screens of Thiết lập kho, Cuối kỳ kho and the stock part of Mặt hàng and Kho read from `/api/stock` and write to it
 * (docs/design/kho-ui.md, mục 6 đến 8; server `routes/stock-valuation.ts`, `routes/stock-panels.ts`). The shapes are the server's.
 */

export type PeriodStatus = 'Open' | 'Queued' | 'Running' | 'Closed' | 'Failed';

export type PeriodKind = 'month' | 'quarter' | 'year';

export interface PeriodView {
  readonly period: string;
  /** What the label is: the kind the company closes the price by (Loại công ty, đợt 3). */
  readonly periodKind?: PeriodKind;
  readonly startDate: string;
  readonly endDate: string;
  readonly status: PeriodStatus;
  readonly itemsTotal: number;
  readonly itemsDone: number;
  readonly rowsTotal: number;
  readonly provisionalValue: number;
  readonly finalValue: number;
  readonly valueChange: number | null;
  readonly closedById: string | null;
  readonly closedByName?: string | null;
  readonly closedAt: string | null;
  readonly errorLog: string | null;
  /** Where the issue rows of an open quarter or year fall, by month or quarter; the server sends it on the first rows only. */
  readonly subRows?: readonly { readonly period: string; readonly rows: number }[];
  /** Items by costing method, for the open period's card. */
  readonly methods?: Readonly<Record<string, number>>;
}

/** One month (of a quarter) or quarter (of a year) inside the preview: what closing changes in it. */
export interface SubPeriodFigure {
  readonly period: string;
  readonly rows: number;
  readonly provisionalValue: number;
  readonly finalValue: number;
  readonly delta: number;
}

/** What the period-kind choice says about the company's own figures (`stock/valuation/method-lock` → `periodFacts`). */
export interface KindFact {
  readonly current: { readonly period: string; readonly startDate: string; readonly endDate: string };
  readonly ended: readonly string[];
  readonly endedTotal: number;
}

export interface KindFacts {
  readonly today: string;
  readonly items: number;
  readonly provisionalRows: number;
  readonly provisionalSince: string | null;
  readonly kinds: Readonly<Record<PeriodKind, KindFact>>;
}

export interface PeriodBlocker {
  readonly reason: string;
  readonly message: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface PreviewEntry {
  readonly counterAccount: string;
  readonly stockAccount: string;
  readonly counterNumber: string | null;
  readonly counterName: string | null;
  readonly stockNumber: string | null;
  readonly stockName: string | null;
  readonly amount: number;
  readonly rows: number;
}

export interface PeriodPreview {
  readonly period: string;
  readonly periodKind?: PeriodKind;
  readonly subKind?: 'month' | 'quarter' | null;
  readonly subPeriods?: readonly SubPeriodFigure[];
  readonly startDate: string;
  readonly endDate: string;
  readonly status: PeriodStatus;
  readonly blockers: readonly PeriodBlocker[];
  readonly itemCount: number;
  readonly rowCount: number;
  readonly provisionalValue: number;
  readonly finalValue: number;
  readonly delta: number;
  readonly byMethod: Readonly<
    Record<string, { readonly items: number; readonly rows: number }>
  >;
  readonly topChanges: readonly {
    readonly itemCode: string;
    readonly itemName: string | null;
    readonly itemNumber: string | null;
    readonly stockAccountNumber: string | null;
    readonly method: string;
    readonly issueQty: number;
    readonly provisionalRate: number;
    readonly finalRate: number;
    readonly provisionalValue: number;
    readonly finalValue: number;
    readonly delta: number;
  }[];
  readonly factors: readonly {
    readonly itemCode: string;
    readonly itemName: string | null;
    readonly itemNumber: string | null;
    readonly stockAccountNumber: string | null;
    readonly method: string;
    readonly bookValue: number;
    readonly actualValue: number;
    readonly factor: number;
  }[];
  readonly entries: readonly PreviewEntry[];
  readonly itemErrors: readonly {
    readonly itemCode: string;
    readonly reason: string;
    readonly message: string;
  }[];
  readonly lawNotes: readonly string[];
}

export interface RetailMargin {
  readonly id: string;
  readonly warehouse: string;
  readonly itemGroup: string;
  readonly marginPercent: number;
  readonly priceList: string | null;
  readonly effectiveFrom: string;
  readonly note: string | null;
}

export interface StandardCost {
  readonly id: string;
  readonly itemCode: string;
  readonly kind: 'standard' | 'book';
  readonly rate: number;
  readonly effectiveDate: string;
  readonly note: string | null;
}

export interface AccountSource {
  readonly id: string;
  readonly number: string | null;
  readonly name: string | null;
  readonly source:
    'item' | 'itemGroup' | 'warehouse' | 'parentWarehouse' | 'company';
}

export interface BalanceRow {
  readonly itemCode: string;
  readonly itemName: string | null;
  readonly itemNumber: string | null;
  readonly uomName: string | null;
  readonly itemGroup: string | null;
  readonly itemGroupName: string | null;
  readonly uom: string | null;
  readonly warehouse: string;
  readonly warehouseName: string | null;
  readonly qty: number;
  readonly value: number;
  readonly rate: number;
  readonly lastDate: string | null;
  readonly lastVoucherType: string | null;
  readonly lastVoucherNo: string | null;
  readonly lastVoucherNumber: string | null;
}

export interface ItemPanel {
  /** `false`: the caller lacks the item's group "Giá và chi phí"; every money figure is zero and not drawn. */
  readonly priced?: boolean;
  readonly itemCode: string;
  readonly name: string | null;
  readonly itemNumber: string | null;
  readonly groupName: string | null;
  readonly uomName: string | null;
  readonly isStockItem: boolean;
  readonly hasBatchNo: boolean;
  readonly hasSerialNo: boolean;
  readonly nextBatch: string | null;
  readonly nextSerial: string | null;
  readonly hasExpiryDate: boolean;
  readonly shelfLifeInDays: number | null;
  readonly valuationMethod: string | null;
  readonly effectiveMethod: string;
  readonly endOfLife: string | null;
  readonly valuationRate: number | null;
  readonly defaultWarehouse: string | null;
  readonly ledgerRows: number;
  readonly company: {
    readonly framework: string;
    readonly inventoryMethod: string;
    readonly valuationMethod: string;
    readonly itemWiseAccounts: boolean;
  };
  readonly kind: 'material' | 'tools' | 'finished' | 'goods' | 'other';
  readonly allowedMethods: readonly string[];
  readonly stockAccount: AccountSource | null;
  readonly totalQty: number;
  readonly totalValue: number;
  readonly balances: readonly BalanceRow[];
  readonly factors: readonly {
    readonly period: string;
    readonly factor: number;
  }[];
}

export interface Layer {
  readonly date: string;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  readonly qty: number;
  readonly rate: number;
  readonly value: number;
}

export interface WarehousePanel {
  readonly priced?: boolean;
  readonly id: string;
  readonly name: string | null;
  readonly isGroup: boolean;
  readonly ledgerRows: number;
  readonly itemsWithStock: number;
  readonly totalValue: number;
  readonly children: number;
  readonly inTransitDefault: string | null;
  readonly inTransitName: string | null;
  readonly warehouseType: string | null;
  readonly parentName: string | null;
  readonly childRows: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly isGroup: boolean;
    readonly warehouseType: string | null;
    readonly itemsWithStock: number;
    readonly totalValue: number;
  }[];
  readonly company: {
    readonly itemWiseAccounts: boolean;
    readonly defaultInventoryAccount: string | null;
  };
  readonly stockAccount: AccountSource | null;
  readonly balances: readonly BalanceRow[];
  readonly moreBalances: number;
  readonly emptyItems: number;
}

/** The method names the server stores, in the order the circulars list them (`server/stock/methods.ts`). */
export const METHOD_ORDER = [
  'Specific Identification',
  'Moving Average',
  'Weighted Average (Period)',
  'FIFO',
  'Retail',
  'Standard Cost',
  'Book Rate',
] as const;

/** The key under `stockUi.methods` of a stored method name. */
export const METHOD_KEY: Readonly<Record<string, string>> = {
  'Specific Identification': 'specific',
  'Moving Average': 'movingAverage',
  'Weighted Average (Period)': 'weightedPeriod',
  FIFO: 'fifo',
  Retail: 'retail',
  'Standard Cost': 'standardCost',
  'Book Rate': 'bookRate',
};

/** The methods the server computes (`SUPPORTED_METHODS`); the specific identification (K1c) needs the item kept by batch. */
export const SUPPORTED_METHODS: readonly string[] = METHOD_ORDER;

/** Stored month `2026-11` as `11/2026`. */
/** The kind a period label is written as: `YYYY-MM`, `YYYY-Qn` or `YYYY`, and the number it is named by (the month, the quarter or the year). */
export function periodParts(period: string): {
  readonly kind: PeriodKind;
  readonly n: string;
} {
  if (/^\d{4}-Q\d$/u.test(period))
    return { kind: 'quarter', n: period.slice(6) };
  if (/^\d{4}$/u.test(period)) return { kind: 'year', n: period };
  return { kind: 'month', n: String(Number(period.slice(5, 7))) };
}

export function monthText(period: string): string {
  const [year, month] = period.split('-');
  return `${month}/${year}`;
}

/** A number as the language writes it (1.842.000 in Vietnamese); `digits` is the most decimals kept. */
export function numberText(
  value: number,
  language: string,
  digits = 0,
): string {
  return new Intl.NumberFormat(
    language.toLowerCase().startsWith('vi') ? 'vi-VN' : language,
    {
      maximumFractionDigits: digits,
    },
  )
    .format(Math.abs(value) < 5e-10 ? 0 : value)
    .replace('-', '−');
}

/** A signed difference: "+1.842.000" or "−624.000"; nothing sign-less for zero. */
export function signedText(
  value: number,
  language: string,
  digits = 0,
): string {
  const text = numberText(Math.abs(value), language, digits);
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

/**
 * A write to `/api/stock` with the operation key the submission provider gives (AGENTS.md, "Standard submissions"); a refusal is
 * thrown as the `ApiClientError` the server sent, after the submission settles. Announces the scopes it changed.
 */
export function useStockWrite(): <T>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  json?: Record<string, unknown>,
  scopes?: readonly string[],
) => Promise<T | undefined> {
  const api = useApiClient();
  const submission = useSubmission();
  return useCallback(
    async <T>(
      method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
      path: string,
      json?: Record<string, unknown>,
      scopes: readonly string[] = [],
    ): Promise<T | undefined> => {
      try {
        const done = await submission.run(
          { path, body: json ?? {}, method },
          (key, signal) =>
            api.request<{ data?: T }>({
              path,
              method,
              ...(json ? { json } : {}),
              headers: { 'Idempotency-Key': key },
              signal,
            }),
        );
        if (!done) return undefined;
        if (scopes.length) announceDataChange({ scopes: [...scopes] });
        return done.data;
      } catch (error) {
        settleSubmission(submission, error);
        throw error;
      }
    },
    [api, submission],
  );
}

export const isRefusal = (error: unknown): error is ApiClientError =>
  error instanceof ApiClientError;

/** What the stock part of a warehouse's drawer reads (`GET stock/warehouses/:id/panel`). */
export interface WarehousePanel {
  readonly id: string;
  readonly name: string | null;
  readonly isGroup: boolean;
  readonly ledgerRows: number;
  readonly itemsWithStock: number;
  readonly totalValue: number;
  readonly children: number;
  readonly inTransitDefault: string | null;
  readonly company: {
    readonly itemWiseAccounts: boolean;
    readonly defaultInventoryAccount: string | null;
  };
  readonly stockAccount: AccountSource | null;
  readonly balances: readonly BalanceRow[];
  readonly moreBalances: number;
  readonly emptyItems: number;
}
