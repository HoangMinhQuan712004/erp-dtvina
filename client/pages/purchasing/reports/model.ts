import { useApiClient, usePageBreadcrumb } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { companyToday } from '#lib/company-day';

import { useExcelExport } from '#components/excel/use-excel-export';
import { useListData } from '#hooks/use-list-data';

import { INVOICE_PATH } from '../invoice/goods-model.js';
import { ORDER_PATH, RECEIPT_PATH } from '../config.js';
import { REQUEST_PATH } from '../request/model.js';

/**
 * What the report screens of Mua hàng share (MH4f; docs/design/mua-hang-ui.md): the six reports of `GET
 * /api/purchasing/reports/:report`, the filters kept on the URL and remembered for the person, the Excel file made in the
 * background, and the address of the document a row came from. The shapes are the server's (`server/purchasing/buying-reports.ts`).
 */

export type ReportKey =
  | 'openOrders'
  | 'openRequests'
  | 'unbilledReceipts'
  | 'itemHistory'
  | 'analysis'
  | 'quotationComparison';

export type Params = Readonly<Record<string, string>>;

export interface ReportRow {
  readonly id: string;
  readonly [key: string]:
    string | number | boolean | null | undefined | readonly (number | null)[];
}

export interface ReportColumnInfo {
  readonly key: string;
  readonly kind: 'text' | 'date' | 'qty' | 'money' | 'flag';
  readonly price?: boolean;
}

export interface ReportData {
  readonly report: ReportKey;
  readonly columns: readonly (ReportColumnInfo | string)[];
  readonly rows: readonly ReportRow[];
  readonly total: number;
  readonly capped: boolean;
  readonly cap: number;
  readonly totals: Readonly<Record<string, number | null>>;
  readonly nextCursor: string | null;
}

/** Rows a page of a report holds; "Xem thêm" reads the next ones by the server's cursor. */
export const PAGE = 100;

/** The company's day (UTC+7), never the UTC day: from 00:00 to 07:00 in Vietnam the UTC day is still yesterday (client/lib/company-day.ts). */
export const today = (now: Date = new Date()): string => companyToday(now);
export const monthStart = (): string => `${today().slice(0, 7)}-01`;
export const yearStart = (): string => `${today().slice(0, 4)}-01-01`;

/**
 * The filters of a report as the URL holds them (a value equal to its default is not written, so a bare address is the default
 * view). A person's last filters of each report are kept in this browser, under the person and the report, and a bare address
 * opens with them: coming back to the report finds it as it was left.
 */
