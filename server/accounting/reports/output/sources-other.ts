import type { DatabaseConnection } from '@nocobase/db';

import {
  budgetReport,
  type BudgetReport,
  type BudgetReportFilters,
} from '../../budget-report.js';
import type { DocumentRegistry } from '../../../documents/registry.js';
import {
  bankReconciliationStatement,
  type BankReconciliationStatement,
} from '../bank-reconciliation.js';
import {
  assetBalances,
  assetDepreciationLedger,
  assetRegister,
  BALANCE_KEYS,
  type AssetBalancesFilters,
  type AssetRegisterFilters,
  type DepreciationLedgerFilters,
} from '../assets.js';
import {
  dayText,
  type OutColumn,
  type OutRow,
  type OutSource,
} from './model.js';
import { column, type Translate } from './sources-books.js';
import type { Labels } from './sources-financial.js';
import type { ReportContext } from '../shared.js';

/**
 * The sources of the bank reconciliation statement, the budget against actual and the three asset reports. Each reads through the
 * function its screen reads through and gives every row.
 */
const money = (t: Translate, key: string): OutColumn => column(t, key, 'money');
const named = (value: { name: string | null } | null | undefined): string =>
  value?.name ?? '';

// ---------------------------------------------------------------------------------------------- bank

const BANK_PAGE = 1000;

export async function bankReconciliationSource(
  connection: DatabaseConnection,
  t: Translate,
  labels: Labels,
  input: { account: string; reportDate: string },
): Promise<OutSource> {
  const page = (offset: number): Promise<BankReconciliationStatement> =>
    bankReconciliationStatement(connection, {
      account: input.account,
      reportDate: input.reportDate,
      limit: BANK_PAGE,
      offset,
    });
  const first = await page(0);
  const figure = (key: string): string =>
    labels[`bankFigure:${key}`] ?? t(`accountingReports.bankFigures.${key}`);
  return {
    title: t('accountingReports.reports.bankReconciliation'),
    tree: false,
    period: dayText(first.reportDate),
    columns: [
      column(t, 'postingDate', 'date'),
      column(t, 'paymentDocument', 'text', { width: 22 }),
      column(t, 'voucherNumber', 'text', { width: 22 }),
      money(t, 'debit'),
      money(t, 'credit'),
      column(t, 'referenceNo'),
      column(t, 'clearanceDate', 'date'),
    ],
    async *rows(): AsyncIterable<OutRow> {
      let current = first;
      let offset = 0;
      for (;;) {
        for (const row of current.rows)
          yield {
            cells: {
              postingDate: row.postingDate,
              paymentDocument:
                labels[`paymentDocument:${row.paymentDocument}`] ??
                t('accountingReports.rows.otherVoucher'),
              voucherNumber: row.number ?? '',
              debit: row.debit,
              credit: row.credit,
              referenceNo: row.referenceNo ?? '',
              clearanceDate: row.clearanceDate,
            },
          };
        if (!current.hasMore) break;
        offset += BANK_PAGE;
        current = await page(offset);
      }
      // The four lines ERPNext writes under the table, and the totals of the lines not cleared.
      yield {
        kind: 'total',
        cells: {
          voucherNumber: t('accountingReports.rows.total'),
          debit: first.totalDebit,
          credit: first.totalCredit,
        },
      };
      for (const [key, value] of [
        ['system', first.balanceAsPerSystem],
        ['unreflected', first.amountsNotReflectedInSystem],
        ['calculated', first.calculatedBankBalance],
      ] as const)
        yield {
          kind: 'total',
          cells: { paymentDocument: figure(key), debit: value },
        };
    },
  };
}

// ---------------------------------------------------------------------------------------------- budget

const BUDGET_PAGE = 200;

