import type { DatabaseConnection } from '@nocobase/db';

import { diffFields, type AuditService } from '../audit/service.js';
import { creditKey } from './credit-override.js';
import {
  checkCreditLimit,
  bypassesOrderCheck,
} from '../accounting/credit-limit.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { PostingPlan } from '../accounting/posting-types.js';
import { readSettings } from '../accounting/settings.js';
import { docKey } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import type { DocumentCaller } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import type { ProcessEngine } from '../process/engine.js';
import { lockEntries } from '../process/progress.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import {
  buildSalesDocument,
  storedLines,
  withoutKeys,
  type SalesKind,
  type SalesRights,
} from './build.js';
import { QUOTATION, reviveQuotation } from './documents.js';
import { buildReturnNote } from './return-note.js';
import { quotationsOfOrder, writeOrdered } from './ordered.js';
import {
  assertCustomerUsable,
  readCustomer,
  refuse,
  refuseSuperseded,
  today,
  type Row,
  type SalesDeps,
} from './shared.js';

/** The rules of the quotation and the sales order (docs/design/ban-hang-fields/dot-1-bao-gia-va-don.md, mục 1 đến 3). */

interface Prepared extends SalesRights {
  /** Holds the role of Accounts Settings `credit_controller`. */
  readonly creditController: boolean;
}

/** The states an order is confirmed in: a document is "approved" from `approved` on. */
const CONFIRMED = ['approved', 'active', 'paused', 'completed', 'closed'];

/** What a person holds that the rules read before the write transaction opens (roles are read through the organisation snapshot). */
export async function rightsOf(
  deps: SalesDeps,
  userId: string,
): Promise<Prepared> {
  const connection = deps.connection();
  const selling = await readSettingsGroup(connection, 'selling');
  const accounting = await readSettings(connection);
  const holds = async (role: unknown): Promise<boolean> => {
    const key = text(role);
    return key ? deps.holdsRole(userId, key) : false;
  };
  return {
    overrideRate: await holds(selling.overrideRateRole),
    creditController: await holds(creditKey(accounting.creditController)),
  };
}

/** Header fields whose change moves the money or the lines' defaults. */
const RECOMPUTE = [
  'customer',
  'transactionDate',
  'postingDate',
  'deliveryDate',
  'setWarehouse',
  'currency',
  'conversionRate',
  'sellingPriceList',
  'taxesAndCharges',
  'applyDiscountOn',
  'additionalDiscountPercentage',
  'discountAmount',
  'paymentTermsTemplate',
  'tcName',
];

export const DRAFT_LIKE = ['draft', 'returned'];

/** What of the built head a delivery note keeps (it has no payment terms, and its day is `postingDate`). */
const DELIVERY_HEAD = [
  'customerName',
  'customerAddress',
  'contactPerson',
  'postingDate',
  'currency',
  'conversionRate',
  'partyAccountCurrency',
  'sellingPriceList',
  'priceListCurrency',
  'plcConversionRate',
  'taxCategory',
  'taxesAndCharges',
  'terms',
  'totalQty',
  'total',
  'baseTotal',
  'netTotal',
  'baseNetTotal',
  'totalTaxesAndCharges',
  'baseTotalTaxesAndCharges',
  'grandTotal',
  'baseGrandTotal',
  'roundingAdjustment',
  'baseRoundingAdjustment',
  'roundedTotal',
  'baseRoundedTotal',
  'inWords',
  'baseInWords',
];

