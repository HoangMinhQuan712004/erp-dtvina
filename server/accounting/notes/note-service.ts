import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { AuditService } from '../../audit/service.js';
import { AccountingError } from '../errors.js';
import type { SourceRegistry } from '../financial/sources.js';
import { reportContext, rowsOf, str } from '../reports/shared.js';
import { B09_DNN_CHECKS, B09_DNN_SOURCES } from './b09-dnn-sources.js';
import { B09_DNNKLT_CHECKS, B09_DNNKLT_SOURCES } from './b09-dnnklt-sources.js';
import { B09_DNSN_CHECKS, B09_DNSN_SOURCES } from './b09-dnsn-sources.js';
import {
  B09_DN_CHECKS,
  B09_DN_SOURCES,
  B09_DNKLT_CHECKS,
  B09_DNKLT_SOURCES,
} from './b09-tt99-sources.js';
import type { RowSource } from './note-dsl.js';
import {
  assemble,
  autoFigures,
  type GridRow,
  type NoteYear,
  type Typed,
  type TypedNames,
} from './note-figures.js';
import { FINANCIAL_NOTE_TYPE } from './financial-note-type.js';
import { interimRange } from '../financial/interim.js';
import {
  interimNoteQuarter,
  type NoteForm,
  type NoteFormKey,
} from './note-types.js';
import { NOTE_FORMS } from './note-forms.js';

function periodOfNote(
  key: NoteFormKey,
  year: NoteYear,
): { readonly start: string; readonly end: string } {
  const quarter = interimNoteQuarter(key);
  if (!quarter) return { start: year.start, end: year.end };
  const range = interimRange(
    [{ id: year.id, name: '', start: year.start, end: year.end }],
    { quarter, fiscalYear: year.id },
  );
  return { start: range.quarterStart, end: range.quarterEnd };
}

/** The reading of each form's figures: only the forms built so far have one. */
export const NOTE_SOURCES: Partial<
  Record<NoteFormKey, Readonly<Record<number, RowSource>>>
> = {
  b09dnn: B09_DNN_SOURCES,
  b09dnnklt: B09_DNNKLT_SOURCES,
  b09dnsn: B09_DNSN_SOURCES,
  b09dn: B09_DN_SOURCES,
  b09dnklt: B09_DNKLT_SOURCES,
};

/** The sums a form's typed tables must agree with, by form. */
const NOTE_CHECKS: Partial<Record<NoteFormKey, typeof B09_DNSN_CHECKS>> = {
  b09dnn: B09_DNN_CHECKS,
  b09dnnklt: B09_DNNKLT_CHECKS,
  b09dnsn: B09_DNSN_CHECKS,
  b09dn: B09_DN_CHECKS,
  b09dnklt: B09_DNKLT_CHECKS,
};

/**
 * Whether every ledger line of the accounts names its party, as far as the note reads: no line of the year is without one, and what the
 * lines before the year without one left owing is nil.
 */
async function partyKnown(
  knex: Knex,
  accounts: readonly string[],
  year: NoteYear,
): Promise<boolean> {
  const ids = (
    await rowsOf(
      knex('accounts').select('id', 'account_number').where('is_group', false),
    )
  )
    .filter((row) =>
      accounts.some((n) => str(row.account_number).startsWith(n)),
    )
    .map((row) => str(row.id));
  if (!ids.length) return true;
  const unnamed = () =>
    knex('gl_entries')
      .whereIn('account', ids)
      .where('is_cancelled', false)
      .whereNull('party');
  const inYear = await rowsOf(
    unnamed()
      .select('id')
      .where('posting_date', '>=', year.start)
      .where('posting_date', '<=', year.end)
      .limit(1),
  );
  if (inYear.length) return false;
  const [before] = await rowsOf(
    unnamed()
      .where('posting_date', '<', year.start)
      .sum({ debit: 'debit', credit: 'credit' }),
  );
  return (
    Math.abs(Number(before?.debit ?? 0) - Number(before?.credit ?? 0)) < 0.5
  );
}

