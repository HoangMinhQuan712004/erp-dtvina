/**
 * "Có mua bán bằng ngoại tệ" off (.agents/rules/features.md): the currency and rate fields are hidden like any hidden
 * field, but the company's own currency stays an ordinary value. A write that names one with the value it would have
 * anyway is taken as not written; any other value is a voucher in another currency and is refused.
 */
import { hiddenColumn, hiddenHeader } from './hidden.js';
import type { HiddenFields } from './manifest.js';

type Row = Record<string, unknown>;

/** The value the field has with no foreign currency: the company's currency, a rate of 1, not ticked, or nothing. */
const resting = (value: unknown, base: string): boolean =>
  value === null ||
  value === undefined ||
  value === '' ||
  value === false ||
  value === base ||
  Number(value) === 1 ||
  // A rate of 0 is what the client sends for "not set".
  Number(value) === 0;

export interface BaseCurrencyWrite<L> {
  readonly values: Row;
  readonly lines: L;
  /** The first field written in another currency; nothing may be saved then. */
  readonly foreign?: string;
}

export function withoutRestingCurrency<
  L extends
    Readonly<Record<string, readonly { readonly values: Row }[]>> | undefined,
>(
  fields: HiddenFields | undefined,
  base: string,
  values: Readonly<Row>,
  lines: L,
): BaseCurrencyWrite<L> {
  if (!fields) return { values: { ...values }, lines };
  let foreign: string | undefined;
  const clean = (
    row: Readonly<Row>,
    hidden: (name: string) => boolean,
    path: string,
  ): Row =>
    Object.fromEntries(
      Object.entries(row).filter(([name, value]) => {
        if (!hidden(name)) return true;
        if (!resting(value, base)) foreign ??= `${path}${name}`;
        return false;
      }),
    );
  const header = clean(values, (name) => hiddenHeader(fields, name), '');
  const tables = lines
    ? Object.fromEntries(
        Object.entries(lines).map(([key, rows]) => [
          key,
          rows.map((row, index) => ({
            ...row,
            values: clean(
              row.values,
              (name) => hiddenColumn(fields, key, name),
              `lines.${key}.${index}.`,
            ),
          })),
        ]),
      )
    : lines;
  return {
    values: header,
    lines: tables as L,
    ...(foreign ? { foreign } : {}),
  };
}
