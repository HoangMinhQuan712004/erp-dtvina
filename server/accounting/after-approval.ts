import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentTypeDefinition } from '../documents/registry.js';
import { assertDimensionCells } from './dimension-rules.js';
import {
  DIMENSION_TABLES,
  dimensionFieldnames,
  isDimensionFieldname,
} from './dimension-schema.js';
import { AccountingError } from './errors.js';
import { postingInUse } from './posting.js';
import { dateText, flag, text } from './records.js';
import { readSettings, repostTypesOf } from './settings.js';

/**
 * The cell B11 puts on every voucher that is a dimension of its own kind: the project. The cells of the accounting dimensions are
 * not listed: each name that ends in `project` below stands for the project and for every dimension in the same place, read when an
 * approved voucher is edited ({@link widen}), because a dimension is made while the application runs.
 */
const CELLS = ['project'] as const;
const withCells = (prefix: string): string[] =>
  CELLS.map((name) => `${prefix}${name}`);

/** `project` and `lines.items.project` name the cell of the project and of every dimension there. */
const widen = (names: readonly string[]): string[] =>
  names.flatMap((name) =>
    name === 'project' || name.endsWith('.project')
      ? [
          name,
          ...dimensionFieldnames().map(
            (dimension) => `${name.slice(0, name.length - 'project'.length)}${dimension}`,
          ),
        ]
      : [name],
  );

/**
 * What an approved voucher may still be edited in, as ERPNext's `allow_on_submit` fields say it
 * (`accounts/doctype/*.json`, read field by field: the ones erp2 has), and what an edit of them does to the ledgers
 * (`on_update_after_submit`: `check_if_fields_updated` then `repost_accounting_entries`, controllers/accounts_controller.py:1577):
 * the cost centre, the account heads and the other fields the entries are made from write the entries again; the others (the
 * title, the party's name, the customer's order number) change the row and nothing else.
 *
 * `repost` names the fields (and `lines.<key>.<column>`) whose change writes the entries again.
 */
export function afterApprovalOf(
  type: string,
  config: {
    readonly fields: readonly string[];
    readonly lines?: Readonly<Record<string, readonly string[]>>;
    readonly repost: readonly string[];
  },
): NonNullable<DocumentTypeDefinition['afterApproval']> {
  const rules: NonNullable<DocumentTypeDefinition['afterApproval']> = {
    // Read when an approved voucher is edited, so a dimension made since is in.
    get fields() {
      return widen(config.fields);
    },
    onChange: async (tx, change) => {
      // `validate_service_stop_date`: a stop date set after approval lies within the service and is not changed once set.
      for (const row of change.rows ?? []) {
        if (!('serviceStopDate' in row.set)) continue;
        const stop = dateText(row.set.serviceStopDate);
        const was = dateText(row.before.serviceStopDate);
        const where = 'lines.items.serviceStopDate';
        if (was && was !== stop)
          throw new AccountingError(
            'ACCOUNTING_DEFERRED_STOP_CHANGED',
            'The service stop date cannot be changed once it is set.',
            where,
          );
        const start = dateText(row.before.serviceStartDate);
        const end = dateText(row.before.serviceEndDate);
        if (stop && start && stop < start)
          throw new AccountingError(
            'ACCOUNTING_DEFERRED_STOP_BEFORE_START',
            'The service stop date cannot be before the service start date.',
            where,
          );
        if (stop && end && stop > end)
          throw new AccountingError(
            'ACCOUNTING_DEFERRED_STOP_AFTER_END',
            'The service stop date cannot be after the service end date.',
            where,
          );
      }
      if (
        change.changed.some(
          (name) =>
            name === 'importVatPaidDate' || name === 'importTaxReceiptNo',
        )
      )
        await assertImportPayment(tx, change.id);
      // `accounting_dimensions_...` of accounts_controller.py: a dimension is `allow_on_submit` only when the voucher type is one
      // the Repost Accounting Ledger Settings allow; the project always is. A cell that changed must name a real record.
      if (
        change.changed.some((name) =>
          isDimensionFieldname(name.split('.').pop() ?? ''),
        )
      ) {
        const allowed = repostTypesOf((await readSettings(tx)).repostAllowedTypes);
        if (!allowed.includes(type))
          throw new AccountingError(
            'ACCOUNTING_REPOST_TYPE_NOT_ALLOWED',
            `A dimension of an approved ${type} cannot be changed: the Repost Accounting Ledger Settings do not allow the type.`,
            change.changed.find((name) =>
              isDimensionFieldname(name.split('.').pop() ?? ''),
            ),
          );
      }
      if (
        change.changed.some((name) => {
          const cell = name.split('.').pop() ?? '';
          return cell === 'project' || isDimensionFieldname(cell);
        })
      ) {
        const registry = postingInUse().registryOf();
        const definition = registry.get(type);
        if (definition) {
          const head = await tx.query
            .selectFrom(definition.collection)
            .selectAll()
            .where('id', '=', change.id)
            .executeTakeFirst<Record<string, unknown>>();
          if (head) await assertDimensionCells(tx, registry, head, '');
          for (const line of definition.lines) {
            if (!DIMENSION_TABLES.includes(line.collection)) continue;
            const rows = await tx.query
              .selectFrom(line.collection)
              .selectAll()
              .where('documentId', '=', change.id)
              .execute<Record<string, unknown>>();
            for (const [index, row] of rows.entries())
              await assertDimensionCells(
                tx,
                registry,
                row,
                `lines.${line.key}.${index}.`,
              );
          }
        }
      }
      if (!change.changed.some((name) => widen(config.repost).includes(name)))
        return;
      await postingInUse().repost(tx, {
        type,
        id: change.id,
        actorId: change.actorId,
      });
    },
  };
  // A getter written in a conditional spread would be read once, when the type is made: define it on the object itself.
  if (config.lines)
    Object.defineProperty(rules, 'lines', {
      enumerable: true,
      get: () =>
        Object.fromEntries(
          Object.entries(config.lines ?? {}).map(([key, names]) => [
            key,
            widen(names),
          ]),
        ),
    });
  return rules;
}

