import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import { createServiceToken, type ServiceToken } from '@nocobase/service-provider';
import ExcelJS from 'exceljs';
import type { Knex } from 'knex';

import type { ExcelActor, ExcelService, ExcelTask } from '../excel/service.js';
import type { OperationReceipt } from '../shared/operation-receipt.js';
import type { BankService } from './bank-service.js';
import {
  computeFinalTransactions,
  detectColumnMapping,
  detectHeaderRow,
  extractTransactionRows,
  fileProperties,
  isMeaningfulMapping,
  readGrid,
  statementBounds,
  statementTotals,
  type Cell,
  type ColumnGuess,
  type FinalTransaction,
  type Grid,
} from './bank-statement.js';
import {
  AMOUNT_FORMATS,
  BANK_TRANSACTION,
  COLUMN_TARGETS,
  type AmountFormat,
  type ColumnTarget,
} from './bank-types.js';
import { AccountingError } from './errors.js';
import { dateText, text } from './records.js';

/** A cell or column as text; empty when there is none. */
const str = (value: unknown): string => text(value) ?? '';

/**
 * The bank statement import (B15, docs/design/accounting-fields/gd2-ngan-hang.md section 3). ERPNext's `Bank Statement Import Log`
 * reads the file, finds the header row, the columns and the formats, and inserts and submits one bank transaction for each line.
 * Here the file is read the same way and handed to the Excel import of the bank transaction as a workbook in the template's own
 * layout: so the preview, the per-row errors, the confirmation, the history and the undo are the app's one Excel infrastructure.
 * Row N of the import preview is row N - `ROW_OFFSET` of the statement file. Once the import finishes (`ExcelService.useImportListener`)
 * the closing balance is set from the file's last line and the bank rules run (`insert_transactions`), and the bank's column
 * mapping is saved as the one last used (`update_mapping_db`).
 */
const LOG = 'bank_statement_import_logs';
const MAPS = 'bank_statement_import_log_column_maps';
/** The template's three header rows (field keys, titles, guidance) sit above the data. */
export const ROW_OFFSET = 3;
/** How many existing transactions of the statement's days the preview lists as `conflicts` (`check_for_conflicts`). */
const CONFLICT_LIMIT = 100;
const SAMPLE_ROWS = 40;

type Row = Record<string, unknown>;

/** The columns of a statement and the field of the bank transaction each one fills (`bank_transaction_mapping`). */
const FIELD_OF_TARGET: Partial<Record<ColumnTarget, string>> = {
  date: 'date',
  description: 'description',
  reference: 'referenceNumber',
  transactionType: 'transactionType',
  deposit: 'deposit',
  withdrawal: 'withdrawal',
  includedFee: 'includedFee',
  excludedFee: 'excludedFee',
  partyName: 'bankPartyName',
  partyIban: 'bankPartyIban',
  partyAccountNumber: 'bankPartyAccountNumber',
};
const TARGET_OF_FIELD = Object.fromEntries(
  Object.entries(FIELD_OF_TARGET).map(([target, field]) => [field, target]),
) as Record<string, ColumnTarget>;

export interface StatementInput {
  readonly bankAccount: string;
  readonly file: { readonly name: string; readonly bytes: Uint8Array };
  readonly password?: string | null | undefined;
  /** The header row (0-based; -1 for none) and the columns the person chose; without them the file's own are detected. */
  readonly headerIndex?: number | undefined;
  readonly mapping?: readonly { readonly index: number; readonly mapsTo: ColumnTarget }[] | undefined;
  readonly dateFormat?: string | undefined;
  readonly amountFormat?: AmountFormat | undefined;
  /** Lines the account already has are left out unless this is true (ERPNext lists them as conflicts and imports them). */
  readonly importDuplicates?: boolean | undefined;
  readonly locale?: string | undefined;
  readonly titles?: Readonly<Record<string, string>> | undefined;
}

export interface SkippedLine {
  readonly row: number;
  readonly reason: 'ACCOUNTING_BANK_STATEMENT_DATE' | 'ACCOUNTING_BANK_STATEMENT_AMOUNT' | 'ACCOUNTING_BANK_STATEMENT_DUPLICATE';
  readonly date?: string | null;
  readonly deposit?: number;
  readonly withdrawal?: number;
  readonly description?: string | null;
}

