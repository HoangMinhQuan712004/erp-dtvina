import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import {
  DocumentError,
  fieldLocation,
  type FieldLocation,
} from '../documents/values.js';
import type {
  DocumentCaller,
  DocumentService,
} from '../documents/service.js';
import { readCompany, type CompanyView } from './company.js';
import { AccountingError } from './errors.js';
import { todayOf } from './invoice-build.js';
import { GL_TABLE } from './ledger-sql.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dimensionFieldnames } from './dimension-schema.js';
import { flag, text } from './records.js';
import {
  claimReceipt,
  finishReceipt,
  releaseReceipt,
  type ReceiptCall,
} from '../shared/operation-receipt.js';
import { requestTelemetryStore } from '../telemetry/request-store.js';

/**
 * The Opening Invoice Creation Tool (docs/design/accounting-fields/so-va-thanh-toan.md 7;
 * `accounts/doctype/opening_invoice_creation_tool/opening_invoice_creation_tool.py`). It keeps no record of its own: it takes a list
 * of rows (the party, the dates, the amount still owed, the temporary opening account, the cost centre) and makes one real sales or
 * purchase invoice for each, `isOpening` on, one item row whose income (or expense) account is the temporary opening account, and
 * approves it, which posts it (Nợ phải thu / Có phải trả = the amount, against the temporary account).
 *
 * What the tool does, as ERPNext does it:
 * - `set_missing_values`: the quantity is 1 and must be above zero; the temporary account is the company's first account of type
 *   Temporary; the dates are today; the item is called "Dòng hoá đơn đầu kỳ" (ERPNext: Opening Invoice Item).
 * - `validate_mandatory_invoice_fields`: with "create missing party" a row needs the party or its name (a name that matches several
 *   is refused, one that matches none makes a customer, or a supplier in the supplier group the request names); without it the party
 *   must exist; the amount and the account are required and the account must be of type Temporary.
 * - `get_invoice_dict`: `rate = amount / qty`; when that does not divide exactly the quantity is 1 and the rate the amount, and the
 *   original quantity goes in the description. The cost centre is the row's, else the request's, else the company's.
 * - `start_import`: each invoice on its own, so one failing does not undo the others; a run of 50 invoices or more is queued on the
 *   jobs service (`OPENING_BACKGROUND_FROM`).
 *
 * Where erp2 differs (also in `.agents/rules/accounting.md`): a row that fails its checks is reported with its number and the rest
 * go on (ERPNext raises at the first bad row before making any); a request reports the result of every row; the number of the
 * invoice cannot be chosen (numbering is the type's), so `invoiceNumber` goes to the supplier's invoice number of a purchase and to
 * the remarks of a sale; the invoice does not add taxes (it has no taxes and charges template), the amount being the whole debt.
 */

export const OPENING_ACCESS = {
  id: 'accounting.openingInvoices',
  actions: ['create'],
} as const;

/** Rows from which the work is queued (`len(invoices) < 50` runs at once in ERPNext). */
export const OPENING_BACKGROUND_FROM = 50;
/** The most rows one request may carry. */
export const OPENING_MAX_ROWS = 5000;
const SAVE_EVERY = 25;

export type OpeningKind = 'sales' | 'purchase';

export interface OpeningRowInput {
  party?: string | null | undefined;
  partyName?: string | null | undefined;
  temporaryOpeningAccount?: string | null | undefined;
  postingDate?: string | null | undefined;
  dueDate?: string | null | undefined;
  itemName?: string | null | undefined;
  outstandingAmount?: number | null | undefined;
  qty?: number | null | undefined;
  costCenter?: string | null | undefined;
  invoiceNumber?: string | null | undefined;
  supplierInvoiceDate?: string | null | undefined;
  /** B11: the project and the dimensions of the invoice (`get_invoice_dict` copies each accounting dimension of the tool or of the row). */
  project?: string | null | undefined;
  /** The values of the dimensions by `fieldname`. */
  dimensions?: Readonly<Record<string, string | null | undefined>> | undefined;
}

