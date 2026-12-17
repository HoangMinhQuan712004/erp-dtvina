/**
 * The "Nguyên tệ" column of the ageing and party summary files, as their screens have it. The sources under `output/` build
 * the tables; this adds the column to what they return, only when a line of the file has a debt in a foreign currency.
 */
import type { OriginalAmount } from './aging.js';
import { partySummary, type PartySummaryFilters } from './analysis-b16.js';
import type { OutSource } from './output/model.js';
import type { AccountingReportService } from './service.js';
import { precisionOf } from '../posting-math.js';
import type { ReportContext } from './shared.js';

type Originals = readonly (readonly OriginalAmount[])[];

const written = (
  items: readonly OriginalAmount[],
  locale: string | undefined,
): string | null =>
  items.length
    ? items
        .map((item) => {
          const figure = new Intl.NumberFormat(locale || 'vi-VN', {
            maximumFractionDigits: precisionOf(item.currency),
          }).format(item.amount);
          return `${figure} ${item.currency}`;
        })
        .join('; ')
    : null;

/** `originals` has one entry for each line of the source that is not a total, in the order of the lines. */
function withColumn(
  source: OutSource,
  originals: Originals,
  after: string,
  label: string,
  locale: string | undefined,
): OutSource {
  if (!originals.some((items) => items.length)) return source;
  const at = source.columns.findIndex((column) => column.key === after);
  return {
    ...source,
    columns: [
      ...source.columns.slice(0, at + 1),
      { key: 'original', label, type: 'text', width: 18, align: 'right' },
      ...source.columns.slice(at + 1),
    ],
    async *rows() {
      let index = 0;
      for await (const row of source.rows()) {
        if (row.kind === 'total') {
          yield row;
          continue;
        }
        const original = written(originals[index] ?? [], locale);
        index += 1;
        yield { ...row, cells: { ...row.cells, original } };
      }
    },
  };
}

/** Builds an ageing source and adds the column from the very rows the source was built of. */
export async function agingWithOriginal(
  service: AccountingReportService,
  build: (service: AccountingReportService) => Promise<OutSource>,
  label: string,
  locale: string | undefined,
): Promise<OutSource> {
  let originals: Originals = [];
  const watched = Object.create(service, {
    agingDetail: {
      value: async (
        ...args: Parameters<AccountingReportService['agingDetail']>
      ) => {
        const result = await service.agingDetail(...args);
        originals = result.rows.map((row) =>
          row.original ? [row.original] : [],
        );
        return result;
      },
    },
    agingSummary: {
      value: async (
        ...args: Parameters<AccountingReportService['agingSummary']>
      ) => {
        const result = await service.agingSummary(...args);
        originals = result.rows.map((row) => row.originals ?? []);
        return result;
      },
    },
  }) as AccountingReportService;
  const source = await build(watched);
  return withColumn(source, originals, 'outstanding', label, locale);
}

export async function partySummaryWithOriginal(
  ctx: ReportContext,
  filters: PartySummaryFilters,
  source: OutSource,
  label: string,
  locale: string | undefined,
): Promise<OutSource> {
  const originals: (readonly OriginalAmount[])[] = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const result = await partySummary(ctx, { ...filters, page, limit: 500 });
    pages = result.pageCount;
    originals.push(...result.rows.map((row) => row.originals ?? []));
  }
  return withColumn(source, originals, 'closing', label, locale);
}