export interface StatementPreview {
  readonly log: Row;
  readonly task: ExcelTask;
  readonly detected: {
    readonly headerIndex: number;
    readonly columns: readonly { index: number; headerText: string; variable: string; mapsTo: ColumnTarget }[];
    readonly dateFormat: string;
    readonly amountFormat: AmountFormat;
    readonly fromBankMapping: boolean;
  };
  /** The first rows of the file as read, for the screen where the header row and the columns are chosen. */
  readonly sample: readonly Cell[][];
  readonly rowOffset: number;
  readonly skipped: readonly SkippedLine[];
  readonly conflicts: readonly Row[];
}

const numberOf = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const day = (value: unknown): string | null => dateText(value);

const cellText = (cell: Cell): string => {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell).trim();
};

export const bankStatementServiceToken: ServiceToken<BankStatementService> =
  createServiceToken<BankStatementService>('erp2.accounting.bankStatement');

export interface BankStatementDeps {
  readonly database: () => DatabaseConnection;
  readonly excel: () => ExcelService;
  readonly bank: () => BankService;
}

export class BankStatementService {
  constructor(private readonly deps: BankStatementDeps) {}

  private get connection(): DatabaseConnection {
    return this.deps.database();
  }

  private knex(): Promise<Knex> {
    return this.connection.client<Knex>();
  }

  /** `validate` of the log and `insert_transactions`: a company account that is not disabled, with a ledger account. */
  private async account(bankAccount: string): Promise<{ id: string; code: string; currency: string | null }> {
    const knex = await this.knex();
    const row = (await knex('bank_accounts as b')
      .leftJoin('accounts as a', 'a.id', 'b.company_account')
      .select('b.id', 'b.code', 'b.active', 'b.is_company_account', 'b.company_account', 'a.account_currency as currency')
      .where('b.id', bankAccount)
      .first()) as Row | undefined;
    if (!row)
      throw new AccountingError('ACCOUNTING_BANK_BALANCE_NOT_COMPANY', 'The bank account does not exist.', 'bankAccount');
    if (!(row.is_company_account === true || row.is_company_account === 1) || row.active === false || row.active === 0)
      throw new AccountingError(
        'ACCOUNTING_BANK_BALANCE_NOT_COMPANY',
        'The bank account is not a company account, or it is disabled.',
        'bankAccount',
      );
    if (!row.company_account)
      throw new AccountingError('ACCOUNTING_BANK_NO_LEDGER_ACCOUNT', 'The bank account has no ledger account.', 'bankAccount');
    return { id: str(row.id), code: str(row.code), currency: row.currency ? str(row.currency) : null };
  }

  /** The columns the bank last used (`bank_transaction_mapping`), as column guesses over this file's header. */
  private async bankMapping(
    bankAccount: string,
    header: readonly Cell[],
  ): Promise<ColumnGuess[] | null> {
    const knex = await this.knex();
    const rows = (await knex('bank_transaction_mappings as m')
      .join('bank_accounts as a', 'a.bank', 'm.document_id')
      .select('m.bank_transaction_field as field', 'm.file_field as heading')
      .where('a.id', bankAccount)) as Row[];
    if (!rows.length) return null;
    const byHeading = new Map(rows.map((row) => [str(row.heading).trim().toLowerCase(), str(row.field)]));
    const columns: ColumnGuess[] = [];
    header.forEach((cell, index) => {
      const heading = cellText(cell);
      if (!heading) return;
      const field = byHeading.get(heading.toLowerCase());
      columns.push({
        index,
        headerText: heading,
        variable: heading.toLowerCase().replace(/ /gu, '_'),
        mapsTo: (field && TARGET_OF_FIELD[field]) || 'doNotImport',
      });
    });
    return isMeaningfulMapping(columns) ? columns : null;
  }

  // -------------------------------------------------------------------------------------------------------------------
  // The preview

