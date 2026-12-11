/**
 * The taxes of imported goods on a purchase invoice (docs/design/nhap-khau.md, 3.2). Not ERPNext: it has no customs declaration.
 * One row for each item row, in the company's currency, rounded half up after every step.
 *
 * - customs value = net amount x customs exchange rate
 * - import duty = customs value x duty rate
 * - special consumption tax = (customs value + duty) x its rate
 * - VAT base (Decree 181/2025, article 5.2) = customs value + duty + special consumption tax + environment tax
 * - VAT = VAT base x VAT rate; a rate of `null` is "not subject to VAT", which differs from 0 %.
 *
 * An amount that is given is kept (a person matched it to the declaration); an amount that is `null` or absent is worked out.
 * Whoever changes a value or a rate empties the amounts that follow from it first: {@link importAmountsToRecompute}.
 */
import { rounded, toNumber } from './rounding.ts';

export interface ImportTaxLineInput {
  /** The net amount of the item row, in the invoice's currency. */
  readonly netAmount: number;
  readonly customsValue?: number | null;
  readonly importDutyRate?: number | null;
  readonly importDutyAmount?: number | null;
  readonly exciseRate?: number | null;
  readonly exciseAmount?: number | null;
  readonly environmentTaxAmount?: number | null;
  /** `null`: not subject to VAT. */
  readonly importVatRate?: number | null;
  readonly importVatAmount?: number | null;
  readonly importVatDeductible?: boolean | null;
}

export interface ImportTaxLine {
  readonly customsValue: number;
  readonly importDutyRate: number;
  readonly importDutyAmount: number;
  readonly exciseRate: number;
  readonly exciseAmount: number;
  readonly environmentTaxAmount: number;
  readonly importVatRate: number | null;
  readonly importVatAmount: number;
  readonly importVatDeductible: boolean;
  /** The price the import VAT is worked out on; 0 for a row that is not subject to VAT. */
  readonly vatBase: number;
  /** The tax that goes into the cost of the goods: duty, excise, environment tax and the VAT that may not be deducted. */
  readonly costTax: number;
}

export interface ImportTaxTotals {
  readonly customsValue: number;
  readonly duty: number;
  readonly excise: number;
  readonly environment: number;
  readonly vat: number;
  readonly deductibleVat: number;
  /** What is owed to the State: duty + excise + environment tax + VAT. */
  readonly payable: number;
  /** The tax that goes into the cost of the goods. */
  readonly costTax: number;
}

export interface ImportTaxResult {
  readonly lines: readonly ImportTaxLine[];
  readonly totals: ImportTaxTotals;
}

const given = (value: number | null | undefined): value is number =>
  value !== null && value !== undefined && Number.isFinite(value);