export interface NoteDeps {
  readonly connection: () => DatabaseConnection;
  readonly registry: () => SourceRegistry;
  readonly audit: () => AuditService | undefined;
}

export interface NoteView {
  readonly note: {
    readonly id: string;
    readonly name: string;
    readonly fiscalYear: string;
    readonly yearName: string;
    readonly form: string;
    readonly formKey: NoteFormKey;
    readonly formLine: string;
    readonly issuedLine: string;
    readonly state: 'draft' | 'final';
    readonly version: number;
    readonly finalizedAt: string | null;
    readonly start: string;
    readonly end: string;
  };
  readonly tables: NoteForm['tables'];
  /** The rows of the form in order, with the figures; a line made for an account has the key `order/number`. */
  readonly rows: readonly (GridRow & {
    readonly manualCells: readonly boolean[];
    /** The person who writes the note names this line (the circular leaves its name to them). */
    readonly typedName: boolean;
    /** Why a line the ledger could give is typed here. */
    readonly hint?: 'noLender';
  })[];
  /** The typed parts, by the `order` of the part. */
  readonly texts: Readonly<Record<string, string>>;
  /** Where "Đầu năm" and "Năm trước" come from: the ledger, or the final note of the year before. */
  readonly comparison: 'ledger' | 'priorNote';
  /** The sums that must agree with a statement and do not (a typed total against a line of the balance sheet). */
  readonly checks: readonly {
    readonly table: string;
    readonly label: string;
    readonly column: number;
    readonly note: number;
    readonly statement: number;
  }[];
}

/** A stored moment as ISO text: a date on PostgreSQL, a number of milliseconds on SQLite. */
function instantText(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const at =
    value instanceof Date
      ? value
      : new Date(typeof value === 'number' ? value : str(value));
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

const asNumber = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);

export class NoteService {
  constructor(private readonly deps: NoteDeps) {}

  private async knex(): Promise<Knex> {
    return this.deps.connection().client<Knex>();
  }

  private async load(id: string): Promise<{
    note: Record<string, unknown>;
    year: NoteYear & { name: string };
    form: NoteForm;
  }> {
    const knex = await this.knex();
    const note = (await knex('financial_notes').where('id', id).first()) as
      Record<string, unknown> | undefined;
    if (!note)
      throw new AccountingError(
        'ACCOUNTING_NOTE_FORM',
        'The note does not exist.',
      );
    const year = (await knex('fiscal_years')
      .where('id', str(note.fiscal_year))
      .first()) as Record<string, unknown> | undefined;
    const form = NOTE_FORMS.find((f) => f.key === str(note.note_form));
    if (!year || !form)
      throw new AccountingError(
        'ACCOUNTING_NOTE_FORM',
        'The fiscal year or the form of the note is gone.',
      );
    const day = (value: unknown): string =>
      value instanceof Date
        ? value.toISOString().slice(0, 10)
        : str(value).slice(0, 10);
    return {
      note,
      year: {
        id: str(year.id),
        name: str(year.name),
        start: day(year.year_start_date),
        end: day(year.year_end_date),
      },
      form,
    };
  }

  private async typed(id: string): Promise<{
    typed: Typed;
    names: TypedNames;
    texts: Record<string, string>;
  }> {
    const knex = await this.knex();
    const cells = await rowsOf(
      knex('financial_note_cells').where('note_id', id),
    );
    const typed = new Map<string, number>();
    const names = new Map<string, string>();
    for (const cell of cells) {
      if (Number(cell.col) === -1) {
        if (cell.note) names.set(str(cell.row_key), str(cell.note));
      } else if (cell.note)
        names.set(`${str(cell.row_key)}:${Number(cell.col)}`, str(cell.note));
      else if (cell.amount !== null && cell.amount !== undefined)
        typed.set(
          `${str(cell.row_key)}:${Number(cell.col)}`,
          Number(cell.amount),
        );
    }
    const texts: Record<string, string> = {};
    for (const row of await rowsOf(
      knex('financial_note_texts').where('note_id', id),
    ))
      texts[String(Number(row.part_key))] = str(row.text);
    return { typed, names, texts };
  }