  async preview(actor: ExcelActor, input: StatementInput, receipt?: OperationReceipt): Promise<StatementPreview> {
    const account = await this.account(input.bankAccount);
    const grid = await readGrid(input.file.name, input.file.bytes, input.password);
    if (!grid.some((row) => row.some((cell) => cellText(cell))))
      throw new AccountingError('ACCOUNTING_BANK_STATEMENT_EMPTY', 'The statement file is empty.');

    // The header and the columns: the person's choice, else the bank's saved mapping, else what the header says.
    let headerIndex = input.headerIndex ?? detectHeaderRow(grid).index;
    if (headerIndex >= grid.length) headerIndex = -1;
    let columns: ColumnGuess[];
    let fromBankMapping = false;
    if (input.mapping) {
      const header = headerIndex >= 0 ? grid[headerIndex] ?? [] : [];
      const width = Math.max(...grid.map((row) => row.length), 0);
      const chosen = new Map(input.mapping.map((item) => [item.index, item.mapsTo]));
      columns = Array.from({ length: width }, (_all, index) => ({
        index,
        headerText: cellText(header[index]) || `Column ${index + 1}`,
        variable: cellText(header[index]).toLowerCase().replace(/ /gu, '_') || `column_${index}`,
        mapsTo: chosen.get(index) ?? 'doNotImport',
      }));
    } else if (headerIndex >= 0) {
      const saved = await this.bankMapping(account.id, grid[headerIndex] ?? []);
      fromBankMapping = saved !== null;
      columns = saved ?? detectColumnMapping(grid[headerIndex] ?? []);
    } else columns = [];

    const map: Partial<Record<ColumnTarget, number>> = {};
    for (const column of columns) if (column.mapsTo !== 'doNotImport') map[column.mapsTo] = column.index;
    if (map.date === undefined || (map.amount === undefined && map.withdrawal === undefined && map.deposit === undefined))
      // The file cannot be read as it is, so the screen opens its mapping step instead of a dead end: the rows to choose the header
      // from and the columns this header gives, as text in the error's metadata (a person then picks the header row and the columns).
      throw new AccountingError(
        'ACCOUNTING_BANK_STATEMENT_MAPPING',
        'Map the date and the amount columns of the statement.',
        undefined,
        {
          headerIndex: String(headerIndex),
          sample: JSON.stringify(
            grid.slice(0, SAMPLE_ROWS).map((row) => row.map((cell) => cellText(cell))),
          ),
          columns: JSON.stringify(
            columns.map(({ index, headerText, mapsTo }) => ({ index, headerText, mapsTo })),
          ),
        },
      );

    const extracted = extractTransactionRows(grid, map, headerIndex);
    if (!extracted.rows.length)
      throw new AccountingError('ACCOUNTING_BANK_STATEMENT_EMPTY', 'The statement file has no transactions.');
    const detectedFormats = fileProperties(extracted.rows);
    const dateFormat = input.dateFormat ?? detectedFormats.dateFormat;
    const amountFormat = input.amountFormat ?? detectedFormats.amountFormat;
    if (!AMOUNT_FORMATS.includes(amountFormat))
      throw new AccountingError('ACCOUNTING_BANK_STATEMENT_AMOUNT', 'The amount format is not known.');
    const final = computeFinalTransactions(extracted.rows, dateFormat, amountFormat);

    // Lines that cannot be read are reported by their row; those the account already has are left out.
    const skipped: SkippedLine[] = [];
    const usable: FinalTransaction[] = [];
    for (const item of final) {
      const description = item.row.description ? cellText(item.row.description) : null;
      if (!item.date)
        skipped.push({ row: item.sourceRow, reason: 'ACCOUNTING_BANK_STATEMENT_DATE', description });
      else if (!(item.withdrawal > 0 || item.deposit > 0))
        skipped.push({ row: item.sourceRow, reason: 'ACCOUNTING_BANK_STATEMENT_AMOUNT', date: item.date, description });
      else usable.push(item);
    }
    const knex = await this.knex();
    const toImport = input.importDuplicates ? usable : await this.withoutDuplicates(knex, account.id, usable, skipped);
    if (!toImport.length)
      throw new AccountingError(
        'ACCOUNTING_BANK_STATEMENT_DUPLICATE',
        'Every line of the statement was already imported.',
        undefined,
        { skipped: String(skipped.length) },
      );

    const bounds = statementBounds(usable);
    const totals = statementTotals(usable);
    const logId = randomUUID();
    const workbook = await this.canonical(actor, input, account, toImport, logId);
    const task = await this.deps.excel().preview(
      actor,
      BANK_TRANSACTION,
      { name: `${input.file.name.replace(/\.[^.]+$/u, '')}.xlsx`, bytes: workbook },
      {
        ...(input.titles ? { titles: input.titles } : {}),
        ...(input.locale ? { locale: input.locale } : {}),
      },
      receipt,
    );

    const now = new Date();
    await knex.transaction(async (trx) => {
      await trx(LOG).insert({
        id: logId,
        task_id: task.id,
        bank_account: account.id,
        file_name: input.file.name.slice(0, 255),
        number_of_transactions: final.length,
        closing_balance: bounds.closingBalance,
        start_date: bounds.startDate,
        end_date: bounds.endDate,
        detected_date_format: dateFormat,
        detected_amount_format: amountFormat,
        detected_header_index: headerIndex,
        detected_transaction_starting_index: extracted.start,
        detected_transaction_ending_index: extracted.end,
        status: 'notStarted',
        currency: account.currency,
        total_debits: totals.totalDebits,
        total_credits: totals.totalCredits,
        total_debit_transactions: totals.totalDebitTransactions,
        total_credit_transactions: totals.totalCreditTransactions,
        created_by_id: actor.userId,
        created_at: now,
      });
      let sort = 0;
      for (const column of columns)
        await trx(MAPS).insert({
          id: randomUUID(),
          log_id: logId,
          sort: sort++,
          header_text: column.headerText.slice(0, 255),
          maps_to: column.mapsTo,
          column_index: column.index,
          variable: column.variable.slice(0, 140),
        });
    });
    const conflicts =
      bounds.startDate && bounds.endDate
        ? await this.conflicts(knex, account.id, bounds.startDate, bounds.endDate)
        : [];
    return {
      log: await this.readLog(logId),
      task,
      detected: {
        headerIndex,
        columns: columns.map(({ index, headerText, variable, mapsTo }) => ({ index, headerText, variable, mapsTo })),
        dateFormat,
        amountFormat,
        fromBankMapping,
      },
      sample: grid.slice(0, SAMPLE_ROWS),
      rowOffset: ROW_OFFSET,
      skipped,
      conflicts,
    };
  }

