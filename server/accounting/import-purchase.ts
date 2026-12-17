import type { DatabaseConnection } from '@nocobase/db';
import {
  calculateImportTaxes,
  importVatRateOfTemplate,
} from '@erp2/accounting-calc';

import type { CompanyView } from './company.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { readItemTaxTemplate, type Row } from './invoice-store.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import type { PostingLine } from './posting-types.js';
import { dateText, flag, readAccount, text } from './records.js';

/**
 * Imported goods on a purchase invoice (docs/design/nhap-khau.md): the customs declaration, the import taxes of each item row
 * and what they post. The supplier is owed the goods only; the taxes are owed to the State, so they stay out of the totals,
 * the payable and the payment schedule. The figures are `calculateImportTaxes` of `@erp2/accounting-calc`, the same the form
 * shows while it is typed. A return of imported goods carries no import tax: what customs refunds is a journal entry (4, C).
 */

const HEADER_FIELDS = [
  'customsDeclarationNo',
  'customsDeclarationDate',
  'customsExchangeRate',
  'importVatPaidDate',
  'importTaxReceiptNo',
] as const;

const ROW_FIELDS = [
  'customsValue',
  'importDutyRate',
  'importDutyAmount',
  'exciseRate',
  'exciseAmount',
  'environmentTaxAmount',
  'importVatRate',
  'importVatAmount',
] as const;

const hasValue = (value: unknown): boolean =>
  value !== null && value !== undefined && value !== '';
const optional = (value: unknown): number | null =>
  hasValue(value) ? numberOf(value) : null;

const refusal = (
  name: string,
  message: string,
  field: string,
): AccountingError =>
  new AccountingError(
    `ACCOUNTING_PI_${name}` as AccountingErrorReason,
    message,
    field,
  );

/** The supplier does not charge Vietnamese tax on imported goods: no row of "Thuế và phí" may sit on 133x or 333x. */
export function assertNoImportVatRow(
  accountNumber: string | null,
  index: number,
): void {
  if (!/^(133|333)/u.test(accountNumber ?? '')) return;
  throw refusal(
    'IMPORT_VAT_ROW',
    `Tax row ${index + 1}: an invoice of imported goods takes no tax on account ${accountNumber}; enter it in the import tax table.`,
    `lines.taxes.${index}.accountHead`,
  );
}

/**
 * Fills and checks the import part of a purchase invoice as it is saved or approved. `items` are the rows as they are to be
 * stored (with their net amounts) and are changed in place. An invoice with no import taxes (domestic, a return, an opening
 * invoice) has the fields emptied.
 */
export async function applyImport(input: {
  readonly tx: DatabaseConnection;
  readonly header: Row;
  readonly items: Row[];
  readonly company: CompanyView;
  readonly currency: string;
  readonly mode: 'save' | 'post';
  readonly set: (name: string, value: unknown) => void;
}): Promise<void> {
  const { tx, header, items, company, set } = input;
  const taxed =
    flag(header.isImport) && !flag(header.isReturn) && !flag(header.isOpening);
  if (!taxed) {
    for (const name of HEADER_FIELDS)
      if (hasValue(header[name])) set(name, null);
    for (const row of items) {
      for (const name of ROW_FIELDS) if (hasValue(row[name])) row[name] = null;
      // The form sends an empty yes/no as null; the column takes none.
      if (row.importVatDeductible === false || row.importVatDeductible === null)
        row.importVatDeductible = true;
    }
    return;
  }
  const rate =
    input.currency === company.defaultCurrency
      ? 1
      : numberOf(header.customsExchangeRate) > 0
        ? numberOf(header.customsExchangeRate)
        : null;
  set('customsExchangeRate', rate);
  for (const [index, row] of items.entries()) {
    for (const name of ROW_FIELDS)
      if (hasValue(row[name]) && numberOf(row[name]) < 0)
        throw refusal(
          'IMPORT_AMOUNT_NEGATIVE',
          `Row ${index + 1}: the import taxes cannot be negative.`,
          `lines.items.${index}.${name}`,
        );
    // A row that never had import figures takes the rate of its item; once it has, an empty rate means "not subject to VAT".
    if (
      row.importVatRate === undefined ||
      (row.importVatRate === null && !hasValue(row.importDutyRate))
    ) {
      const templateId = text(row.itemTaxTemplate);
      const template = templateId
        ? await readItemTaxTemplate(tx, templateId)
        : undefined;
      row.importVatRate = importVatRateOfTemplate(
        template && {
          vatKind: template.vatKind,
          rates: template.rows
            .filter((line) => !line.notApplicable)
            .map((line) => line.taxRate),
        },
      );
    }
  }
  const { lines } = calculateImportTaxes(
    items.map((row) => ({
      netAmount: numberOf(row.netAmount),
      customsValue: optional(row.customsValue),
      importDutyRate: optional(row.importDutyRate),
      importDutyAmount: optional(row.importDutyAmount),
      exciseRate: optional(row.exciseRate),
      exciseAmount: optional(row.exciseAmount),
      environmentTaxAmount: optional(row.environmentTaxAmount),
      importVatRate: optional(row.importVatRate),
      importVatAmount: optional(row.importVatAmount),
      importVatDeductible: row.importVatDeductible !== false,
    })),
    {
      customsExchangeRate: rate,
      precision: precisionOf(company.defaultCurrency),
    },
  );
  for (const [index, row] of items.entries()) {
    const line = lines[index];
    // With neither a customs rate nor a typed value there is nothing to work out yet: the amounts stay empty, not zero.
    const known = rate !== null || hasValue(row.customsValue);
    row.customsValue = known ? line.customsValue : null;
    row.importDutyRate = line.importDutyRate;
    row.importDutyAmount = known ? line.importDutyAmount : null;
    row.exciseRate = line.exciseRate;
    row.exciseAmount = known ? line.exciseAmount : null;
    row.environmentTaxAmount = line.environmentTaxAmount;
    row.importVatRate = line.importVatRate;
    row.importVatAmount = known ? line.importVatAmount : null;
    row.importVatDeductible = line.importVatDeductible;
  }
  if (input.mode !== 'post') return;
  if (!text(header.customsDeclarationNo))
    throw refusal(
      'CUSTOMS_NO_REQUIRED',
      'The customs declaration number is required.',
      'customsDeclarationNo',
    );
  if (!dateText(header.customsDeclarationDate))
    throw refusal(
      'CUSTOMS_DATE_REQUIRED',
      'The date of the customs declaration is required.',
      'customsDeclarationDate',
    );
  if (rate === null)
    throw refusal(
      'CUSTOMS_RATE_REQUIRED',
      'The customs exchange rate is required.',
      'customsExchangeRate',
    );
  if (dateText(header.importVatPaidDate) && !text(header.importTaxReceiptNo))
    throw refusal(
      'IMPORT_RECEIPT_REQUIRED',
      'The payment slip number is required with the payment date.',
      'importTaxReceiptNo',
    );
}