  /** The sources of a form for a year: a line the ledger can give when it names the parties reads it then, and is typed when not. */
  private async sourcesOf(
    form: NoteForm,
    year: NoteYear,
  ): Promise<{
    sources: Readonly<Record<number, RowSource>>;
    typedForNoParty: ReadonlySet<number>;
  }> {
    const knex = await this.knex();
    const sources = { ...(NOTE_SOURCES[form.key] ?? {}) };
    const typedForNoParty = new Set<number>();
    for (const [order, source] of Object.entries(sources)) {
      const read = source.whenPartyKnown;
      if (!read) continue;
      if (await partyKnown(knex, read.accounts, year))
        sources[Number(order)] = { ...source, cells: read.cells };
      else typedForNoParty.add(Number(order));
    }
    return { sources, typedForNoParty };
  }

  /** The note as the screen draws it: the figures of the ledger (or of the snapshot once final) with what the person typed. */
  async view(id: string): Promise<NoteView> {
    const { note, year, form } = await this.load(id);
    const { sources, typedForNoParty } = await this.sourcesOf(form, year);
    const { typed, names, texts } = await this.typed(id);
    const final = str(note.note_state) === 'final';
    let comparison: NoteView['comparison'] = 'ledger';
    let rows: GridRow[];
    const snapshot =
      final && note.snapshot
        ? (JSON.parse(str(note.snapshot)) as Snapshot)
        : null;
    const checks: NoteView['checks'] extends readonly (infer C)[]
      ? C[]
      : never = [];
    if (snapshot) rows = fromSnapshot(form, snapshot);
    else {
      const knex = await this.knex();
      const ctx = await reportContext(this.deps.connection());
      const auto = await autoFigures(
        { ctx, registry: this.deps.registry() },
        sources,
        year,
      );
      rows = assemble(form, sources, auto, typed, names);
      const prior = await this.priorSnapshot(knex, form, year);
      if (prior) {
        comparison = 'priorNote';
        rows = lift(form, rows, prior);
      }
      for (const check of NOTE_CHECKS[form.key] ?? []) {
        const against = await autoFigures(
          { ctx, registry: this.deps.registry() },
          { 1: check.statement },
          year,
        );
        const total = rows.find((row) => row.key === check.row);
        [0, 1].forEach((column) => {
          const statement = against.values.get('1')?.[column] ?? 0;
          const value = total?.cells[column]?.value ?? 0;
          if (Math.abs(value - statement) >= 0.5)
            checks.push({
              table: check.table,
              label: check.label,
              column,
              note: value,
              statement,
            });
        });
      }
    }
    return {
      note: {
        id,
        name: str(note.name),
        fiscalYear: year.id,
        yearName: year.name,
        form: form.form,
        formKey: form.key,
        formLine: form.formLine,
        issuedLine: form.issuedLine,
        state: final ? 'final' : 'draft',
        version: Number(note.note_version ?? 1),
        finalizedAt: instantText(note.finalized_at),
        // An interim note is of its quarter, not of the year.
        ...periodOfNote(form.key, year),
      },
      tables: form.tables,
      rows: rows.map((row) => ({
        ...row,
        manualCells: row.cells.map((cell) => cell.source === 'manual'),
        typedName: sources[row.row.order]?.typedName === true,
        ...(!final && typedForNoParty.has(row.row.order)
          ? { hint: 'noLender' as const }
          : {}),
      })),
      texts,
      comparison,
      checks,
    };
  }