  /**
   * Duplicate protection: a line is a duplicate when the account has a bank transaction (not cancelled) with the same transaction id,
   * or the same date, amounts, description and reference. A statement that says the same thing twice is two lines: the account's N
   * transactions of one kind take away the first N lines of that kind.
   */
  private async withoutDuplicates(
    knex: Knex,
    bankAccount: string,
    lines: readonly FinalTransaction[],
    skipped: SkippedLine[],
  ): Promise<FinalTransaction[]> {
    const keyOf = (date: string, deposit: number, withdrawal: number, description: string, reference: string) =>
      [date, deposit.toFixed(2), withdrawal.toFixed(2), description, reference].join('|');
    const dates = lines.map((line) => line.date!).sort();
    const have = new Map<string, number>();
    const ids = new Set<string>();
    if (dates.length) {
      const rows = (await knex('bank_transactions')
        .select('date', 'deposit', 'withdrawal', 'description', 'reference_number', 'transaction_id')
        .where('bank_account', bankAccount)
        .whereNot('status', 'cancelled')
        .whereBetween('date', [dates[0], dates[dates.length - 1]])) as Row[];
      for (const row of rows) {
        const key = keyOf(
          day(row.date) ?? '',
          numberOf(row.deposit),
          numberOf(row.withdrawal),
          str(row.description).trim(),
          str(row.reference_number).trim(),
        );
        have.set(key, (have.get(key) ?? 0) + 1);
        if (row.transaction_id) ids.add(str(row.transaction_id));
      }
    }
    const kept: FinalTransaction[] = [];
    for (const line of lines) {
      const transactionId = cellText(line.row.transactionId);
      const key = keyOf(
        line.date!,
        line.deposit,
        line.withdrawal,
        cellText(line.row.description),
        cellText(line.row.reference),
      );
      const left = have.get(key) ?? 0;
      if ((transactionId && ids.has(transactionId)) || left > 0) {
        if (left > 0) have.set(key, left - 1);
        skipped.push({
          row: line.sourceRow,
          reason: 'ACCOUNTING_BANK_STATEMENT_DUPLICATE',
          date: line.date,
          deposit: line.deposit,
          withdrawal: line.withdrawal,
          description: cellText(line.row.description) || null,
        });
      } else kept.push(line);
    }
    return kept;
  }

