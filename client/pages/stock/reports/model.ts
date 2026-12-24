import { useApiClient, usePageBreadcrumb } from '@nocobase/app-client';
import {
  useAuthorizationClient,
  useAuthorizationRevision,
} from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import {
  canAccess,
  useDocumentCan,
} from '../../../routing/document-view-access.js';
import { useExcelExport } from '#components/excel/use-excel-export';
import { useListData } from '#hooks/use-list-data';
import { companyToday } from '#lib/company-day';

import { PAPER_PATH, type PaperType } from '../../manufacturing/paper/model.js';
import { COUNT_PATH, ENTRY_PATH } from '../voucher-config.js';

/**
 * What the screens of Sổ kho, Tồn kho, the two books and the comparison share (K3; docs/design/kho-ui.md, mục 3 đến 5): the filters on the
 * URL, the one read of a report, the address of a voucher and the Excel file. The shapes are the server's (`server/stock/reports*.ts`).
 */

export type Params = Readonly<Record<string, string>>;

/** The filters of a report as the URL holds them: a value equal to its default is not written, so a bare address is the default view. */
export function useReportParams(defaults: Params): {
  readonly params: Params;
  readonly set: (patch: Record<string, string | undefined>) => void;
  readonly clear: () => void;
} {
  const [search, setSearch] = useSearchParams();
  const defaultsKey = JSON.stringify(defaults);
  const params = useMemo(() => {
    const out: Record<string, string> = { ...defaults };
    for (const key of Object.keys(defaults)) {
      const value = search.get(key);
      if (value !== null) out[key] = value;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `defaults` is a literal that changes only with the day
  }, [search, defaultsKey]);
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
          // A filter changed: the page starts again.
          if (!('page' in patch)) next.delete('page');
          return next;
        },
        { replace: true },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setSearch, defaultsKey],
  );
  const clear = useCallback(
    () => setSearch({}, { replace: true }),
    [setSearch],
  );
  return { params, set, clear };
}

/** One read of `/api/stock/reports/<kind>` for the filters; `null` kind pauses it. */
export function useStockReport<T>(
  kind: string,
  query: Params,
  options: { readonly keepPrevious?: boolean; readonly active?: boolean } = {},
) {
  const search = new URLSearchParams(
    Object.entries(query).filter(([, value]) => value !== ''),
  );
  search.sort();
  const path = `stock/reports/${kind}${search.size ? `?${search.toString()}` : ''}`;
  const read = useListData<{ data: T }>(path, {
    keepPreviousData: options.keepPrevious ?? true,
    active: options.active ?? true,
    scopes: [
      'stock/entries',
      'stock/reconciliations',
      'documents/stockEntry',
      'documents/stockReconciliation',
    ],
  });
  return {
    data: read.data?.data,
    loading: read.loading,
    error: read.error,
    retry: read.reload,
    path,
  };
}

/** Where a ledger row's voucher opens, or `undefined` for a voucher that has no screen of its own yet (an invoice opens from its own list). */
export function voucherPath(type: string, id: string): string | undefined {
  if (type === 'stockEntry') return `${ENTRY_PATH}/${encodeURIComponent(id)}`;
  if (type === 'stockReconciliation')
    return `${COUNT_PATH}/${encodeURIComponent(id)}`;
  if (type === 'deliveryNote')
    return `/sales/delivery-notes/${encodeURIComponent(id)}`;
  if (type === 'salesInvoice')
    return `/sales/sales-invoices/${encodeURIComponent(id)}`;
  if (type === 'purchaseInvoice')
    return `/purchasing/purchase-invoices/${encodeURIComponent(id)}`;
  if (type === 'purchaseReceipt')
    return `/purchasing/purchase-receipts/${encodeURIComponent(id)}`;
  // Xuất nguyên liệu, trả lại, nhập thành phẩm của lệnh sản xuất.
  if (Object.hasOwn(PAPER_PATH, type))
    return `${PAPER_PATH[type as PaperType]}/${encodeURIComponent(id)}`;
  return undefined;
}

