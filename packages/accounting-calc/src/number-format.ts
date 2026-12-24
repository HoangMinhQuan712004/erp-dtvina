/**
 * The decimals a currency's number format gives an amount. `frappe/utils/number_format.py` NUMBER_FORMAT_MAP holds the third item of
 * each format, and `get_precision_from_currency_format` (frappe/model/meta.py) hands it to `get_field_precision` for a Currency field
 * (`currency_precision` of the system settings, when set, comes first, and the application has no such setting). A currency without
 * a format takes the system's default one, `#,###.##`, which is two. The ten formats are stored under a name: the title of each is
 * the format of Frappe it stands for.
 */
export const NUMBER_FORMAT_DECIMALS: Readonly<Record<string, number>> = {
  commaDot2: 2,
  dotComma2: 2,
  spaceDot2: 2,
  spaceComma2: 2,
  apostropheDot2: 2,
  commaSpaceDot2: 2,
  indian: 2,
  commaDot3: 3,
  dot0: 0,
  comma0: 0,
};

/** The default format of the system (`#,###.##`), what a currency with no format of its own uses. */
export const DEFAULT_NUMBER_FORMAT_DECIMALS = 2;

/** `get_precision_from_currency_format`: the decimals of a currency's number format, two when it has none. */
export function numberFormatDecimals(
  format: string | null | undefined,
): number {
  return (
    (format ? NUMBER_FORMAT_DECIMALS[format] : undefined) ??
    DEFAULT_NUMBER_FORMAT_DECIMALS
  );
}

/** The System Settings of Frappe that decide the digits of an amount (`frappe/core/doctype/system_settings`). */
export interface PrecisionSettings {
  /** `currency_precision`: when set it decides every currency. */
  readonly currencyPrecision: number | null;
  /** `number_format` of the system, a key of {@link NUMBER_FORMAT_DECIMALS}. */
  readonly numberFormat: string;
  /** `use_number_format_from_currency`: a currency's own number format comes before the system's. */
  readonly useNumberFormatFromCurrency: boolean;
}

/**
 * `get_field_precision` of a Currency field (`frappe/model/meta.py:983-1010`): `currency_precision` when it is set; else the number
 * format, the currency's own when the setting asks for it and the currency has one, the system's otherwise.
 */
export function currencyPrecision(
  settings: PrecisionSettings,
  currencyFormat: string | null | undefined,
): number {
  if (settings.currencyPrecision !== null) return settings.currencyPrecision;
  const format =
    settings.useNumberFormatFromCurrency && currencyFormat
      ? currencyFormat
      : settings.numberFormat;
  return numberFormatDecimals(format);
}

/**
 * The decimals of a UNIT price (list price, rate after margin, discount per unit, rate, rate without tax and their `base_*`
 * columns): the currency's, and at least two, so 350 less 5% stays 332.5 in VND. Amounts, taxes and totals still round to
 * the currency. ERPNext allows a rate field its own precision (`precision` of the docfield).
 */
export function rateDecimals(currencyDecimals: number): number {
  return Math.max(currencyDecimals, 2);
}