export interface OpeningInput {
  invoiceType: OpeningKind;
  createMissingParty?: boolean | undefined;
  /** The cost centre of rows that name none (the tool's `cost_center`). */
  costCenter?: string | null | undefined;
  /** The group of a supplier the tool makes (Buying Settings `supplier_group` in ERPNext). */
  supplierGroup?: string | null | undefined;
  /** B11: the project and the dimensions of the invoice (`get_invoice_dict` copies each accounting dimension of the tool or of the row). */
  project?: string | null | undefined;
  /** The values of the dimensions by `fieldname`. */
  dimensions?: Readonly<Record<string, string | null | undefined>> | undefined;
  invoices: readonly OpeningRowInput[];
}

export interface OpeningRowFailure {
  readonly row: number;
  readonly ok: false;
  readonly reason: string;
  readonly message: string;
  readonly location?: FieldLocation;
  /** A draft the tool could not remove after the approval failed (the person may not delete invoices). */
  readonly draftId?: string;
}
export interface OpeningRowSuccess {
  readonly row: number;
  readonly ok: true;
  readonly id: string;
  readonly number: string | null;
}
export type OpeningRowResult = OpeningRowSuccess | OpeningRowFailure;

export interface OpeningOutcome {
  readonly total: number;
  readonly created: number;
  readonly failed: number;
  readonly results: readonly OpeningRowResult[];
}

export interface OpeningRun {
  readonly id: string;
  readonly status: 'queued' | 'running' | 'done';
  readonly invoiceType: OpeningKind;
  readonly total: number;
  readonly done: number;
  readonly failed: number;
  readonly results: readonly OpeningRowResult[];
}

export interface OpeningSummary {
  readonly temporaryOpeningAccount: {
    id: string;
    number: string | null;
    name: string;
  } | null;
  readonly sales: { invoices: number; outstanding: number };
  readonly purchase: { invoices: number; outstanding: number };
  /**
   * What stays on the temporary account: debit minus credit of its live ledger entries (the opening invoices and the opening vouchers
   * both post against it). Circular 99 has no temporary account, so the chart gives the type to 3388 (a real liability, inside
   * indicator 320 of B01); the amount has to be 0 once every opening balance is entered. Null when the company has no such account.
   */
  readonly temporaryBalance: {
    debit: number;
    credit: number;
    balance: number;
  } | null;
}

interface PreparedRow {
  readonly party: string;
  readonly partyName: string | null;
  readonly values: Record<string, unknown>;
  readonly item: Record<string, unknown>;
}

/** What is kept of the person who started a run (`excel/service.ts`, `StoredIdentity`). */
export interface StoredIdentity {
  readonly principal: { readonly type: string; readonly id: string };
  readonly subjects?: readonly { readonly type: string; readonly id: string }[];
}

export interface OpeningDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  /** The caller of a run in the job: the person who started it, rebuilt from the identity kept on the run. */
  readonly callerFor: (
    identity: StoredIdentity,
    userId: string,
  ) => DocumentCaller | undefined;
  /** Queues the run on the jobs service (or runs it in this process when there is none). */
  readonly dispatch: (runId: string) => Promise<void>;
}

const SPEC = {
  sales: {
    type: 'salesInvoice',
    party: 'customer',
    partyTable: 'customers',
    account: 'incomeAccount',
  },
  purchase: {
    type: 'purchaseInvoice',
    party: 'supplier',
    partyTable: 'suppliers',
    account: 'expenseAccount',
  },
} as const;