const VOUCHER_TYPES = [
  'stockEntry',
  'stockReconciliation',
  'deliveryNote',
  'salesInvoice',
  'purchaseInvoice',
  'purchaseReceipt',
  ...Object.keys(PAPER_PATH),
];

/** {@link voucherPath} for the person looking: a voucher of a type their roles do not let them view stays plain words. */
export function useVoucherPath(): typeof voucherPath {
  const api = useApiClient();
  const client = useAuthorizationClient();
  const revision = useAuthorizationRevision();
  const [allowed, setAllowed] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    let current = true;
    void Promise.all(
      VOUCHER_TYPES.map(async (type) => {
        const can = await canAccess(api, client, {
          resource: { type: 'composite', id: `doc.${type}` },
          action: 'view',
        }).catch(() => false);
        return can ? type : '';
      }),
    ).then((types) => current && setAllowed(new Set(types)));
    return () => {
      current = false;
    };
  }, [api, client, revision]);
  return useCallback(
    (type: string, id: string) =>
      allowed.has(type) ? voucherPath(type, id) : undefined,
    [allowed],
  );
}

/**
 * "Xuất Excel" of a report: the file is made in the background on the jobs service like every export (import-export.md); the dialog
 * follows the task and the file downloads when it is ready. Returns what to call and the dialog to render once on the page.
 */
export function useStockExport(
  report:
    | 'ledger'
    | 'balance'
    | 'book'
    | 'summary'
    | 'comparison'
    | 'variants'
    | 'batchBalance'
    | 'quality',
  filters: Params,
  label: string,
) {
  const { i18n } = useTranslation();
  const exporter = useExcelExport();
  const start = useCallback(async () => {
    const language = i18n.language.startsWith('vi')
      ? 'vi'
      : i18n.language.startsWith('zh')
        ? 'zh'
        : 'en';
    await exporter.start(
      'stock/reports/export',
      {
        report,
        filters: Object.fromEntries(
          Object.entries(filters).filter(
            ([key, value]) => value !== '' && key !== 'page' && key !== 'tab',
          ),
        ),
        language,
      },
      label,
    );
  }, [exporter, filters, i18n.language, label, report]);
  // A report has no export right of its own: it takes the one of the type it tells about (the server asks the same).
  const can = useDocumentCan(
    report === 'quality' ? 'qualityInspection' : 'item',
    'export',
  ).can;
  return { can, start, dialog: exporter.dialog };
}

export interface Account {
  readonly id: string;
  readonly number: string | null;
  readonly name: string | null;
}

/** The company's day (UTC+7), never the UTC day: from 00:00 to 07:00 in Vietnam the UTC day is still yesterday (client/lib/company-day.ts). */
export const today = (now: Date = new Date()): string => companyToday(now);
export const monthStart = (): string => `${today().slice(0, 7)}-01`;
export const yearStart = (): string => `${today().slice(0, 4)}-01-01`;

/** A quantity or a price as people read it: the viewer's thousands, at most six decimals for a quantity, none for money. */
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

export function signed(value: number, language: string, digits = 0): string {
  const text = figure(Math.abs(value), language, digits);
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

/**
 * The trail of a report page, "Kho > Báo cáo > <page>" (mock so-kho-the): the menu's group is a level the route tree does not have, so the page
 * declares the whole trail. `title` is the page's own translation key; the home page passes none and ends at "Tổng quan".
 */
export function useStockBreadcrumb(title: string | null): void {
  const { t } = useTranslation();
  usePageBreadcrumb([
    { label: t('catalogs.modules.stock.title'), to: '/stock' },
    ...(title
      ? [{ label: t('moduleMap.groups.reports') }, { label: t(title) }]
      : [{ label: t('stockReports.home.overview') }]),
  ]);
}