/**
 * The payment of the import VAT, filled in after approval (docs/design/nhap-khau.md, 3.1): only on an invoice of imported
 * goods that is not a return, and a payment day comes with the number of the payment slip.
 */
async function assertImportPayment(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const row = await tx.query
    .selectFrom('purchaseInvoices')
    .select(['isImport', 'isReturn', 'importVatPaidDate', 'importTaxReceiptNo'])
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
  if (!row) return;
  const paid = dateText(row.importVatPaidDate);
  const receipt = text(row.importTaxReceiptNo);
  if ((paid || receipt) && (!flag(row.isImport) || flag(row.isReturn)))
    throw new AccountingError(
      'ACCOUNTING_PI_NOT_IMPORT',
      'Only an invoice of imported goods records the payment of import VAT.',
      'importVatPaidDate',
    );
  if (paid && !receipt)
    throw new AccountingError(
      'ACCOUNTING_PI_IMPORT_RECEIPT_REQUIRED',
      'The payment slip number is required with the payment date.',
      'importTaxReceiptNo',
    );
}

/** The `allow_on_submit` fields of the sales invoice, the purchase invoice, the payment entry and the journal entry. */
export const AFTER_APPROVAL = {
  salesInvoice: {
    fields: [
      'costCenter',
      'poNo',
      'poDate',
      'additionalDiscountAccount',
      // F87 (sales_invoice.json `allow_on_submit`): what the print takes; none of them posts.
      'letterHead',
      'groupSameItems',
      'selectPrintHeading',
      // Bán hàng dot 0: the electronic invoice is typed after the invoice is approved; none of it posts. `taxMode` is not here.
      'einvoiceStatus',
      'einvoiceKind',
      'einvoiceTemplateCode',
      'einvoiceSeries',
      'einvoiceNumber',
      'einvoiceTaxCode',
      'einvoiceIssuedAt',
      'einvoiceSignedAt',
      'einvoiceProvider',
      ...CELLS,
    ],
    lines: {
      items: [
        'incomeAccount',
        'costCenter',
        'discountAccount',
        // `service_stop_date` is `allow_on_submit` (sales_invoice_item.json); a stop date does not repost the ledger.
        'serviceStopDate',
        ...CELLS,
      ],
      taxes: ['accountHead', 'costCenter', ...CELLS],
    },
    repost: [
      'costCenter',
      'additionalDiscountAccount',
      'lines.items.incomeAccount',
      'lines.items.costCenter',
      'lines.items.discountAccount',
      'lines.taxes.accountHead',
      'lines.taxes.costCenter',
      ...CELLS,
      ...withCells('lines.items.'),
      ...withCells('lines.taxes.'),
    ],
  },
  purchaseInvoice: {
    fields: [
      'costCenter',
      'cashBankAccount',
      'writeOffAccount',
      'isOpening',
      'letterHead',
      'groupSameItems',
      'selectPrintHeading',
      // Imported goods paid after approval (docs/design/nhap-khau.md, 2 step 8); neither posts.
      'importVatPaidDate',
      'importTaxReceiptNo',
      ...CELLS,
    ],
    lines: {
      items: ['expenseAccount', 'costCenter', 'serviceStopDate', ...CELLS],
      taxes: ['accountHead', 'costCenter', ...CELLS],
    },
    repost: [
      'costCenter',
      'cashBankAccount',
      'writeOffAccount',
      'isOpening',
      'lines.items.expenseAccount',
      'lines.items.costCenter',
      'lines.taxes.accountHead',
      'lines.taxes.costCenter',
      ...CELLS,
      ...withCells('lines.items.'),
      ...withCells('lines.taxes.'),
    ],
  },
  paymentEntry: {
    fields: ['costCenter', 'partyName', ...CELLS],
    lines: { deductions: ['costCenter', ...CELLS] },
    repost: [
      'costCenter',
      'lines.deductions.costCenter',
      ...CELLS,
      ...withCells('lines.deductions.'),
    ],
  },
  journalEntry: {
    fields: ['title', 'payToRecdFrom'],
    lines: { accounts: ['costCenter', ...CELLS] },
    repost: ['lines.accounts.costCenter', ...withCells('lines.accounts.')],
  },
} as const;
