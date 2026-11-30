import { randomUUID } from 'node:crypto';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import type { Knex } from 'knex';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { TodoService } from '../todo/service.js';
import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { addressesOf, type AccountingMailer } from './accounting-mail.js';
import {
  AUTO_REPEAT_COLLECTION,
  DEFAULT_MESSAGE,
  copyOf,
  isCompleted,
  repeatSchedule,
  nextScheduleDate,
  renderDocText,
  typedValues,
  type RepeatSchedule,
} from './auto-repeat.js';
import { todayOf } from './invoice-build.js';
import { dateText, flag, text } from './records.js';

/**
 * The daily job of the auto repeat (Frappe `create_repeated_entries` and `AutoRepeat.create_documents`; docs/design/accounting-fields/
 * gd2-nhac-no-lap-lai-bao-cao.md 4.3).
 *
 * Like ERPNext it picks every `Active` record whose `next_schedule_date` has come and makes a document only when that date is exactly
 * today (`auto_repeat.py:606`), so a day the scheduler missed leaves the record where it was. The job ticks every hour, which only
 * matters to a run that died half way: the date is still today, so the next tick finishes it.
 *
 * One document for one record and one date, whichever process runs it, however often: the row of `autoRepeatRuns` with the unique key
 * (`autoRepeat`, `scheduleDate`) is inserted BEFORE the document is made. A process that loses the insert finds the row `created` (done)
 * or `claimed` (another process is on it; after {@link CLAIM_LEASE_MS} the claim is taken over, and a document that the dead process
 * made, found by the `autoRepeat` it carries and its date, is adopted instead of made twice).
 */

export const CLAIM_LEASE_MS = 10 * 60_000;

type Row = Record<string, unknown>;

export interface AutoRepeatServiceDeps {
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  readonly documents: () => DocumentService;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly mailer: () => AccountingMailer;
  /** Assign To: the people of `assignee` are given each document made (`assign_to.add`). */
  readonly todos?: () => TodoService;
  readonly logger?: { warn: (bindings: object, message: string) => void };
  readonly today?: () => string;
  readonly now?: () => Date;
}

export const autoRepeatServiceToken: ServiceToken<AutoRepeatService> =
  createServiceToken('erp2.accounting.autoRepeat');

/** The words that name a document in the notices. */
const LABELS: Record<string, string> = {
  journalEntry: 'Journal entry',
  paymentEntry: 'Payment entry',
};

export interface SweepResult {
  readonly made: number;
  readonly failed: number;
  readonly skipped: number;
}