export async function budgetSource(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  t: Translate,
  labels: Labels,
  filters: Omit<BudgetReportFilters, 'limit' | 'offset'>,
): Promise<OutSource> {
  const page = (offset: number): Promise<BudgetReport> =>
    connection.transaction((tx) =>
      budgetReport(tx, registry, { ...filters, limit: BUDGET_PAGE, offset }),
    );
  const first = await page(0);
  const parts = ['budget', 'actual', 'variance'] as const;
  const columns: OutColumn[] = [
    {
      key: 'value',
      label: first.againstLabel || t('accountingReports.columns.dimension'),
      type: 'text',
      width: 32,
    },
    column(t, 'account', 'text', { width: 36 }),
    ...first.periods.flatMap((period, index) =>
      parts.map((part) => ({
        key: `p${index}:${part}`,
        label: `${dayText(period.from)} - ${dayText(period.to)} ${t(`accountingReports.columns.${part}`)}`,
        type: 'money' as const,
      })),
    ),
    ...(first.rows.some((row) => row.total)
      ? parts.map((part) => ({
          key: `total:${part}`,
          label: `${labels.total ?? t('accountingReports.rows.total')} ${t(`accountingReports.columns.${part}`)}`,
          type: 'money' as const,
        }))
      : []),
  ];
  return {
    title: t('accountingReports.reports.budgetVariance'),
    tree: false,
    period: `${dayText(first.periods[0]?.from ?? '')} - ${dayText(first.periods[first.periods.length - 1]?.to ?? '')}`,
    columns,
    async *rows() {
      let current = first;
      let offset = 0;
      for (;;) {
        for (const row of current.rows) {
          const cells: Record<string, string | number | null> = {
            value: row.valueLabel,
            account: row.accountLabel,
          };
          row.periods.forEach((amounts, index) => {
            for (const part of parts)
              cells[`p${index}:${part}`] = amounts[part];
          });
          if (row.total)
            for (const part of parts) cells[`total:${part}`] = row.total[part];
          yield { cells };
        }
        offset += BUDGET_PAGE;
        if (offset >= first.total) break;
        current = await page(offset);
      }
      const cells: Record<string, string | number | null> = {
        value: t('accountingReports.rows.total'),
      };
      first.chart.forEach((amounts, index) => {
        for (const part of parts) cells[`p${index}:${part}`] = amounts[part];
      });
      yield { kind: 'total', cells };
    },
  };
}

// ---------------------------------------------------------------------------------------------- assets

const status = (t: Translate, value: string | null): string => {
  if (!value) return '';
  const key = `accountingReports.assetStatus.${value}`;
  const word = t(key);
  return word === key ? '' : word;
};

export async function assetRegisterSource(
  ctx: ReportContext,
  t: Translate,
  filters: AssetRegisterFilters,
): Promise<OutSource> {
  const result = await assetRegister(ctx, filters, { unlimited: true });
  const grouped = result.groupBy;
  const columns: OutColumn[] = grouped
    ? [
        column(
          t,
          grouped === 'location' ? 'location' : 'assetCategory',
          'text',
          {
            width: 36,
          },
        ),
        column(t, 'assets', 'number'),
        money(t, 'netPurchaseAmount'),
        money(t, 'openingAccumulatedDepreciation'),
        money(t, 'depreciatedAmount'),
        money(t, 'assetValue'),
      ]
    : [
        column(t, 'assetNumber'),
        column(t, 'assetName', 'text', { width: 32 }),
        column(t, 'assetCategory', 'text', { width: 24 }),
        column(t, 'status'),
        column(t, 'purchaseDate', 'date'),
        column(t, 'availableForUseDate', 'date'),
        money(t, 'netPurchaseAmount'),
        money(t, 'openingAccumulatedDepreciation'),
        money(t, 'depreciatedAmount'),
        money(t, 'assetValue'),
        column(t, 'costCenter', 'text', { width: 24 }),
        column(t, 'department'),
        column(t, 'vendorName', 'text', { width: 24 }),
        column(t, 'location', 'text', { width: 24 }),
      ];
  const figures = (row: {
    netPurchaseAmount: number;
    openingAccumulatedDepreciation: number;
    depreciatedAmount: number;
    assetValue: number;
  }): Record<string, number> => ({
    netPurchaseAmount: row.netPurchaseAmount,
    openingAccumulatedDepreciation: row.openingAccumulatedDepreciation,
    depreciatedAmount: row.depreciatedAmount,
    assetValue: row.assetValue,
  });
  return {
    title: t('accountingReports.reports.assetRegister'),
    tree: false,
    ...(result.from && result.to
      ? { period: `${dayText(result.from)} - ${dayText(result.to)}` }
      : {}),
    columns,
    async *rows() {
      for (const row of result.rows)
        yield {
          cells: grouped
            ? {
                [grouped === 'location' ? 'location' : 'assetCategory']:
                  grouped === 'location'
                    ? named(row.location)
                    : named(row.assetCategory),
                assets: row.assets ?? 0,
                ...figures(row),
              }
            : {
                assetNumber: row.number ?? '',
                assetName: row.assetName ?? '',
                assetCategory: named(row.assetCategory),
                status: status(t, row.status),
                purchaseDate: row.purchaseDate,
                availableForUseDate: row.availableForUseDate,
                ...figures(row),
                costCenter: named(row.costCenter),
                department: row.department ?? '',
                vendorName: row.vendorName ?? '',
                location: named(row.location),
              },
        };
      yield {
        kind: 'total',
        cells: {
          [grouped
            ? grouped === 'location'
              ? 'location'
              : 'assetCategory'
            : 'assetName']: t('accountingReports.rows.total'),
          ...figures(result.total),
        },
      };
    },
  };
}