export function linesRule(
  kind: SalesKind,
  deps: SalesDeps,
): DocumentRules['lines'] {
  return async (
    { tx, prepared },
    { id, before, values, lines, replaceLines },
  ) => {
    // An approved document keeps its lines: its head fields change through the allow-on-submit list and its lines through "Sửa đơn".
    if (before && !DRAFT_LIKE.includes(String(before.status))) return;
    if (before && !lines && !RECOMPUTE.some((name) => name in values)) return;
    const header: Row = { ...before, ...values };
    // A change of what a default was taken from takes it again.
    if (before && 'customer' in values && values.customer !== before.customer)
      for (const name of [
        'currency',
        'conversionRate',
        'sellingPriceList',
        'paymentTermsTemplate',
        'taxCategory',
        'taxesAndCharges',
        'customerAddress',
        'contactPerson',
        'contactEmail',
      ])
        if (!(name in values)) header[name] = null;
    if (
      before &&
      !('conversionRate' in values) &&
      (values.currency ?? before.currency) !== before.currency
    )
      header.conversionRate = null;
    const stored =
      id !== undefined ? await storedLines(tx, kind, id) : undefined;
    const items = lines?.items ?? stored?.items ?? [];
    // Tax rows follow the template unless the person sends their own.
    const retaken =
      'taxesAndCharges' in values &&
      values.taxesAndCharges !== before?.taxesAndCharges;
    const taxes = lines?.taxes ?? (retaken ? [] : (stored?.taxes ?? []));
    const rights = (prepared as Prepared | undefined) ?? {
      overrideRate: false,
      creditController: false,
    };
    // A delivery note that takes goods back is worked out from the note it returns (dot 4, return-note.ts).
    const returning = kind === 'delivery' && flag(header.isReturn);
    const built = returning
      ? await buildReturnNote(
          tx,
          deps,
          header,
          items,
          taxes,
          rights,
          id ?? null,
        )
      : await buildSalesDocument(tx, deps, kind, header, items, taxes, rights);
    if (kind === 'order') {
      await assertPoFree(
        tx,
        text(header.customer),
        text(header.poNo),
        id ?? null,
      );
      if (id === undefined) await assertOrderable(tx, built.items);
      if (!('bypassCreditLimitCheck' in values) && !before) {
        const customer = text(header.customer);
        values.bypassCreditLimitCheck = customer
          ? await bypassesOrderCheck(tx, customer)
          : false;
      }
    }
    if (kind === 'delivery') {
      // ERPNext: a return is "billed" at once (delivery_note.py `validate`: `per_billed = 100` for a return), so no list waits for its invoice.
      if (returning) {
        values.progressInvoiced = 100;
        // A day chosen other than today stands (return-note.ts).
        if (built.header.setPostingTime) values.setPostingTime = true;
        // The head names the warehouse the goods go back to (return-note.ts worked it out from the rows).
        if (text(built.header.setWarehouse))
          values.setWarehouse = built.header.setWarehouse;
      }
      for (const name of DELIVERY_HEAD)
        if (name in built.header) values[name] = built.header[name];
      // A project of short forms has no "set the day and time" box (features/manifest.ts): a day chosen other than today is
      // on purpose, as on a return, or confirming would move it back to today.
      if (
        !returning &&
        (dateText(header.postingDate) ?? today()) !== today() &&
        (await deps.closed(tx)).has('fullEntry')
      )
        values.setPostingTime = true;
      // The order the goods belong to, for the credit limit and the lists: the first one the lines name.
      values.salesOrder =
        built.items.map((row) => text(row.againstSalesOrder)).find(Boolean) ??
        null;
      // The number the lists show (the column above holds an id).
      values.salesOrderNumber = values.salesOrder
        ? text(
            (
              await tx.query
                .selectFrom('salesOrders')
                .select(['number'])
                .where('id', '=', text(values.salesOrder) ?? '')
                .executeTakeFirst<Row>()
            )?.number,
          )
        : null;
    } else Object.assign(values, built.header);
    replaceLines('items', built.items.map(withoutKeys));
    replaceLines('taxes', built.taxes.map(withoutKeys));
    if (kind !== 'delivery')
      replaceLines('paymentSchedule', built.paymentSchedule.map(withoutKeys));
    replaceLines(
      'itemWiseTaxDetails',
      built.itemWiseTaxDetails.map(withoutKeys),
    );
  };
}

/**
 * sales_order.py `validate_po` (:306): the customer's own order number is used once, unless `allowAgainstMultiplePo` is on. ERPNext
 * counts the orders already submitted, so two drafts with one number are told at approval (`orderStep`).
 */