/** The tax of a stored row that goes into the cost of the goods: duty, excise, environment tax, VAT that may not be deducted. */
export function importCostOfRow(row: Row): number {
  return (
    numberOf(row.importDutyAmount) +
    numberOf(row.exciseAmount) +
    numberOf(row.environmentTaxAmount) +
    (row.importVatDeductible === undefined || flag(row.importVatDeductible)
      ? 0
      : numberOf(row.importVatAmount))
  );
}

/**
 * The ledger lines of the import taxes of one item row (docs/design/nhap-khau.md, 4), each pair in balance by itself:
 * the taxes of the cost, Nợ the account of the row / Có 3333, 3332, 33381; the VAT, Nợ 1331 (1332 for a fixed asset), or the
 * account of the row when it may not be deducted, / Có 33312. Each line carries the row's cost centre, project and dimensions.
 */
export async function importTaxPostingLines(input: {
  readonly tx: DatabaseConnection;
  readonly company: CompanyView;
  readonly row: Row;
  readonly index: number;
  /** The account the goods of the row book to. */
  readonly goodsAccount: string;
  /** What every line of the row carries: cost centre, project, dimensions, remarks. */
  readonly shared: Omit<PostingLine, 'account'>;
  /** The cost side is entered by whoever values the goods (purchasing): only what is owed to the State. */
  readonly costEntered?: boolean;
}): Promise<PostingLine[]> {
  const { tx, company, row, index, goodsAccount, shared } = input;
  const precision = precisionOf(company.defaultCurrency);
  const money = (value: unknown): number => roundTo(numberOf(value), precision);
  const need = (account: string | null, number: string): string => {
    if (account) return account;
    throw refusal(
      'IMPORT_ACCOUNT_REQUIRED',
      `The company needs the account for imported goods that is usually ${number}.`,
      `lines.items.${index}.importDutyAmount`,
    );
  };
  const out: PostingLine[] = [];
  const pair = (debit: string, credit: string, amount: number): void => {
    if (!input.costEntered || debit !== goodsAccount)
      out.push({ ...shared, account: debit, debit: amount });
    out.push({ ...shared, account: credit, credit: amount });
  };
  for (const [amount, account, number] of [
    [money(row.importDutyAmount), company.importDutyAccount, '3333'],
    [money(row.exciseAmount), company.importExciseAccount, '3332'],
    [
      money(row.environmentTaxAmount),
      company.importEnvironmentTaxAccount,
      '33381',
    ],
  ] as const)
    if (amount) pair(goodsAccount, need(account, number), amount);
  const vat = money(row.importVatAmount);
  if (!vat) return out;
  const payable = need(company.importVatAccount, '33312');
  if (!flag(row.importVatDeductible)) {
    pair(goodsAccount, payable, vat);
    return out;
  }
  const goods = await readAccount(tx, goodsAccount);
  const asset =
    flag(row.isFixedAsset) || /^(211|213)/u.test(goods?.accountNumber ?? '');
  pair(
    asset
      ? need(company.importVatAssetAccount, '1332')
      : need(company.importVatDeductibleAccount, '1331'),
    payable,
    vat,
  );
  return out;
}