  /** `check_for_conflicts`: what the account already holds between the statement's first and last day. */
  private async conflicts(knex: Knex, bankAccount: string, start: string, end: string): Promise<Row[]> {
    const rows = (await knex('bank_transactions')
      .select('id', 'number', 'date', 'withdrawal', 'deposit', 'description', 'reference_number', 'currency')
      .where('bank_account', bankAccount)
      .whereNot('status', 'cancelled')
      .whereBetween('date', [start, end])
      .orderBy('date')
      .limit(CONFLICT_LIMIT)) as Row[];
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      date: day(row.date),
      withdrawal: numberOf(row.withdrawal),
      deposit: numberOf(row.deposit),
      description: row.description ?? null,
      referenceNumber: row.reference_number ?? null,
      currency: row.currency ?? null,
    }));
  }

  /** The workbook the Excel import reads: the template's own header rows, then each line at row `sourceRow + 3`. */
  private async canonical(
    actor: ExcelActor,
    input: StatementInput,
    account: { code: string; currency: string | null },
    lines: readonly FinalTransaction[],
    logId: string,
  ): Promise<Uint8Array> {
    const template = await this.deps.excel().template(actor, BANK_TRANSACTION, {
      ...(input.titles ? { titles: input.titles } : {}),
      ...(input.locale ? { locale: input.locale } : {}),
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(template.buffer) as unknown as ExcelJS.Buffer);
    const sheet = workbook.worksheets[0];
    const keys = new Map<string, number>();
    for (let rowNumber = 1; rowNumber <= ROW_OFFSET && !keys.has('referenceNo'); rowNumber += 1) {
      const header = sheet.getRow(rowNumber);
      header.eachCell((cell, column) => {
        const value = str(cell.value).trim();
        if (value) keys.set(value, column);
      });
    }
    const put = (rowNumber: number, key: string, value: string | number | null) => {
      const column = keys.get(key);
      if (column && value !== null && value !== '') sheet.getRow(rowNumber).getCell(column).value = value;
    };
    for (const line of lines) {
      const at = line.sourceRow + ROW_OFFSET;
      put(at, 'referenceNo', `${logId.slice(0, 8)}-${line.sourceRow}`);
      put(at, 'date', line.date);
      put(at, 'bankAccount', account.code);
      put(at, 'currency', account.currency);
      put(at, 'deposit', line.deposit || null);
      put(at, 'withdrawal', line.withdrawal || null);
      put(at, 'description', cellText(line.row.description));
      put(at, 'referenceNumber', cellText(line.row.reference));
      put(at, 'transactionId', cellText(line.row.transactionId));
      put(at, 'transactionType', cellText(line.row.transactionType));
      put(at, 'bankPartyName', cellText(line.row.partyName));
      put(at, 'bankPartyIban', cellText(line.row.partyIban));
      put(at, 'bankPartyAccountNumber', cellText(line.row.partyAccountNumber));
      const included = Number(cellText(line.row.includedFee).replace(/,/gu, ''));
      const excluded = Number(cellText(line.row.excludedFee).replace(/,/gu, ''));
      put(at, 'includedFee', Number.isFinite(included) && included ? included : null);
      put(at, 'excludedFee', Number.isFinite(excluded) && excluded ? excluded : null);
    }
    return new Uint8Array(await workbook.xlsx.writeBuffer());
  }

  // -------------------------------------------------------------------------------------------------------------------
  // Confirm, history

  /** Runs the import: every transaction is approved as it is made (`insert_transactions` submits each one). */
  confirm(actor: ExcelActor, taskId: string, receipt?: OperationReceipt): Promise<ExcelTask> {
    return this.deps.excel().confirm(taskId, actor, { submitAfter: true }, receipt);
  }

  async readLog(id: string): Promise<Row> {
    const knex = await this.knex();
    const row = (await knex(LOG).where('id', id).first()) as Row | undefined;
    if (!row) throw new AccountingError('ACCOUNTING_BANK_STATEMENT_EMPTY', 'There is no such statement import.', 'id');
    const columns = (await knex(MAPS).where('log_id', id).orderBy('sort')) as Row[];
    return { ...this.logView(row), columnMapping: columns.map((column) => this.mapView(column)) };
  }

  private mapView(row: Row): Row {
    return {
      headerText: row.header_text,
      variable: row.variable,
      mapsTo: row.maps_to,
      index: row.column_index,
    };
  }

  private logView(row: Row): Row {
    return {
      id: row.id,
      taskId: row.task_id,
      bankAccount: row.bank_account,
      fileName: row.file_name,
      numberOfTransactions: numberOf(row.number_of_transactions),
      closingBalance: row.closing_balance === null ? null : numberOf(row.closing_balance),
      startDate: day(row.start_date),
      endDate: day(row.end_date),
      detectedDateFormat: row.detected_date_format,
      detectedAmountFormat: row.detected_amount_format,
      detectedHeaderIndex: numberOf(row.detected_header_index),
      detectedTransactionStartingIndex: row.detected_transaction_starting_index,
      detectedTransactionEndingIndex: row.detected_transaction_ending_index,
      status: row.status,
      currency: row.currency,
      totalDebits: numberOf(row.total_debits),
      totalCredits: numberOf(row.total_credits),
      totalDebitTransactions: numberOf(row.total_debit_transactions),
      totalCreditTransactions: numberOf(row.total_credit_transactions),
      createdById: row.created_by_id,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    };
  }

  async list(query: {
    bankAccount?: string | undefined;
    createdById?: string | undefined;
    limit: number;
    offset: number;
  }): Promise<{ rows: Row[]; hasMore: boolean }> {
    const knex = await this.knex();
    const rows = (await knex(LOG)
      .modify((builder) => {
        if (query.bankAccount) builder.where('bank_account', query.bankAccount);
        if (query.createdById) builder.where('created_by_id', query.createdById);
      })
      .orderBy('created_at', 'desc')
      .orderBy('id')
      .limit(query.limit + 1)
      .offset(query.offset)) as Row[];
    return { rows: rows.slice(0, query.limit).map((row) => this.logView(row)), hasMore: rows.length > query.limit };
  }

  // -------------------------------------------------------------------------------------------------------------------
  // After the import

  /**
   * Called when the Excel import of a statement ends: the closing balance of the file's last day, the bank's mapping, the rules,
   * and the log completed (the end of `insert_transactions`). An import that is not a statement's has no log and is left alone.
   */
  async afterImport(taskId: string): Promise<void> {
    const knex = await this.knex();
    const log = (await knex(LOG).where('task_id', taskId).first()) as Row | undefined;
    if (!log || log.status === 'completed') return;
    const bankAccount = str(log.bank_account);
    if (log.closing_balance !== null && log.closing_balance !== undefined && log.end_date)
      await this.deps
        .bank()
        .setClosingBalance(bankAccount, day(log.end_date)!, numberOf(log.closing_balance), str(log.created_by_id) || '');
    await this.saveBankMapping(knex, bankAccount, str(log.id));
    await this.deps.bank().runRules(false);
    await knex(LOG).where('id', str(log.id)).update({ status: 'completed' });
  }

  /** `update_mapping_db`: the bank keeps the columns the statement used, by heading, for the next statement. */
  private async saveBankMapping(knex: Knex, bankAccount: string, logId: string): Promise<void> {
    const bank = (await knex('bank_accounts').select('bank').where('id', bankAccount).first()) as Row | undefined;
    if (!bank?.bank) return;
    const used = (await knex(MAPS).where('log_id', logId).whereNot('maps_to', 'doNotImport').orderBy('sort')) as Row[];
    const rows = used
      .map((row, sort) => ({
        field: FIELD_OF_TARGET[str(row.maps_to) as ColumnTarget],
        heading: str(row.header_text),
        sort,
      }))
      .filter((row) => row.field && row.heading);
    if (!rows.length) return;
    await knex.transaction(async (trx) => {
      await trx('bank_transaction_mappings').where('document_id', str(bank.bank)).delete();
      for (const row of rows)
        await trx('bank_transaction_mappings').insert({
          id: randomUUID(),
          document_id: str(bank.bank),
          sort: row.sort,
          bank_transaction_field: row.field,
          file_field: row.heading.slice(0, 255),
        });
    });
  }
}

export type { Grid };
export { COLUMN_TARGETS };
