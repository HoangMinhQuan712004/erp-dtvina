import type { ContractMoney, ContractRow } from './money.js';

/** The contracts shown, as `POST /api/reports/export` takes a table. */
export interface ContractSheet {
  readonly title: string;
  readonly subtitle: string;
  readonly columns: readonly {
    readonly title: string;
    readonly group: string;
    readonly format: 'text' | 'number';
    readonly width: number;
  }[];
  readonly rows: readonly {
    readonly level: 'row' | 'total';
    readonly cells: readonly (string | number | null)[];
  }[];
}

export interface ContractSheetWords {
  readonly title: string;
  readonly subtitle: string;
  readonly number: string;
  readonly name: string;
  readonly customer: string;
  readonly signed: string;
  readonly ends: string;
  readonly total: string;
  readonly paid: string;
  readonly owed: string;
  readonly status: string;
  readonly sum: string;
  readonly statusOf: (status: string) => string;
  readonly day: (day: string) => string;
}

/** The rows of the list with the sums of the signed ones; no column of money for who may not see it (`sums` is missing then). */
export function contractSheet(
  rows: readonly ContractRow[],
  sums: ContractMoney | undefined,
  words: ContractSheetWords,
): ContractSheet {
  const text = (title: string, width: number) =>
    ({ title, group: '', format: 'text', width }) as const;
  const number = (title: string) =>
    ({ title, group: '', format: 'number', width: 18 }) as const;
  const money = (
    value: ContractMoney | undefined,
  ): (string | number | null)[] =>
    sums
      ? [
          value?.total ?? null,
          value?.paid ?? null,
          value ? (value.owed ?? '–') : null,
        ]
      : [];
  return {
    title: words.title,
    subtitle: words.subtitle,
    columns: [
      text(words.number, 18),
      text(words.name, 36),
      text(words.customer, 36),
      text(words.signed, 14),
      text(words.ends, 14),
      ...(sums ? [words.total, words.paid, words.owed].map(number) : []),
      text(words.status, 16),
    ],
    rows: [
      ...rows.map((row) => ({
        level: 'row' as const,
        cells: [
          row.number ?? '',
          row.title,
          row.customerName,
          words.day(row.signDate ?? ''),
          words.day(row.endDate ?? ''),
          ...money(row.money),
          words.statusOf(row.status),
        ],
      })),
      ...(sums
        ? [
            {
              level: 'total' as const,
              cells: [words.sum, null, null, null, null, ...money(sums), null],
            },
          ]
        : []),
    ],
  };
}