export class AutoRepeatService {
  constructor(private readonly deps: AutoRepeatServiceDeps) {}

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }
  private today(): string {
    return (this.deps.today ?? (() => todayOf()))();
  }

  /**
   * `get_auto_repeat_entries` and `create_repeated_entries`: every active record whose next date has come and whose end date has not
   * passed it. Any process may call it; a record is worked on by one at a time.
   */
  async sweep(today = this.today()): Promise<SweepResult> {
    const due = await this.connection.query
      .selectFrom(AUTO_REPEAT_COLLECTION)
      .select(['id', 'endDate', 'nextScheduleDate'])
      .where('repeatStatus', '=', 'active')
      .where('nextScheduleDate', '<=', today)
      .execute<Row>();
    const total = { made: 0, failed: 0, skipped: 0 };
    for (const row of due) {
      const end = dateText(row.endDate);
      const next = dateText(row.nextScheduleDate);
      // `end_date >= next_schedule_date or end_date is null`.
      if (end && next && end < next) continue;
      try {
        const done = await this.run(String(row.id), today);
        total.made += done.made;
        total.failed += done.failed;
        total.skipped += done.skipped;
      } catch (error) {
        this.deps.logger?.warn(
          { autoRepeat: row.id, error: (error as Error).message },
          'auto repeat run failed',
        );
      }
    }
    return total;
  }

  /**
   * `create_repeated_entries` for one record: a document is made only when its next date is exactly today (a day the scheduler
   * missed leaves the date behind, as in ERPNext), then the next date is worked out and a record whose end date has passed is
   * `Completed`.
   */
  async run(id: string, today = this.today()): Promise<SweepResult> {
    const total = { made: 0, failed: 0, skipped: 0 };
    const repeat = await this.read(id);
    if (!repeat) return total;
    const date = dateText(repeat.nextScheduleDate);
    if (date === today && !flag(repeat.disabled) && repeat.repeatStatus === 'active') {
      const schedule = await this.scheduleOf(repeat);
      const claimed = await this.claim(id, date);
      if (claimed !== 'busy') {
        // `done`: another process (or an earlier run) made this date and did not get as far as the next one: move on from it.
        const outcome =
          claimed === 'done'
            ? undefined
            : await this.make(repeat, schedule, date, today, claimed);
        if (outcome) total[outcome.kind] += 1;
        if (outcome?.kind !== 'failed')
          await this.setNext(id, nextScheduleDate(schedule, date, today));
      }
    }
    // `is_completed`: the end date has passed.
    const after = await this.read(id);
    if (after && isCompleted(dateText(after.endDate), today))
      await this.complete(id, today);
    return total;
  }

  /** `get_auto_repeat_schedule`: the dates the record will make a document on; undefined when there is no such record. */
  async scheduleDates(id: string, today = this.today()): Promise<string[] | undefined> {
    const repeat = await this.read(id);
    return repeat ? repeatSchedule(await this.scheduleOf(repeat), today) : undefined;
  }

  private async read(id: string): Promise<Row | undefined> {
    return this.connection.query
      .selectFrom(AUTO_REPEAT_COLLECTION)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Row>();
  }

  private async scheduleOf(repeat: Row): Promise<RepeatSchedule> {
    const days = await this.connection.query
      .selectFrom('autoRepeatDays')
      .select(['day'])
      .where('documentId', '=', String(repeat.id))
      .execute<Row>();
    return {
      frequency: String(repeat.frequency) as RepeatSchedule['frequency'],
      startDate: dateText(repeat.startDate) ?? '',
      endDate: dateText(repeat.endDate),
      repeatOnDay:
        repeat.repeatOnDay === null || repeat.repeatOnDay === undefined
          ? null
          : Number(repeat.repeatOnDay),
      repeatOnLastDay: flag(repeat.repeatOnLastDay),
      repeatOnDays: days.map((row) => String(row.day)),
    };
  }

  private async setNext(id: string, date: string): Promise<void> {
    await this.connection.query
      .updateTable(AUTO_REPEAT_COLLECTION)
      .set({ nextScheduleDate: date, updatedAt: this.now() })
      .where('id', '=', id)
      .execute();
  }

  private now(): Date {
    return (this.deps.now ?? (() => new Date()))();
  }

  /** `Completed` once the end date has passed; the source document is let go (`unlink_if_applicable`). */
  private async complete(id: string, today: string): Promise<void> {
    const repeat = await this.read(id);
    if (!repeat || !isCompleted(dateText(repeat.endDate), today)) return;
    await this.connection.query
      .updateTable(AUTO_REPEAT_COLLECTION)
      .set({ repeatStatus: 'completed', updatedAt: this.now() })
      .where('id', '=', id)
      .where('repeatStatus', '!=', 'completed')
      .execute();
    await this.unlink(repeat);
  }

  private async unlink(repeat: Row): Promise<void> {
    const type = this.deps.registry.get(String(repeat.referenceDoctype));
    if (!type) return;
    await this.connection.query
      .updateTable(type.collection)
      .set({ autoRepeat: null })
      .where('id', '=', String(repeat.referenceDocument))
      .where('autoRepeat', '=', String(repeat.id))
      .execute();
  }

  /**
   * Takes the date for this process: `claimed` for a fresh claim, `done` when the date was already made (or skipped), `busy` when
   * another process holds a live claim. A stale claim is taken over by an atomic update on its `claimedAt`.
   */
  private async claim(
    id: string,
    date: string,
  ): Promise<'busy' | 'done' | { adopt: string[]; runId: string }> {
    const runs = this.connection.query;
    const runId = randomUUID();
    const at = this.now();
    // The claim time is written and compared through knex only: knex and the query builder write a Date in different time zones.
    const knex = await this.connection.client<Knex>();
    try {
      await knex('auto_repeat_runs').insert({
        id: runId,
        auto_repeat: id,
        schedule_date: date,
        run_status: 'claimed',
        claimed_at: at,
        created_at: at,
      });
      return { adopt: [], runId };
    } catch {
      // The unique key (autoRepeat, scheduleDate): somebody has it.
    }
    const existing = await runs
      .selectFrom('autoRepeatRuns')
      .selectAll()
      .where('autoRepeat', '=', id)
      .where('scheduleDate', '=', date)
      .executeTakeFirst<Row>();
    if (!existing) return 'busy';
    if (existing.runStatus !== 'claimed') return 'done';
    // A stale claim (older than the lease): the process that took it died. Take it over, once, by an update the database counts.
    const stale = new Date(at.getTime() - CLAIM_LEASE_MS);
    const changed = await knex('auto_repeat_runs')
      .where({ id: String(existing.id), run_status: 'claimed' })
      .where('claimed_at', '<', stale)
      .update({ claimed_at: at });
    if (changed !== 1) return 'busy';
    const repeat = await this.read(id);
    const type = repeat
      ? this.deps.registry.get(String(repeat.referenceDoctype))
      : undefined;
    // The dead process may have made documents before it died: they carry the auto repeat and the date (one for each assignee when
    // the record makes a separate document for each).
    const made = type
      ? await runs
          .selectFrom(type.collection)
          .select(['id'])
          .where('autoRepeat', '=', id)
          .where('postingDate', '=', date)
          .orderBy('createdAt')
          .execute<Row>()
      : [];
    return { adopt: made.map((row) => String(row.id)), runId: String(existing.id) };
  }

  /** `make_new_document` and `send_notification`; the failure path is `create_documents`' `except`. */
  private async make(
    repeat: Row,
    schedule: RepeatSchedule,
    date: string,
    today: string,
    claim: { adopt: string[]; runId: string },
  ): Promise<{ kind: 'made' | 'failed' | 'skipped' }> {
    const id = String(repeat.id);
    const typeKey = String(repeat.referenceDoctype);
    const type = this.deps.registry.get(typeKey);
    const owner = text(repeat.ownerId);
    const caller = owner ? this.deps.callerFor(owner) : undefined;
    const finish = (
      runStatus: 'created' | 'failed',
      documentId: string | null,
      error: string | null,
    ) =>
      this.connection.query
        .updateTable('autoRepeatRuns')
        .set({ runStatus, documentId, error })
        .where('id', '=', claim.runId)
        .execute();
    // The owner may no longer read the source: "Auto repeat skipped" (a log, the repeat goes on to its next date).
    try {
      if (!type || !caller) throw new Error('no owner');
      await this.deps.documents().get(caller, typeKey, String(repeat.referenceDocument));
    } catch {
      const message =
        'Auto repeat skipped. The owner cannot access the reference document.';
      await finish('failed', null, message);
      await this.log(id, message);
      return { kind: 'skipped' };
    }
    const made: string[] = [];
    try {
      const source = claim.adopt.length
        ? undefined
        : await this.load(type, String(repeat.referenceDocument));
      // `create_documents`: with `generate_separate_documents_for_each_assignee` one document for each person of `assignee`, else
      // one for all of them (`make_new_document([assignee.user …])`).
      const people = await this.assigneesOf(id);
      const groups: (string[] | undefined)[] =
        flag(repeat.generateSeparateDocumentsForEachAssignee) && people.length
          ? people.map((person) => [person])
          : [people.length ? people : undefined];
      const spare = [...claim.adopt];
      for (const group of groups) {
        // A document a dead process made for this person already (it holds their open ToDo), else one it made and did not assign.
        let documentId = group
          ? await this.adopted(spare, typeKey, group)
          : (spare.shift() ?? null);
        if (!documentId) {
          const copy = copyOf(type, source ?? (await this.load(type, String(repeat.referenceDocument))), id, date, today);
          const record = await this.deps.documents().create(caller, typeKey, {
            values: copy.values,
            lines: copy.lines,
          });
          documentId = String(record.id);
        }
        if (group && this.deps.todos)
          await this.deps.todos().assignInternal({
            type: typeKey,
            recordId: documentId,
            assignTo: group,
            description: await this.titleOf(type.collection, documentId),
            assignedBy: owner ?? group[0] ?? '',
          });
        made.push(documentId);
      }
      await finish('created', made[0] ?? null, null);
      for (const documentId of made) {
        if (flag(repeat.submitOnCreation))
          await this.deps.documents().transition(caller, typeKey, documentId, 'submit');
        await this.link(type.collection, String(repeat.referenceDocument), id);
        await this.notify(repeat, typeKey, documentId, type.collection, date);
      }
      return { kind: 'made' };
    } catch (error) {
      const message = (error as Error).message || String(error);
      await finish('failed', made[0] ?? null, message);
      await this.fail(repeat, schedule, date, message);
      return { kind: 'failed' };
    }
  }

  /** The people of `assignee`, in the order of the record. */
  private async assigneesOf(id: string): Promise<string[]> {
    const rows = await this.connection.query
      .selectFrom('autoRepeatAssignees')
      .select(['user'])
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
    return [...new Set(rows.map((row) => String(row.user)))];
  }

  /** The adopted document that already holds an open ToDo of this person, taken out of `spare`; otherwise one with no ToDo at all. */
  private async adopted(
    spare: string[],
    typeKey: string,
    group: readonly string[],
  ): Promise<string | null> {
    for (const [at, documentId] of spare.entries()) {
      const todo = await this.connection.query
        .selectFrom('todos')
        .select(['allocatedTo'])
        .where('referenceType', '=', typeKey)
        .where('referenceName', '=', documentId)
        .where('status', '=', 'open')
        .execute<Row>();
      const holds = todo.some((row) => group.includes(String(row.allocatedTo)));
      if (holds || !todo.length) {
        spare.splice(at, 1);
        return documentId;
      }
    }
    return null;
  }

  /** `new_doc.get_title()`: the number of the document. */
  private async titleOf(collection: string, id: string): Promise<string> {
    const row = await this.connection.query
      .selectFrom(collection)
      .select(['number'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    return text(row?.number) ?? id;
  }

  /** The source's header typed and its lines in order. */
  private async load(
    type: NonNullable<ReturnType<DocumentRegistry['get']>>,
    id: string,
  ): Promise<{ values: Row; lines: Record<string, Row[]> }> {
    const header = await this.connection.query
      .selectFrom(type.collection)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirstOrThrow<Row>();
    const lines: Record<string, Row[]> = {};
    for (const line of type.lines) {
      const rows = await this.connection.query
        .selectFrom(line.collection)
        .selectAll()
        .where('documentId', '=', id)
        .orderBy('sort')
        .execute<Row>();
      lines[line.key] = rows.map((row) => typedValues(line.fields, row));
    }
    return { values: { ...typedValues(type.fields, header), number: header.number }, lines };
  }

  /** `update_auto_repeat_id`, the part the save rule cannot do on a new record: the source names its auto repeat. */
  private async link(collection: string, source: string, id: string): Promise<void> {
    await this.connection.query
      .updateTable(collection)
      .set({ autoRepeat: id })
      .where('id', '=', source)
      .where('autoRepeat', 'is', null)
      .execute();
  }

  private async log(id: string, message: string): Promise<void> {
    await this.connection.query
      .updateTable(AUTO_REPEAT_COLLECTION)
      .set({ lastError: message, updatedAt: this.now() })
      .where('id', '=', id)
      .execute();
  }

  /**
   * The `except` of `create_documents`: the error is logged, the repeat is DISABLED (`disable_auto_repeat`) and the owner is told
   * (`notify_error_to_user`; erp2 has no "system managers" list, so the owner only).
   */
  private async fail(
    repeat: Row,
    _schedule: RepeatSchedule,
    date: string,
    message: string,
  ): Promise<void> {
    const id = String(repeat.id);
    await this.connection.query
      .updateTable(AUTO_REPEAT_COLLECTION)
      .set({
        disabled: true,
        repeatStatus: 'disabled',
        nextScheduleDate: null,
        lastError: `Auto repeat failed. Please enable auto repeat after fixing the issues. ${message}`,
        updatedAt: this.now(),
      })
      .where('id', '=', id)
      .execute();
    await this.unlink(repeat);
    const owner = text(repeat.ownerId);
    if (!owner) return;
    const user = await this.connection.query
      .selectFrom('user')
      .select(['email'])
      .where('id', '=', owner)
      .executeTakeFirst<Row>();
    const typeKey = String(repeat.referenceDoctype);
    const source = await this.connection.query
      .selectFrom(this.deps.registry.get(typeKey)?.collection ?? 'journalEntries')
      .select(['number'])
      .where('id', '=', String(repeat.referenceDocument))
      .executeTakeFirst<Row>();
    await this.deps.mailer().toPerson('autoRepeatFailed', {
      key: `${id}:${date}`,
      referenceId: id,
      userId: owner,
      address: text(user?.email),
      values: {
        doctype: LABELS[typeKey] ?? typeKey,
        reference: text(source?.number) ?? String(repeat.referenceDocument),
        autoRepeat: text(repeat.code) ?? id,
        error: message,
      },
      path: `/accounting/auto-repeats/${id}`,
    });
  }

  /** `send_notification`: the recipients are mailed that the document was made. A mail that cannot leave never fails the run. */
  private async notify(
    repeat: Row,
    typeKey: string,
    documentId: string,
    collection: string,
    date: string,
  ): Promise<void> {
    if (!flag(repeat.notifyByEmail)) return;
    const to = addressesOf(text(repeat.recipients));
    if (!to.length) return;
    const doc = await this.connection.query
      .selectFrom(collection)
      .selectAll()
      .where('id', '=', documentId)
      .executeTakeFirst<Row>();
    const record = { ...(doc ?? {}), doctype: LABELS[typeKey] ?? typeKey, name: text(doc?.number) ?? documentId };
    const subject = text(repeat.subject)
      ? renderDocText(String(repeat.subject), record)
      : undefined;
    // A message the person wrote is rendered; the stock one is not sent, the notice says what was made.
    const saved = text(repeat.message);
    const message =
      saved && saved !== DEFAULT_MESSAGE ? renderDocText(saved, record) : '';
    const code = text(repeat.code) ?? String(repeat.id);
    try {
      await this.deps.mailer().email('autoRepeatCreated', {
        key: `${String(repeat.id)}:${date}`,
        referenceId: documentId,
        to,
        values: {
          doctype: record.doctype,
          number: record.name,
          autoRepeat: code,
          message,
        },
        ...(subject ? { subject } : {}),
      });
    } catch (error) {
      this.deps.logger?.warn(
        { autoRepeat: repeat.id, error: (error as Error).message },
        'auto repeat notice not queued',
      );
    }
  }
}