export async function assetLedgerSource(
  ctx: ReportContext,
  t: Translate,
  filters: DepreciationLedgerFilters,
): Promise<OutSource> {
  const result = await assetDepreciationLedger(ctx, filters, {
    unlimited: true,
  });
  return {
    title: t('accountingReports.reports.assetDepreciationLedger'),
    tree: false,
    period: `${dayText(filters.from)} - ${dayText(filters.to)}`,
    columns: [
      column(t, 'assetNumber'),
      column(t, 'assetName', 'text', { width: 32 }),
      column(t, 'assetCategory', 'text', { width: 24 }),
      column(t, 'depreciationDate', 'date'),
      column(t, 'voucherNumber'),
      money(t, 'netPurchaseAmount'),
      money(t, 'openingAccumulatedDepreciation'),
      money(t, 'depreciationAmount'),
      money(t, 'accumulatedDepreciationAmount'),
      money(t, 'valueAfterDepreciation'),
      column(t, 'costCenter', 'text', { width: 24 }),
      column(t, 'status'),
      column(t, 'purchaseDate', 'date'),
    ],
    async *rows() {
      for (const row of result.rows)
        yield {
          cells: {
            assetNumber: row.number ?? '',
            assetName: row.assetName ?? '',
            assetCategory: named(row.assetCategory),
            depreciationDate: row.depreciationDate,
            voucherNumber: row.depreciationEntry?.number ?? '',
            netPurchaseAmount: row.netPurchaseAmount,
            openingAccumulatedDepreciation: row.openingAccumulatedDepreciation,
            depreciationAmount: row.depreciationAmount,
            accumulatedDepreciationAmount: row.accumulatedDepreciationAmount,
            valueAfterDepreciation: row.valueAfterDepreciation,
            costCenter: named(row.costCenter),
            status: status(t, row.status),
            purchaseDate: row.purchaseDate,
          },
        };
      yield {
        kind: 'total',
        cells: {
          assetName: t('accountingReports.rows.total'),
          depreciationAmount: result.total.depreciationAmount,
        },
      };
    },
  };
}

export async function assetBalancesSource(
  ctx: ReportContext,
  t: Translate,
  filters: AssetBalancesFilters,
): Promise<OutSource> {
  const result = await assetBalances(ctx, filters, { unlimited: true });
  const byAsset = result.groupBy === 'asset';
  return {
    title: t('accountingReports.reports.assetBalances'),
    tree: false,
    period: `${dayText(result.from)} - ${dayText(result.to)}`,
    columns: [
      ...(byAsset
        ? [
            column(t, 'assetNumber'),
            column(t, 'assetName', 'text', { width: 32 }),
          ]
        : [column(t, 'assetCategory', 'text', { width: 32 })]),
      ...BALANCE_KEYS.map((key) => ({
        key,
        label: t(`accountingReports.columns.${key}`),
        type: 'money' as const,
      })),
    ],
    async *rows() {
      for (const row of result.rows) {
        const cells: Record<string, string | number | null> = byAsset
          ? { assetNumber: row.number ?? '', assetName: row.assetName ?? '' }
          : { assetCategory: named(row.assetCategory) };
        for (const key of BALANCE_KEYS) cells[key] = row[key];
        yield { cells };
      }
      const cells: Record<string, string | number | null> = {
        [byAsset ? 'assetName' : 'assetCategory']: t(
          'accountingReports.rows.total',
        ),
      };
      for (const key of BALANCE_KEYS) cells[key] = result.total[key];
      yield { kind: 'total', cells };
    },
  };
}