export function calculateImportTaxes(
  lines: readonly ImportTaxLineInput[],
  options: {
    /** Units of the company's currency for one unit of the invoice's, as the declaration says; 1 for the company's currency. */
    readonly customsExchangeRate: number | null | undefined;
    /** Decimals of the company's currency (VND: 0). */
    readonly precision?: number;
  },
): ImportTaxResult {
  const precision = options.precision ?? 0;
  const round = (value: number): number =>
    rounded(value, precision, 'commercial');
  const rate = toNumber(options.customsExchangeRate);
  const out = lines.map((line): ImportTaxLine => {
    const customsValue = round(
      given(line.customsValue)
        ? line.customsValue
        : toNumber(line.netAmount) * (rate > 0 ? rate : 0),
    );
    const importDutyRate = toNumber(line.importDutyRate);
    const importDutyAmount = round(
      given(line.importDutyAmount)
        ? line.importDutyAmount
        : (customsValue * importDutyRate) / 100,
    );
    const exciseRate = toNumber(line.exciseRate);
    const exciseAmount = round(
      given(line.exciseAmount)
        ? line.exciseAmount
        : ((customsValue + importDutyAmount) * exciseRate) / 100,
    );
    const environmentTaxAmount = round(toNumber(line.environmentTaxAmount));
    const importVatRate = given(line.importVatRate) ? line.importVatRate : null;
    const base = round(
      customsValue + importDutyAmount + exciseAmount + environmentTaxAmount,
    );
    const importVatAmount =
      importVatRate === null
        ? 0
        : round(
            given(line.importVatAmount)
              ? line.importVatAmount
              : (base * importVatRate) / 100,
          );
    const importVatDeductible = line.importVatDeductible !== false;
    return {
      customsValue,
      importDutyRate,
      importDutyAmount,
      exciseRate,
      exciseAmount,
      environmentTaxAmount,
      importVatRate,
      importVatAmount,
      importVatDeductible,
      vatBase: importVatRate === null ? 0 : base,
      costTax: round(
        importDutyAmount +
          exciseAmount +
          environmentTaxAmount +
          (importVatDeductible ? 0 : importVatAmount),
      ),
    };
  });
  const sum = (pick: (line: ImportTaxLine) => number): number =>
    round(out.reduce((total, line) => total + pick(line), 0));
  const duty = sum((line) => line.importDutyAmount);
  const excise = sum((line) => line.exciseAmount);
  const environment = sum((line) => line.environmentTaxAmount);
  const vat = sum((line) => line.importVatAmount);
  return {
    lines: out,
    totals: {
      customsValue: sum((line) => line.customsValue),
      duty,
      excise,
      environment,
      vat,
      deductibleVat: sum((line) =>
        line.importVatDeductible ? line.importVatAmount : 0,
      ),
      payable: round(duty + excise + environment + vat),
      costTax: sum((line) => line.costTax),
    },
  };
}

/** What a person (or the invoice's own figures) can change on a row of the import tax table. */
export type ImportTaxChange =
  | 'netAmount'
  | 'customsExchangeRate'
  | 'customsValue'
  | 'importDutyRate'
  | 'importDutyAmount'
  | 'exciseRate'
  | 'exciseAmount'
  | 'environmentTaxAmount'
  | 'importVatRate';

export type ImportTaxAmount =
  | 'customsValue'
  | 'importDutyAmount'
  | 'exciseAmount'
  | 'importVatAmount';

/**
 * The amounts to work out again after a change, so that a figure typed by hand stays until the value or a rate of its row moves.
 * An excise amount typed with no rate is nobody's to work out, so only a change of the rate empties it.
 */
export function importAmountsToRecompute(
  change: ImportTaxChange,
  row: { readonly exciseRate?: number | null },
): readonly ImportTaxAmount[] {
  const excise: ImportTaxAmount[] =
    toNumber(row.exciseRate) > 0 ? ['exciseAmount'] : [];
  switch (change) {
    case 'netAmount':
    case 'customsExchangeRate':
      return ['customsValue', 'importDutyAmount', ...excise, 'importVatAmount'];
    case 'customsValue':
    case 'importDutyRate':
      return ['importDutyAmount', ...excise, 'importVatAmount'];
    case 'importDutyAmount':
      return [...excise, 'importVatAmount'];
    case 'exciseRate':
      return ['exciseAmount', 'importVatAmount'];
    case 'exciseAmount':
    case 'environmentTaxAmount':
    case 'importVatRate':
      return ['importVatAmount'];
  }
}

/** The VAT rates the import tax table offers, besides "not subject to VAT". */
export const IMPORT_VAT_RATES = [0, 5, 8, 10] as const;

/** The rate a row starts with when neither the item nor the person says one. */
export const DEFAULT_IMPORT_VAT_RATE = 10;

/**
 * The VAT rate a row of imported goods starts with: the item's own tax template ("not subject", "not declared" and "out of
 * scope" give none; otherwise its first rate the table offers), else 10 %.
 */
export function importVatRateOfTemplate(
  template:
    | {
        readonly vatKind?: string | null;
        readonly rates: readonly (number | null | undefined)[];
      }
    | null
    | undefined,
): number | null {
  if (!template) return DEFAULT_IMPORT_VAT_RATE;
  if (template.vatKind && template.vatKind !== 'byRate') return null;
  const found = template.rates.find(
    (rate) =>
      given(rate) && (IMPORT_VAT_RATES as readonly number[]).includes(rate),
  );
  return found ?? DEFAULT_IMPORT_VAT_RATE;
}