export async function assertPoFree(
  tx: DatabaseConnection,
  customerId: string | null,
  poNo: string | null,
  exceptId: string | null,
): Promise<void> {
  if (!customerId || !poNo) return;
  const settings = await readSettingsGroup(tx, 'selling');
  if (settings.allowAgainstMultiplePo === true) return;
  const found = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'number'])
    .where('customer', '=', customerId)
    .where('poNo', '=', poNo)
    .where('status', 'in', CONFIRMED)
    .execute<Row>();
  const other = found.find((row) => String(row.id) !== exceptId);
  if (other)
    refuse(
      'SALES_PO_DUPLICATE',
      `The customer's order number ${poNo} is already on ${text(other.number) ?? 'another order'}.`,
      'poNo',
      { poNo, number: text(other.number) ?? '' },
    );
}

const lapsed = (row: Row): boolean => {
  const last = dateText(row.validTill);
  return flag(row.isExpired) || (last !== null && last < today());
};

/** What "Đặt đơn bán" meets on this quotation now: its last day when it has passed and no setting lets it through. */
export async function quotationOrderBlock(
  connection: DatabaseConnection,
  id: string,
): Promise<{ readonly since: string; readonly status: string } | null> {
  if (
    (await readSettingsGroup(connection, 'selling'))
      .allowOrderFromExpiredQuotation === true
  )
    return null;
  const row = await connection.query
    .selectFrom('quotations')
    .select(['status', 'isExpired', 'validTill'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return row && lapsed(row)
    ? { since: dateText(row.validTill) ?? '', status: String(row.status) }
    : null;
}

/**
 * quotation.py `validate_quotation_expiry` (:403): an order is not made from a quotation that is lost, or past its last day unless
 * the setting says so.
 */
async function assertOrderable(
  tx: DatabaseConnection,
  items: readonly Row[],
): Promise<void> {
  const ids = [...new Set(items.flatMap((row) => text(row.quotation) ?? []))];
  if (!ids.length) return;
  const allowed =
    (await readSettingsGroup(tx, 'selling')).allowOrderFromExpiredQuotation ===
    true;
  const rows = await tx.query
    .selectFrom('quotations')
    .select([
      'id',
      'number',
      'isLost',
      'isExpired',
      'isSuperseded',
      'supersededByNumber',
      'validTill',
    ])
    .where('id', 'in', ids)
    .execute<Row>();
  for (const row of rows) {
    const number = text(row.number) ?? '';
    if (flag(row.isSuperseded)) refuseSuperseded(row, 'lines');
    if (flag(row.isLost))
      refuse(
        'SALES_QUOTATION_LOST',
        `The quotation ${number} is lost.`,
        'lines',
        { number },
      );
    if (!allowed && lapsed(row))
      refuse(
        'SALES_QUOTATION_EXPIRED',
        `The quotation ${number} has expired.`,
        'lines',
        { number },
      );
  }
}

export function quotationRules(
  deps: SalesDeps,
  /** May the person both see and submit this quotation? Asked inside the transaction of the new one. */
  mayReplace: (
    tx: DatabaseConnection,
    caller: DocumentCaller,
    id: string,
  ) => Promise<boolean>,
): DocumentRules {
  return {
    prepare: (caller) => rightsOf(deps, caller.userId),
    lines: linesRule('quotation', deps),
    beforeCreate: async ({ tx, caller }, values) => {
      values.supersedesNumber = null;
      const replaced = text(values.supersedes);
      if (replaced) {
        if (!(await mayReplace(tx, caller, replaced)))
          throw new DocumentError('ACTION_DENIED', 'You may not do this.');
        values.supersedesNumber = (await assertRequotable(tx, replaced)).number;
      }
      values.transactionDate ??= today();
      values.isSuperseded = false;
      values.supersededBy = null;
      values.supersededByNumber = null;
      // A new paper, an amendment included, has no letter yet.
      values.mailState = 'none';
      values.mailAt = null;
      values.mailUnread = false;
    },
    beforeUpdate: (_context, { before, values }) => {
      // What a quotation replaces is said once, when it is made.
      for (const name of [
        'supersedes',
        'supersedesNumber',
        'isSuperseded',
        'supersededBy',
        'supersededByNumber',
      ])
        delete values[name];
      delete values.mailState;
      delete values.mailAt;
      delete values.mailUnread;
      const last = dateText(values.validTill);
      const date = dateText(values.transactionDate ?? before.transactionDate);
      if (last && date && last < date)
        refuse(
          'SALES_VALID_TILL',
          'The last day of the quotation is before its date.',
          'validTill',
        );
      return Promise.resolve();
    },
    // Moving the last day forward brings an expired quotation back into force (quotation.py `set_expired_status` runs on what is open).
    afterUpdate: async ({ tx }, { id, values }) => {
      if ('validTill' in values) await reviveQuotation(tx, id);
    },
  };
}

export function orderRules(deps: SalesDeps): DocumentRules {
  return {
    prepare: (caller) => rightsOf(deps, caller.userId),
    lines: linesRule('order', deps),
    beforeCreate: (_context, values) => {
      values.transactionDate ??= today();
      return Promise.resolve();
    },
    // Only the credit controller sets or clears "Bỏ kiểm hạn mức nợ" (dot-1 2.1).
    beforeUpdate: ({ prepared }, { before, values }) => {
      if (
        'bypassCreditLimitCheck' in values &&
        flag(values.bypassCreditLimitCheck) !==
          flag(before.bypassCreditLimitCheck) &&
        !(prepared as Prepared | undefined)?.creditController
      )
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
      return Promise.resolve();
    },
  };
}

interface Step {
  readonly id: string;
  readonly transition: string;
  readonly from: string | null;
  readonly to: string;
  readonly input?: Readonly<Record<string, unknown>>;
}

/**
 * What a step of an order checks or undoes, in the step's transaction (the posting path's step handler, which also gives the plan that
 * says whether the person holds `credit_controller`). Confirming, and opening again an order that was held or closed, check the
 * customer's credit limit (sales_order.py `check_credit_limit`:548); cancelling is refused while a document stands below it.
 */
export async function orderStep(
  tx: DatabaseConnection,
  engine: ProcessEngine | null,
  step: Step,
  plan: PostingPlan | undefined,
): Promise<void> {
  const record = await tx.query
    .selectFrom('salesOrders')
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!record) return;
  const confirming =
    (step.transition === 'submit' || step.transition === 'approve') &&
    CONFIRMED.includes(step.to);
  const opening = step.transition === 'resume';
  if (confirming || opening) {
    const customerId = String(record.customer);
    assertCustomerUsable(await readCustomer(tx, customerId));
    const lines = await storedLines(tx, 'order', step.id);
    if (!lines.items.length)
      refuse('SALES_NO_ITEMS', 'The order has no item line.', 'lines');
    await lockEntries(tx, [docKey('customer', customerId)]);
    await assertPoFreeAt(tx, record);
    await assertNotReplaced(tx, lines.items);
    // A flow's last approval fires with no plan: the approval service says whether someone who approved in this round
    // may pass the limit, or who could (bug #316).
    const bypass =
      plan?.bypassCredit === true || step.input?.$creditPassed === true;
    const names = step.input?.$creditNames;
    // The order's own share is not counted against itself: it is added once, in what it still owes.
    await checkCreditLimit(
      tx,
      customerId,
      flag(record.bypassCreditLimitCheck) ||
        (await bypassesOrderCheck(tx, customerId))
        ? 0
        : (numberOf(record.baseGrandTotal) *
            (100 - numberOf(record.progressInvoiced))) /
            100,
      {
        isCreditController: bypass,
        ...(typeof names === 'string' ? { approvalNames: names } : {}),
        exclude: { type: 'salesOrder', id: step.id },
      },
    );
  }
  if (step.transition === 'cancel') {
    if (step.from === 'closed')
      refuse(
        'SALES_ORDER_CLOSED',
        'A closed order cannot be cancelled. Open it again first.',
        undefined,
        { number: text(record.number) ?? '' },
      );
    const below = await documentsBelow(tx, 'salesOrder', step.id);
    if (below.length) {
      const list = below.join(', ');
      refuse(
        'SALES_HAS_NEXT_DOC',
        `The order already has ${list}. Cancel these first.`,
        undefined,
        { list },
      );
    }
  }
  // The quotations the lines name are read again after any step that moves what the order has taken.
  await writeOrdered(tx, engine, await quotationsOfOrder(tx, step.id));
}

async function assertNotReplaced(
  tx: DatabaseConnection,
  items: readonly Row[],
): Promise<void> {
  const ids = [...new Set(items.flatMap((row) => text(row.quotation) ?? []))];
  if (!ids.length) return;
  const row = await tx.query
    .selectFrom('quotations')
    .select(['number', 'supersededByNumber'])
    .where('id', 'in', ids)
    .where('isSuperseded', '=', true)
    .executeTakeFirst<Row>();
  if (row) refuseSuperseded(row, 'lines');
}

async function assertPoFreeAt(
  tx: DatabaseConnection,
  record: Row,
): Promise<void> {
  await assertPoFree(
    tx,
    text(record.customer),
    text(record.poNo),
    String(record.id),
  );
}

/**
 * The documents made from a document that are not cancelled, drafts included (sales_order.py `check_nextdoc_docstatus`:552): the
 * numbers, or the id of one that has none yet.
 */
export async function documentsBelow(
  tx: DatabaseConnection,
  type: string,
  id: string,
): Promise<string[]> {
  const rows = await tx.query
    .selectFrom('docLinks')
    .innerJoin('docRegistry', 'docRegistry.key', 'docLinks.targetKey')
    .select([
      'docRegistry.recordId as recordId',
      'docRegistry.number as number',
      'docRegistry.status as status',
    ])
    .where('docLinks.sourceKey', '=', docKey(type, id))
    .where('docLinks.sourceLineId', 'is', null)
    .execute<Row>();
  const below = rows
    .filter((row) => String(row.status) !== 'cancelled')
    .map((row) => text(row.number) ?? String(row.recordId));
  // An invoice names its order or note on its rows, not in the links (dot 3): drafts count, cancelled ones do not.
  const column =
    type === 'salesOrder'
      ? 'salesOrder'
      : type === 'deliveryNote'
        ? 'deliveryNote'
        : null;
  if (!column) return below;
  // The returns that stand on a note (dot 4): a note with an approved or drafted return is not cancelled before it.
  if (type === 'deliveryNote') {
    const returns = await tx.query
      .selectFrom('deliveryNotes')
      .select(['id', 'number', 'status'])
      .where('returnAgainst', '=', id)
      .where('isReturn', '=', true)
      .execute<Row>();
    for (const row of returns)
      if (String(row.status) !== 'cancelled')
        below.push(text(row.number) ?? String(row.id));
  }
  const invoices = await tx.query
    .selectFrom('salesInvoiceItems')
    .innerJoin(
      'salesInvoices',
      'salesInvoices.id',
      'salesInvoiceItems.documentId',
    )
    .select([
      'salesInvoices.id as id',
      'salesInvoices.number as number',
      'salesInvoices.status as status',
    ])
    .where(`salesInvoiceItems.${column}`, '=', id)
    .execute<Row>();
  const seen = new Set<string>();
  for (const row of invoices) {
    if (String(row.status) === 'cancelled' || seen.has(String(row.id)))
      continue;
    seen.add(String(row.id));
    below.push(text(row.number) ?? String(row.id));
  }
  return below;
}

/**
 * A quotation that may be quoted again: confirmed, not lost, not replaced, nothing ordered from it, and no other new one
 * on its way. Two people asking at once meet at the lock; the second is told the number made.
 */
export async function assertRequotable(
  tx: DatabaseConnection,
  id: string,
): Promise<{ readonly number: string }> {
  await lockEntries(tx, [docKey(QUOTATION, id)]);
  const row = await tx.query
    .selectFrom('quotations')
    .select([
      'number',
      'status',
      'isLost',
      'isSuperseded',
      'supersededByNumber',
    ])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  const number = text(row.number) ?? '';
  if (flag(row.isSuperseded)) refuseSuperseded(row);
  if (await hasOrder(tx, id))
    refuse(
      'SALES_QUOTATION_HAS_ORDER',
      'An order was made from this quotation.',
      undefined,
      { number },
    );
  if (String(row.status) !== 'approved' || flag(row.isLost))
    refuse(
      'SALES_QUOTATION_NOT_OPEN',
      'Only an open quotation can be quoted again.',
      undefined,
      { number },
    );
  const pending = await tx.query
    .selectFrom('quotations')
    .select(['number'])
    .where('supersedes', '=', id)
    .where('status', '!=', 'cancelled')
    .executeTakeFirst<Row>();
  if (pending)
    refuse(
      'SALES_QUOTATION_REQUOTING',
      `${number} is already being quoted again.`,
      undefined,
      { number, by: text(pending.number) ?? '' },
    );
  return { number };
}

async function hasOrder(tx: DatabaseConnection, id: string): Promise<boolean> {
  if ((await documentsBelow(tx, QUOTATION, id)).length) return true;
  const lines = await tx.query
    .selectFrom('quotationItems')
    .select(['orderedQty'])
    .where('documentId', '=', id)
    .execute<Row>();
  return lines.some((line) => numberOf(line.orderedQty) > 0);
}

/** The old one gives way from the moment the new one is confirmed, and comes back when the new one is cancelled. */
async function replaceOld(
  tx: DatabaseConnection,
  step: Step,
  audit: AuditService | undefined,
): Promise<void> {
  const confirmed =
    (step.transition === 'submit' || step.transition === 'approve') &&
    step.to === 'approved';
  if (!confirmed && step.transition !== 'cancel') return;
  const mark = async (
    old: Row,
    by: { readonly id: string; readonly number: string } | null,
  ): Promise<void> => {
    await tx.query
      .updateTable('quotations')
      .set({
        isSuperseded: by !== null,
        supersededBy: by?.id ?? null,
        supersededByNumber: by?.number ?? null,
        updatedAt: new Date(),
      })
      .where('id', '=', String(old.id))
      .execute();
    await audit?.record(tx, {
      category: 'data',
      action: 'record.update',
      objectType: QUOTATION,
      objectId: String(old.id),
      objectLabel: text(old.number) ?? undefined,
      changes: {
        fields: diffFields(
          { supersededByNumber: text(old.supersededByNumber) ?? '' },
          { supersededByNumber: by?.number ?? '' },
          ['supersededByNumber'],
        ),
      },
    });
  };
  const columns = ['id', 'number', 'supersededByNumber'] as const;
  if (step.transition === 'cancel') {
    const old = await tx.query
      .selectFrom('quotations')
      .select([...columns])
      .where('supersededBy', '=', step.id)
      .executeTakeFirst<Row>();
    if (old) await mark(old, null);
    return;
  }
  const made = await tx.query
    .selectFrom('quotations')
    .select(['number', 'supersedes'])
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  const before = text(made?.supersedes);
  if (!before) return;
  await lockEntries(tx, [docKey(QUOTATION, before)]);
  const old = await tx.query
    .selectFrom('quotations')
    .select([...columns, 'status', 'isLost', 'isSuperseded'])
    .where('id', '=', before)
    .executeTakeFirst<Row>();
  if (
    !old ||
    String(old.status) !== 'approved' ||
    flag(old.isLost) ||
    flag(old.isSuperseded) ||
    (await hasOrder(tx, before))
  ) {
    // The old one was ordered from or lost while this one waited: it stays as it is, and this one replaces nothing.
    await tx.query
      .updateTable('quotations')
      .set({ supersedes: null, supersedesNumber: null })
      .where('id', '=', step.id)
      .execute();
    return;
  }
  await mark(old, { id: step.id, number: text(made?.number) ?? '' });
}

/** What a step of a quotation checks: it is not cancelled while an order stands on it. */
export async function quotationStep(
  tx: DatabaseConnection,
  step: Step,
  audit?: AuditService,
): Promise<void> {
  if (step.transition !== 'cancel') return replaceOld(tx, step, audit);
  await lockEntries(tx, [docKey(QUOTATION, step.id)]);
  const below = await documentsBelow(tx, QUOTATION, step.id);
  if (below.length) {
    const list = below.join(', ');
    refuse(
      'SALES_HAS_NEXT_DOC',
      `The quotation already has ${list}. Cancel these first.`,
      undefined,
      { list },
    );
  }
  await replaceOld(tx, step, audit);
}