  /** The final note of the fiscal year before, for the same form: its snapshot gives "Đầu năm" and "Năm trước" (TT133 Điều 81 mục 2.5.5). */
  private async priorSnapshot(
    knex: Knex,
    form: NoteForm,
    year: NoteYear,
  ): Promise<Snapshot | null> {
    const before = new Date(`${year.start}T00:00:00Z`);
    before.setUTCDate(before.getUTCDate() - 1);
    const day = before.toISOString().slice(0, 10);
    const prior = (await knex('fiscal_years')
      .where('year_start_date', '<=', day)
      .where('year_end_date', '>=', day)
      .first()) as Record<string, unknown> | undefined;
    if (!prior) return null;
    const found = (await knex('financial_notes')
      .where({
        fiscal_year: str(prior.id),
        note_form: form.key,
        note_state: 'final',
      })
      .first()) as Record<string, unknown> | undefined;
    return found?.snapshot
      ? (JSON.parse(str(found.snapshot)) as Snapshot)
      : null;
  }

  private async mayChange(
    id: string,
    version: number,
  ): Promise<Record<string, unknown>> {
    const { note } = await this.load(id);
    if (str(note.note_state) === 'final')
      throw new AccountingError('ACCOUNTING_NOTE_FINAL', 'The note is final.');
    if (Number(note.note_version ?? 1) !== version)
      throw new AccountingError(
        'ACCOUNTING_NOTE_STALE',
        'The note was changed by someone else.',
      );
    return note;
  }

  private async bump(
    tx: DatabaseConnection,
    id: string,
    userId: string,
    version: number,
  ): Promise<number> {
    const knex = await tx.client<Knex>();
    const changed = await knex('financial_notes')
      .where({ id, note_version: version })
      .update({
        note_version: version + 1,
        updated_at: new Date(),
        updated_by_id: userId,
      });
    if (!changed)
      throw new AccountingError(
        'ACCOUNTING_NOTE_STALE',
        'The note was changed by someone else.',
      );
    return version + 1;
  }