const json = <T>(value: unknown, fallback: T): T => {
  if (typeof value !== 'string' || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

type OpeningMade =
  | { readonly mode: 'now'; readonly outcome: OpeningOutcome }
  | { readonly mode: 'background'; readonly runId: string; readonly total: number };

export class OpeningInvoiceService {
  constructor(private readonly deps: OpeningDeps) {}

  private get connection(): DatabaseConnection {
    return this.deps.database();
  }

  /** What the tool's screen shows when it opens (`onload`): the account it would use and what has been made so far. */
  async summary(): Promise<OpeningSummary> {
    const account = await this.defaultTemporaryAccount();
    const sum = async (table: string) => {
      const rows = await this.connection.query
        .selectFrom(table)
        .select(['outstandingAmount'])
        .where('status', '=', 'approved')
        .where('isOpening', '=', true)
        .execute<Record<string, unknown>>();
      return {
        invoices: rows.length,
        outstanding: rows.reduce(
          (total, row) => total + numberOf(row.outstandingAmount),
          0,
        ),
      };
    };
    return {
      temporaryOpeningAccount: account,
      sales: await sum('salesInvoices'),
      purchase: await sum('purchaseInvoices'),
      temporaryBalance: account ? await this.temporaryBalanceOf(account.id) : null,
    };
  }

  /**
   * Makes the invoices. Fewer than `OPENING_BACKGROUND_FROM` rows are made now and the outcome of each is the answer; more are kept
   * as a run and queued, and the answer is the run's id.
   */
  async create(
    caller: DocumentCaller,
    input: OpeningInput,
    call?: ReceiptCall,
  ): Promise<
    | { readonly mode: 'now'; readonly outcome: OpeningOutcome }
    | { readonly mode: 'background'; readonly runId: string; readonly total: number }
  > {
    this.checkRequest(input);
    if (!call) return this.make(caller, input);
    // The key is taken before anything is made (claimReceipt), so two attempts in any number of processes make one set.
    const claim = await claimReceipt<OpeningMade>(this.connection, call);
    if (!claim.owned) return claim.value;
    let made: OpeningMade;
    try {
      made = await this.make(caller, input, call);
    } catch (error) {
      await releaseReceipt(this.connection, call).catch(() => undefined);
      throw error;
    }
    if (made.mode === 'now')
      made = await finishReceipt(this.connection, call, made);
    // A queued run is dispatched once its receipt is finished (inside the transaction that stored the run).
    if (made.mode === 'background') await this.deps.dispatch(made.runId);
    return made;
  }

  private async make(
    caller: DocumentCaller,
    input: OpeningInput,
    call?: ReceiptCall,
  ): Promise<OpeningMade> {
    if (input.invoices.length < OPENING_BACKGROUND_FROM)
      return { mode: 'now', outcome: await this.runRows(caller, input) };
    const id = randomUUID();
    const now = new Date();
    const made = await this.connection.transaction(async (tx) => {
      await tx.query
        .insertInto('openingInvoiceRuns')
        .values({
          id,
          ownerId: caller.userId,
          invoiceType: input.invoiceType,
          status: 'queued',
          total: input.invoices.length,
          done: 0,
          failed: 0,
          attempts: 0,
          identity: JSON.stringify(this.identityOf(caller)),
          input: JSON.stringify(input),
          project: text(input.project),
          ...Object.fromEntries(
            dimensionFieldnames().map((column) => [
              column,
              text(input.dimensions?.[column]),
            ]),
          ),
          results: '[]',
          createdAt: now,
          updatedAt: now,
        })
        .execute();
      const queued = {
        mode: 'background' as const,
        runId: id,
        total: input.invoices.length,
      };
      return call ? finishReceipt(tx, call, queued) : queued;
    });
    if (!call) await this.deps.dispatch(id);
    return made;
  }

  /** Who the job acts as: the principal and subjects of the request. A scoped API key cannot be kept for a background run. */
  private identityOf(caller: DocumentCaller): StoredIdentity {
    const identity = caller.authz.identity;
    if (identity.keyScope)
      throw new AccountingError(
        'ACCOUNTING_OPENING_KEY_SCOPE',
        'A long run is made in the background and needs a session or an unscoped key.',
        'invoices',
      );
    return {
      principal: { type: identity.principal.type, id: identity.principal.id },
      ...(identity.subjects
        ? {
            subjects: identity.subjects.map((item) => ({
              type: item.type,
              id: item.id,
            })),
          }
        : {}),
    };
  }

  /** The run of this person (nobody else's), with the rows done so far. */
  async run(userId: string, id: string): Promise<OpeningRun> {
    const row = await this.connection.query
      .selectFrom('openingInvoiceRuns')
      .selectAll()
      .where('id', '=', id)
      .where('ownerId', '=', userId)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row)
      throw new AccountingError(
        'ACCOUNTING_OPENING_RUN_NOT_FOUND',
        'The run does not exist.',
      );
    return {
      id,
      status: text(row.status) as OpeningRun['status'],
      invoiceType: text(row.invoiceType) as OpeningKind,
      total: numberOf(row.total),
      done: numberOf(row.done),
      failed: numberOf(row.failed),
      results: json<OpeningRowResult[]>(row.results, []),
    };
  }

  /** The job: makes the rows of a queued run that have no result yet. Running it again is harmless. */
  async runQueued(
    runId: string,
    report?: (percent: number) => Promise<void> | void,
  ): Promise<void> {
    const row = await this.connection.query
      .selectFrom('openingInvoiceRuns')
      .selectAll()
      .where('id', '=', runId)
      .executeTakeFirst<Record<string, unknown>>();
    if (!row || text(row.status) === 'done') return;
    const input = json<OpeningInput | null>(row.input, null);
    const userId = text(row.ownerId);
    const identity = json<StoredIdentity | null>(row.identity, null);
    const caller =
      userId && identity ? this.deps.callerFor(identity, userId) : undefined;
    const attempts = numberOf(row.attempts) + 1;
    await this.patch(runId, { status: 'running', attempts });
    if (!input || !caller) {
      // Nobody to act as (the person's access is gone): every row fails, nothing is made.
      await this.patch(runId, { status: 'done' });
      return;
    }
    const results = json<OpeningRowResult[]>(row.results, []);
    // As the person: their id is on every audit row the invoices write.
    const outcome = await requestTelemetryStore.run(
      { caller: () => ({ userId: caller.userId }), requestId: randomUUID() },
      () =>
        this.runRows(caller, input, {
          done: results,
          resumed: attempts > 1,
          runId,
          save: async (all) => {
            await this.patch(runId, {
              done: all.length,
              failed: all.filter((result) => !result.ok).length,
              results: JSON.stringify(all),
            });
            await report?.(
              Math.floor((all.length / input.invoices.length) * 100),
            );
          },
        }),
    );
    await this.patch(runId, {
      status: 'done',
      done: outcome.total,
      failed: outcome.failed,
      results: JSON.stringify(outcome.results),
    });
  }

  private async patch(
    id: string,
    values: Record<string, unknown>,
  ): Promise<void> {
    await this.connection.query
      .updateTable('openingInvoiceRuns')
      .set({ ...values, updatedAt: new Date() })
      .where('id', '=', id)
      .execute();
  }

  // ---------------------------------------------------------------------------------------------------------------------------
  // The rows

  private checkRequest(input: OpeningInput): void {
    if (input.invoiceType !== 'sales' && input.invoiceType !== 'purchase')
      throw new AccountingError(
        'ACCOUNTING_OPENING_TYPE_INVALID',
        'The invoice type must be sales or purchase.',
        'invoiceType',
      );
    if (!input.invoices.length)
      throw new AccountingError(
        'ACCOUNTING_OPENING_NO_ROWS',
        'Give at least one invoice.',
        'invoices',
      );
    if (input.invoices.length > OPENING_MAX_ROWS)
      throw new AccountingError(
        'ACCOUNTING_OPENING_TOO_MANY_ROWS',
        `A request may carry ${OPENING_MAX_ROWS} invoices at most.`,
        'invoices',
        { max: OPENING_MAX_ROWS },
      );
  }

  /** The first leaf account of type Temporary (`get_temporary_opening_account`, "the first" by tree order). */
  private async defaultTemporaryAccount(): Promise<
    OpeningSummary['temporaryOpeningAccount']
  > {
    const row = await this.connection.query
      .selectFrom('accounts')
      .select(['id', 'accountNumber', 'name'])
      .where('accountType', '=', 'temporary')
      .where('isGroup', '=', false)
      .where('active', '=', true)
      .orderBy('lft')
      .executeTakeFirst<Record<string, unknown>>();
    return row
      ? {
          id: String(row.id),
          number: text(row.accountNumber),
          name: text(row.name) ?? String(row.id),
        }
      : null;
  }

  private async temporaryBalanceOf(accountId: string): Promise<{
    debit: number;
    credit: number;
    balance: number;
  }> {
    const knex = await this.connection.client<Knex>();
    const row = (await knex(GL_TABLE)
      .sum({ debit: 'debit', credit: 'credit' })
      .where('account', accountId)
      .where('is_cancelled', false)
      .first()) as Record<string, unknown> | undefined;
    const debit = roundTo(numberOf(row?.debit), 6);
    const credit = roundTo(numberOf(row?.credit), 6);
    return { debit, credit, balance: roundTo(debit - credit, 6) };
  }

  private async runRows(
    caller: DocumentCaller,
    input: OpeningInput,
    resume?: {
      readonly done: readonly OpeningRowResult[];
      readonly resumed: boolean;
      readonly runId: string;
      readonly save: (all: readonly OpeningRowResult[]) => Promise<void>;
    },
  ): Promise<OpeningOutcome> {
    const company = await readCompany(this.connection);
    const fallbackAccount = await this.defaultTemporaryAccount();
    const results: OpeningRowResult[] = [...(resume?.done ?? [])];
    const spec = SPEC[input.invoiceType];
    let sinceSave = 0;
    for (let index = results.length; index < input.invoices.length; index += 1) {
      const rowNumber = index + 1;
      const marker = resume ? `[OIC:${resume.runId}:${rowNumber}]` : null;
      let result: OpeningRowResult;
      try {
        // A row the job made before it stopped: its invoice carries the marker (a run that started again only).
        const earlier =
          marker && resume?.resumed
            ? await this.findMarked(spec.type, marker)
            : undefined;
        if (earlier) result = { row: rowNumber, ok: true, ...earlier };
        else {
          const prepared = await this.prepareRow(
            input,
            input.invoices[index],
            rowNumber,
            company,
            fallbackAccount?.id ?? null,
            caller,
            marker,
          );
          result = await this.makeInvoice(caller, input, spec, prepared, rowNumber);
        }
      } catch (error) {
        result = this.failure(rowNumber, error);
      }
      results.push(result);
      sinceSave += 1;
      if (resume && sinceSave >= SAVE_EVERY) {
        sinceSave = 0;
        await resume.save(results);
      }
    }
    return {
      total: results.length,
      created: results.filter((result) => result.ok).length,
      failed: results.filter((result) => !result.ok).length,
      results,
    };
  }

  private failure(row: number, error: unknown): OpeningRowFailure {
    if (error instanceof DocumentError)
      return {
        row,
        ok: false,
        reason: String(error.reason),
        message: error.message,
        ...(error.field ? { location: fieldLocation(error.field) } : {}),
      };
    return {
      row,
      ok: false,
      reason: 'ACCOUNTING_OPENING_ROW_FAILED',
      message: 'The invoice could not be made.',
    };
  }

  private async findMarked(
    type: string,
    marker: string,
  ): Promise<{ id: string; number: string | null } | undefined> {
    const row = await this.connection.query
      .selectFrom(type === 'salesInvoice' ? 'salesInvoices' : 'purchaseInvoices')
      .select(['id', 'number', 'status'])
      .where('remarks', 'like', `%${marker}%`)
      .where('status', '=', 'approved')
      .executeTakeFirst<Record<string, unknown>>();
    return row ? { id: String(row.id), number: text(row.number) } : undefined;
  }

  /** `set_missing_values`, `validate_mandatory_invoice_fields` and `get_invoice_dict` of one row. */
  private async prepareRow(
    input: OpeningInput,
    row: OpeningRowInput,
    rowNumber: number,
    company: CompanyView,
    fallbackAccount: string | null,
    caller: DocumentCaller,
    marker: string | null,
  ): Promise<PreparedRow> {
    const spec = SPEC[input.invoiceType];
    const at = (field: string) => `lines.invoices.${rowNumber - 1}.${field}`;
    // set_missing_values
    const qty =
      row.qty === undefined || row.qty === null ? 1 : Number(row.qty);
    if (!Number.isFinite(qty) || qty <= 0)
      throw new AccountingError(
        'ACCOUNTING_OPENING_ROW_QTY',
        `Row ${rowNumber}: the quantity must be a positive number.`,
        'qty',
      );
    const account = text(row.temporaryOpeningAccount) ?? fallbackAccount;
    const today = todayOf();
    // validate_mandatory_invoice_fields
    const party = await this.resolveParty(input, row, rowNumber, caller);
    const amount = Number(row.outstandingAmount ?? 0);
    if (!Number.isFinite(amount) || amount === 0)
      throw new AccountingError(
        'ACCOUNTING_OPENING_ROW_AMOUNT_REQUIRED',
        `Row ${rowNumber}: the outstanding amount is required to create the opening invoice.`,
        'outstandingAmount',
      );
    if (!account)
      throw new AccountingError(
        'ACCOUNTING_OPENING_ROW_ACCOUNT_REQUIRED',
        `Row ${rowNumber}: the temporary opening account is required; add an account of type Temporary to the chart of accounts.`,
        'temporaryOpeningAccount',
      );
    const found = await this.connection.query
      .selectFrom('accounts')
      .select(['accountType', 'isGroup'])
      .where('id', '=', account)
      .executeTakeFirst<Record<string, unknown>>();
    if (!found || text(found.accountType) !== 'temporary' || flag(found.isGroup))
      throw new AccountingError(
        'ACCOUNTING_OPENING_ROW_ACCOUNT_NOT_TEMPORARY',
        `Row ${rowNumber}: the account is not a ledger account of type Temporary.`,
        'temporaryOpeningAccount',
        { account },
      );
    // get_invoice_dict
    const costCenter =
      text(row.costCenter) ?? text(input.costCenter) ?? company.costCenter;
    if (!costCenter)
      throw new AccountingError(
        'ACCOUNTING_OPENING_ROW_COST_CENTER_REQUIRED',
        `Row ${rowNumber}: set the default cost centre of the company.`,
        'costCenter',
      );
    const precision = precisionOf(company.defaultCurrency);
    const itemName = text(row.itemName) ?? 'Dòng hoá đơn đầu kỳ';
    const money = roundTo(amount, precision);
    let itemQty = qty;
    let rate = roundTo(money / qty, precision);
    let description = itemName;
    // Opening balances keep the exact amount, even when the unit rate cannot.
    if (!Number.isInteger(qty) || roundTo(rate * qty, precision) !== money) {
      description += ` (Original Quantity: ${qty})`;
      itemQty = 1;
      rate = money;
    }
    const number = text(row.invoiceNumber);
    const remarks = ['Hoá đơn đầu kỳ', number, marker]
      .filter((part): part is string => Boolean(part))
      .join(' ');
    const values: Record<string, unknown> = {
      [spec.party]: party.id,
      postingDate: text(row.postingDate) ?? today,
      dueDate: text(row.dueDate) ?? today,
      setPostingTime: true,
      isOpening: true,
      disableRoundedTotal: true,
      costCenter,
      remarks,
      ...(input.invoiceType === 'purchase'
        ? {
            ...(number ? { billNo: number } : {}),
            ...(text(row.supplierInvoiceDate)
              ? { billDate: text(row.supplierInvoiceDate) }
              : {}),
          }
        : {}),
    };
    // The row's own value first, then the tool's: on the invoice and on its one item row.
    const carried: Record<string, unknown> = {};
    const project = text(row.project) ?? text(input.project);
    if (project) carried.project = project;
    for (const column of dimensionFieldnames()) {
      const value = text(row.dimensions?.[column]) ?? text(input.dimensions?.[column]);
      if (value) carried[column] = value;
    }
    Object.assign(values, carried);
    void at;
    return {
      party: party.id,
      partyName: party.name,
      values,
      item: {
        itemName,
        description,
        qty: itemQty,
        rate,
        conversionFactor: 1,
        [spec.account]: account,
        costCenter,
        ...carried,
      },
    };
  }

  private async resolveParty(
    input: OpeningInput,
    row: OpeningRowInput,
    rowNumber: number,
    caller: DocumentCaller,
  ): Promise<{ id: string; name: string | null }> {
    const spec = SPEC[input.invoiceType];
    const exists = async (id: string) =>
      this.connection.query
        .selectFrom(spec.partyTable)
        .select(['id', 'name'])
        .where('id', '=', id)
        .executeTakeFirst<Record<string, unknown>>();
    const party = text(row.party);
    const name = text(row.partyName);
    if (input.createMissingParty) {
      if (!party && !name)
        throw new AccountingError(
          'ACCOUNTING_OPENING_ROW_PARTY_REQUIRED',
          `Row ${rowNumber}: either the party or its name is required.`,
          'party',
        );
      if (party) {
        const found = await exists(party);
        if (found) return { id: party, name: text(found.name) };
        return this.addParty(input, party, caller);
      }
      return this.addParty(input, name!, caller);
    }
    if (!party)
      throw new AccountingError(
        'ACCOUNTING_OPENING_ROW_PARTY_REQUIRED',
        `Row ${rowNumber}: the party is required.`,
        'party',
      );
    const found = await exists(party);
    if (!found)
      throw new AccountingError(
        'ACCOUNTING_OPENING_ROW_PARTY_NOT_FOUND',
        `Row ${rowNumber}: the ${spec.party} ${party} does not exist.`,
        'party',
        { party },
      );
    return { id: party, name: text(found.name) };
  }

  /** `add_party`: the party with this name, or a new one. More than one with the name is refused. */
  private async addParty(
    input: OpeningInput,
    name: string,
    caller: DocumentCaller,
  ): Promise<{ id: string; name: string | null }> {
    const spec = SPEC[input.invoiceType];
    // The name is the party's key (a customer or supplier is named by its name, Selling and Buying Settings), so at most one fits.
    const same = await this.connection.query
      .selectFrom(spec.partyTable)
      .select(['id', 'name'])
      .where('name', '=', name)
      .limit(1)
      .execute<Record<string, unknown>>();
    if (same[0]) return { id: String(same[0].id), name: text(same[0].name) };
    if (input.invoiceType === 'purchase' && !text(input.supplierGroup))
      throw new AccountingError(
        'ACCOUNTING_OPENING_SUPPLIER_GROUP_REQUIRED',
        'Name the supplier group the new suppliers belong to.',
        'supplierGroup',
      );
    const made = await this.deps.documents().create(caller, spec.party, {
      values: {
        name,
        ...(input.invoiceType === 'purchase'
          ? { supplierGroup: text(input.supplierGroup) }
          : {}),
      },
    });
    return { id: String(made.id), name };
  }

  /** `start_import` for one invoice: insert, then submit; a failure leaves nothing behind. */
  private async makeInvoice(
    caller: DocumentCaller,
    input: OpeningInput,
    spec: (typeof SPEC)[OpeningKind],
    prepared: PreparedRow,
    rowNumber: number,
  ): Promise<OpeningRowResult> {
    const documents = this.deps.documents();
    const made = await documents.create(caller, spec.type, {
      values: prepared.values,
      lines: { items: [{ values: prepared.item }] },
    });
    const id = String(made.id);
    try {
      const done = await documents.transition(caller, spec.type, id, 'submit');
      void done;
    } catch (error) {
      let draft: string | undefined;
      await documents.remove(caller, spec.type, id).catch(() => {
        draft = id;
      });
      const failed = this.failure(rowNumber, error);
      return draft && !failed.ok ? { ...failed, draftId: draft } : failed;
    }
    const stored = await documents.get(caller, spec.type, id);
    void input;
    return {
      row: rowNumber,
      ok: true,
      id,
      number: text((stored as Record<string, unknown>).number),
    };
  }
}

export const openingInvoiceServiceToken: ServiceToken<OpeningInvoiceService> =
  createServiceToken<OpeningInvoiceService>('erp2.openingInvoices');
