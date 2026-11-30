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