  /** Writes the words of one part of the note (the circular's "phần chữ"); an empty text takes the part away. */
  async saveText(
    id: string,
    part: number,
    value: string,
    version: number,
    userId: string,
  ): Promise<number> {
    const note = await this.mayChange(id, version);
    const { form } = await this.load(id);
    if (
      !form.rows.some(
        (row) =>
          row.order === part &&
          (row.type === 'part' ||
            row.type === 'text' ||
            row.type === 'tableLabel'),
      )
    )
      throw new AccountingError(
        'ACCOUNTING_NOTE_CELL',
        'The part does not exist.',
        'part',
      );
    return this.deps.connection().transaction(async (tx) => {
      const knex = await tx.client<Knex>();
      const before = (await knex('financial_note_texts')
        .where({ note_id: id, part_key: part })
        .first()) as Record<string, unknown> | undefined;
      const text = value.trim() ? value : '';
      if (!text)
        await knex('financial_note_texts')
          .where({ note_id: id, part_key: part })
          .delete();
      else if (before)
        await knex('financial_note_texts')
          .where({ id: str(before.id) })
          .update({ text, updated_at: new Date(), updated_by_id: userId });
      else
        await knex('financial_note_texts').insert({
          id: randomUUID(),
          note_id: id,
          part_key: part,
          text,
          updated_by_id: userId,
          updated_at: new Date(),
        });
      const next = await this.bump(tx, id, userId, version);
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'accounting.noteText',
        objectType: FINANCIAL_NOTE_TYPE,
        objectId: id,
        objectLabel: str(note.name),
        changes: {
          details: {
            part,
            before: before ? str(before.text) : '',
            after: text,
          },
        },
      });
      return next;
    });
  }

  /** Writes one typed cell (`column` -1 is the name of a line the person names; a cell of a text column takes `name` too). */
  async saveCell(
    id: string,
    rowKey: string,
    column: number,
    value: { amount?: number | null; name?: string | null },
    version: number,
    userId: string,
  ): Promise<number> {
    const note = await this.mayChange(id, version);
    const { form, year } = await this.load(id);
    const order = Number(rowKey.split('/')[0]);
    const source = (await this.sourcesOf(form, year)).sources[order];
    const row = form.rows.find((r) => r.order === order);
    const words =
      column === -1 ||
      form.tables
        .find((table) => table.id === row?.table)
        ?.textColumns?.includes(column) === true;
    const typedCell =
      column === -1
        ? source?.typedName === true
        : source?.cells[column]?.kind === 'manual';
    if (!row || row.type !== 'tableRow' || !typedCell)
      throw new AccountingError(
        'ACCOUNTING_NOTE_CELL',
        'This cell is not typed by hand.',
        'cell',
      );
    if (
      !words &&
      value.amount !== null &&
      value.amount !== undefined &&
      !Number.isFinite(value.amount)
    )
      throw new AccountingError(
        'ACCOUNTING_NOTE_CELL',
        'The figure is not valid.',
        'amount',
      );
    return this.deps.connection().transaction(async (tx) => {
      const knex = await tx.client<Knex>();
      const where = { note_id: id, row_key: rowKey, col: column };
      const before = (await knex('financial_note_cells')
        .where(where)
        .first()) as Record<string, unknown> | undefined;
      const amount = words ? null : (value.amount ?? null);
      const name = words ? value.name?.trim() || null : null;
      if (amount === null && name === null) {
        if (before)
          await knex('financial_note_cells')
            .where({ id: str(before.id) })
            .delete();
      } else if (before)
        await knex('financial_note_cells')
          .where({ id: str(before.id) })
          .update({
            amount,
            note: name,
            updated_by_id: userId,
            updated_at: new Date(),
          });
      else
        await knex('financial_note_cells').insert({
          id: randomUUID(),
          ...where,
          amount,
          note: name,
          updated_by_id: userId,
          updated_at: new Date(),
        });
      const next = await this.bump(tx, id, userId, version);
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'accounting.noteCell',
        objectType: FINANCIAL_NOTE_TYPE,
        objectId: id,
        objectLabel: str(note.name),
        changes: {
          details: {
            row: rowKey,
            column,
            before: before
              ? (asNumber(before.amount) ?? str(before.note))
              : null,
            after: words ? name : amount,
          },
        },
      });
      return next;
    });
  }

  /** Chốt: keeps the figures as they are now (the ledger's and the typed ones), so next year's note reads them as "Đầu năm". */
  async finalize(id: string, version: number, userId: string): Promise<number> {
    const note = await this.mayChange(id, version);
    const view = await this.view(id);
    const snapshot: Snapshot = {
      rows: view.rows.map((row) => ({
        key: row.key,
        order: row.row.order,
        name: row.name,
        cells: row.cells.map((cell) => ({
          value: cell.value,
          source: cell.source,
          ...(cell.text ? { text: cell.text } : {}),
        })),
      })),
    };
    return this.deps.connection().transaction(async (tx) => {
      const knex = await tx.client<Knex>();
      await knex('financial_notes')
        .where({ id })
        .update({
          note_state: 'final',
          finalized_at: new Date(),
          finalized_by_id: userId,
          snapshot: JSON.stringify(snapshot),
        });
      const next = await this.bump(tx, id, userId, version);
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'accounting.noteFinalize',
        objectType: FINANCIAL_NOTE_TYPE,
        objectId: id,
        objectLabel: str(note.name),
        changes: { details: {} },
      });
      return next;
    });
  }

  /** Mở lại: a final note is changed only after this, which the log keeps. */
  async reopen(id: string, version: number, userId: string): Promise<number> {
    const { note } = await this.load(id);
    if (str(note.note_state) !== 'final')
      throw new AccountingError(
        'ACCOUNTING_NOTE_FINAL',
        'The note is not final.',
      );
    if (Number(note.note_version ?? 1) !== version)
      throw new AccountingError(
        'ACCOUNTING_NOTE_STALE',
        'The note was changed by someone else.',
      );
    return this.deps.connection().transaction(async (tx) => {
      const knex = await tx.client<Knex>();
      await knex('financial_notes').where({ id }).update({
        note_state: 'draft',
        finalized_at: null,
        finalized_by_id: null,
        snapshot: null,
      });
      const next = await this.bump(tx, id, userId, version);
      await this.deps.audit()?.record(tx, {
        category: 'data',
        action: 'accounting.noteReopen',
        objectType: FINANCIAL_NOTE_TYPE,
        objectId: id,
        objectLabel: str(note.name),
        changes: { details: {} },
      });
      return next;
    });
  }
}