export function useReportParams(
  report: string,
  defaults: Params,
): {
  readonly params: Params;
  readonly set: (patch: Record<string, string | undefined>) => void;
  readonly clear: () => void;
} {
  const [search, setSearch] = useSearchParams();
  const { session } = useAuthentication();
  const userId = session?.user.id;
  const storeKey = userId ? `erp:purchasing-report:${userId}:${report}` : null;
  const defaultsKey = JSON.stringify(defaults);
  const restoredRef = useRef(false);

  // A bare address takes what the person left last time, once, before the first read.
  useEffect(() => {
    if (restoredRef.current || !storeKey) return;
    restoredRef.current = true;
    if (Array.from(search.keys()).some((key) => key in defaults)) return;
    let kept: unknown;
    try {
      const raw = localStorage.getItem(storeKey);
      kept = raw ? JSON.parse(raw) : null;
    } catch {
      return;
    }
    if (!kept || typeof kept !== 'object') return;
    const next = new URLSearchParams(search);
    for (const [key, value] of Object.entries(kept)) {
      if (key in defaults && typeof value === 'string' && value)
        next.set(key, value);
    }
    if (next.toString() !== search.toString())
      setSearch(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- once per person and report
  }, [storeKey]);

  const params = useMemo(() => {
    const out: Record<string, string> = { ...defaults };
    for (const key of Object.keys(defaults)) {
      const value = search.get(key);
      if (value !== null) out[key] = value;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- `defaults` is a literal that changes only with the day
  }, [search, defaultsKey]);

  useEffect(() => {
    if (!storeKey || !restoredRef.current) return;
    const changed = Object.fromEntries(
      Object.entries(params).filter(([key, value]) => value !== defaults[key]),
    );
    try {
      if (Object.keys(changed).length)
        localStorage.setItem(storeKey, JSON.stringify(changed));
      else localStorage.removeItem(storeKey);
    } catch {
      // Storage refused: the filters live on the URL only.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
  }, [params, storeKey]);

  const set = useCallback(
    (patch: Record<string, string | undefined>) =>
      setSearch(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(patch)) {
            if (value === undefined || value === '' || value === defaults[key])
              next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps
    [setSearch, defaultsKey],
  );
  const clear = useCallback(() => {
    setSearch({}, { replace: true });
    if (storeKey) {
      try {
        localStorage.removeItem(storeKey);
      } catch {
        // Nothing kept to forget.
      }
    }
  }, [setSearch, storeKey]);
  return { params, set, clear };
}

const SCOPES = [
  'documents/purchaseOrder',
  'documents/materialRequest',
  'documents/purchaseReceipt',
  'documents/purchaseInvoice',
  'documents/supplierQuotation',
] as const;

/**
 * One read of `/api/purchasing/reports/<report>` for the filters, plus the pages a person asked for with "Xem thêm". `rows` is
 * every page read so far; changing a filter starts again from the first page.
 */
export function useBuyingReport(
  report: ReportKey,
  query: Params,
  options: { readonly active?: boolean } = {},
) {
  const api = useApiClient();
  const search = new URLSearchParams(
    Object.entries({ ...query, limit: String(PAGE) }).filter(
      ([, value]) => value !== '',
    ),
  );
  search.sort();
  const path = `purchasing/reports/${report}?${search.toString()}`;
  const read = useListData<{ data: ReportData }>(path, {
    keepPreviousData: true,
    active: options.active ?? true,
    scopes: [...SCOPES],
  });
  const first = read.data?.data;
  const [more, setMore] = useState<{
    readonly path: string;
    readonly rows: readonly ReportRow[];
    readonly cursor: string | null;
    readonly loading: boolean;
  }>({ path, rows: [], cursor: null, loading: false });
  // The pages after the first belong to the path they were read for.
  const extra = more.path === path ? more : null;
  const cursor = extra ? extra.cursor : (first?.nextCursor ?? null);
  const loadMore = useCallback(async () => {
    if (!first || !cursor) return;
    setMore((current) => ({
      path,
      rows: current.path === path ? current.rows : [],
      cursor,
      loading: true,
    }));
    try {
      const reply = await api.request<{ data: ReportData }>({
        path: `${path}&cursor=${encodeURIComponent(cursor)}`,
      });
      setMore((current) => ({
        path,
        rows: [
          ...(current.path === path ? current.rows : []),
          ...reply.data.rows,
        ],
        cursor: reply.data.nextCursor,
        loading: false,
      }));
    } catch {
      setMore((current) => ({ ...current, loading: false }));
    }
  }, [api, cursor, first, path]);
  const rows = useMemo(
    () => [...(first?.rows ?? []), ...(extra?.rows ?? [])],
    [first, extra],
  );
  return {
    data: first,
    rows,
    hasMore: Boolean(cursor),
    loadingMore: Boolean(extra?.loading),
    loadMore,
    loading: read.loading,
    error: read.error,
    retry: read.reload,
    path,
  };
}

/** Where a document of Mua hàng opens, or `undefined` for one that has no screen of its own. */
export function documentPath(
  type: string,
  id: string | null | undefined,
): string | undefined {
  if (!id) return undefined;
  const at = encodeURIComponent(id);
  if (type === 'purchaseOrder') return `${ORDER_PATH}/${at}`;
  if (type === 'purchaseReceipt') return `${RECEIPT_PATH}/${at}`;
  if (type === 'purchaseInvoice') return `${INVOICE_PATH}/${at}`;
  if (type === 'materialRequest') return `${REQUEST_PATH}/${at}`;
  if (type === 'supplierQuotation') return `/purchasing/quotations/${at}`;
  return undefined;
}

const EXPORT_FILTERS: ReadonlySet<string> = new Set([
  'from',
  'to',
  'supplier',
  'item',
  'itemGroup',
  'by',
  'period',
  'docType',
  'measure',
  'warehouse',
  'purpose',
  'onlyLate',
  'detail',
]);

/** "Xuất Excel" of a report: made in the background on the jobs service, the dialog follows it and the file downloads. */
export function useBuyingExport(
  report: ReportKey,
  filters: Params,
  label: string,
) {
  const { i18n } = useTranslation();
  const exporter = useExcelExport();
  const start = useCallback(async () => {
    const language = i18n.language.startsWith('vi')
      ? 'vi-VN'
      : i18n.language.startsWith('zh')
        ? 'zh-CN'
        : 'en-US';
    // The server's body is strict: the filters it knows, flags as booleans, and the language.
    const body: Record<string, unknown> = { language };
    for (const [key, value] of Object.entries(filters)) {
      if (value === '' || !EXPORT_FILTERS.has(key)) continue;
      body[key] = value === 'true' ? true : value === 'false' ? false : value;
    }
    await exporter.start(`purchasing/reports/${report}/export`, body, label);
  }, [exporter, filters, i18n.language, label, report]);
  const orders = useDocumentCan('purchaseOrder', 'export').can;
  const receipts = useDocumentCan('purchaseReceipt', 'export').can;
  const invoices = useDocumentCan('purchaseInvoice', 'export').can;
  return {
    can: orders || receipts || invoices,
    start,
    dialog: exporter.dialog,
  };
}

/** A quantity as people read it: the viewer's thousands, at most four decimals. */
export function figure(
  value: number | null | undefined,
  language: string,
  digits = 0,
): string {
  if (value === null || value === undefined) return '';
  return new Intl.NumberFormat(
    language.toLowerCase().startsWith('vi') ? 'vi-VN' : language,
    { maximumFractionDigits: digits },
  )
    .format(Math.abs(value) < 5e-10 ? 0 : value)
    .replace('-', '−');
}

export function dayText(value: unknown): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(
    typeof value === 'string' ? value : '',
  );
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

/** The trail of a report page, "Mua hàng > Báo cáo > <page>"; the home of the reports ends at "Tổng quan". */
export function useBuyingBreadcrumb(title: string | null): void {
  const { t } = useTranslation();
  usePageBreadcrumb([
    { label: t('catalogs.modules.purchasing.title'), to: '/purchasing' },
    {
      label: t('moduleMap.groups.reports'),
      ...(title ? { to: '/purchasing/reports' } : {}),
    },
    ...(title ? [{ label: t(title) }] : []),
  ]);
}

/** The head of a period column: `2026-12` is "12/2026", `2026-Q4` is "Q4/2026", `2026` stays. */
export function periodLabel(key: string): string {
  const month = /^(\d{4})-(\d{2})$/u.exec(key);
  if (month) return `${month[2]}/${month[1]}`;
  const quarter = /^(\d{4})-Q(\d)$/u.exec(key);
  if (quarter) return `Q${quarter[2]}/${quarter[1]}`;
  return key;
}

/** The months of the line as "07/26": the server sends them as `2026-07`. */
export const monthLabel = (month: string): string =>
  `${month.slice(5, 7)}/${month.slice(2, 4)}`;

/** The key of a column the server describes either as a name or as an object. */
export const columnKey = (column: ReportColumnInfo | string): string =>
  typeof column === 'string' ? column : column.key;