interface Snapshot {
  readonly rows: readonly {
    readonly key: string;
    readonly order: number;
    readonly name: string | null;
    readonly cells: readonly {
      readonly value: number | null;
      readonly source: string;
      readonly text?: string;
    }[];
  }[];
}

const SNAPSHOT_SOURCES = new Set(['auto', 'manual', 'total']);

/** The grid a final note shows: the figures kept when it was made final. */
function fromSnapshot(form: NoteForm, snapshot: Snapshot): GridRow[] {
  const out: GridRow[] = [];
  for (const row of snapshot.rows) {
    const def = form.rows.find((r) => r.order === row.order);
    if (!def) continue;
    out.push({
      key: row.key,
      row: def,
      name: row.name,
      cells: row.cells.map((cell) => ({
        value: cell.value,
        source: SNAPSHOT_SOURCES.has(cell.source)
          ? (cell.source as 'auto')
          : 'auto',
        ...(cell.text ? { text: cell.text } : {}),
      })),
    });
  }
  return out;
}

/**
 * "Đầu năm" and "Năm trước" from the final note of the year before: the column named so takes the figure of "Cuối năm" (or "Năm nay") of the
 * same line of that note when it has one (TT133 Điều 81 mục 2.5.5 to 2.5.7). Where "Cuối năm" and "Đầu năm" head groups of columns,
 * a column of the opening group takes the closing column of the same name.
 */
function lift(form: NoteForm, rows: GridRow[], prior: Snapshot): GridRow[] {
  const byKey = new Map(prior.rows.map((row) => [row.key, row]));
  const tableOf = new Map(form.tables.map((t) => [t.id, t]));
  return rows.map((row) => {
    const table = row.row.table ? tableOf.get(row.row.table) : undefined;
    const before = byKey.get(row.key);
    if (!table || !before) return row;
    const cells = row.cells.map((cell, index) => {
      const name = table.columns[index];
      const group = table.columnGroups?.find((g) => g.columns.includes(index));
      const closingGroup = table.columnGroups?.find(
        (g) =>
          g.label ===
          (group?.label === 'Đầu năm'
            ? 'Cuối năm'
            : group?.label === 'Năm trước'
              ? 'Năm nay'
              : undefined),
      );
      const from = closingGroup
        ? (closingGroup.columns.find((c) => table.columns[c] === name) ?? -1)
        : name === 'Đầu năm'
          ? table.columns.indexOf('Cuối năm')
          : name === 'Năm trước'
            ? table.columns.indexOf('Năm nay')
            : // The tables of the fixed assets name the opening and the closing figure on their own.
              name === 'Số dư đầu năm'
              ? table.columns.indexOf('Số dư cuối năm')
              : name === 'Số đầu năm'
                ? table.columns.indexOf('Số cuối năm')
                : -1;
      if (from < 0 || cell.source === 'manual') return cell;
      const value = before.cells[from]?.value;
      return value === undefined ? cell : { value, source: cell.source };
    });
    return { ...row, cells };
  });
}
