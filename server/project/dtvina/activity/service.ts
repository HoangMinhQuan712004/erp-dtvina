import { randomUUID } from 'node:crypto';

import { ApiError } from '@nocobase/app-server/router';
import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../../../accounting/company-today.js';
import { asString, dateText, flag, text } from '../../../accounting/records.js';
import { ATTACHMENTS_COLLECTION } from '../../../documents/attachments.js';
import {
  MAX_IN_VALUES,
  type DocumentCaller,
  type DocumentService,
} from '../../../documents/service.js';
import { CONTRACTS, DTV_CONTRACT } from '../contract/types.js';
import {
  assertCustomerSeen,
  CUSTOMER,
  mayChangeCustomer,
  shortNamesOf,
} from '../customer/profile.js';
import {
  ACTIVITY_KINDS,
  ACTIVITY_PAPERS,
  ACTIVITY_STATUSES,
  type Activity,
  type ActivityFile,
  type ActivityKind,
  type ActivityPaper,
  type PaperRef,
} from './kinds.js';

type Row = Record<string, unknown>;

const TABLE = 'dtvActivities';
const FILES = 'dtvActivityFiles';
/** A month of the whole company is far below it. */
const MOST = 1000;

/** Where each paper is kept: its column here, its type and table, who it is for, its day and the words beside its number. */
const PAPERS = {
  quotation: {
    column: 'quotationId',
    type: 'quotation',
    table: 'quotations',
    party: 'customer',
    day: 'transactionDate',
  },
  salesOrder: {
    column: 'salesOrderId',
    type: 'salesOrder',
    table: 'salesOrders',
    party: 'customer',
    day: 'transactionDate',
  },
  contract: {
    column: 'contractId',
    type: DTV_CONTRACT,
    table: CONTRACTS,
    party: 'customerId',
    day: 'signDate',
  },
} as const satisfies Record<ActivityPaper, unknown>;

export interface NextInput {
  readonly kind: ActivityKind;
  readonly day: string;
  readonly time: string;
}

/** What came of the work, and what is next. */
interface Outcome {
  readonly minutes?: number | null;
  readonly nextStep?: string | null;
  readonly nextDay?: string | null;
  /** Makes the next appointment at once: the same customer and person, about the next step. */
  readonly next?: NextInput | null;
}

export interface ActivityInput extends Outcome {
  readonly customerId: string;
  /** The caller when left out. */
  readonly salesUserId?: string | null;
  readonly kind: ActivityKind;
  readonly day: string;
  readonly time: string;
  readonly place?: string | null;
  readonly content: string;
  /** Planned when left out. */
  readonly status?: 'planned' | 'done';
  readonly result?: string | null;
  readonly quotationId?: string | null;
  readonly salesOrderId?: string | null;
  readonly contractId?: string | null;
}

export interface CustomerOption {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly active: boolean;
}

const option = (row: Row): CustomerOption => ({
  id: asString(row.id),
  name: asString(row.name),
  code: asString(row.code),
  active: flag(row.active),
});

const denied = (message: string): ApiError =>
  new ApiError({
    status: 'PERMISSION_DENIED',
    reason: 'ACTION_DENIED',
    domain: 'documents',
    message,
  });
const invalid = (field: string, message: string): ApiError =>
  new ApiError({
    status: 'INVALID_ARGUMENT',
    reason: 'INVALID_VALUE',
    domain: 'documents',
    message,
    fieldViolations: [{ field, description: message }],
  });

const notAhead = (day: string): void => {
  if (day > companyToday())
    throw invalid('day', 'Work cannot be done on a day still to come.');
};

const chunks = <T>(values: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(values.length / size) }, (_, at) =>
    values.slice(at * size, (at + 1) * size),
  );

/**
 * Lịch làm việc. It is no document type: the core refuses to cancel a draft, and a plan is cancelled every day. The rights are
 * those of the customer: who may open the customer sees the work with it; who may change the customer, or is the person in
 * charge of the work, writes it. No money is kept here.
 */
export class ActivityService {
  constructor(
    private readonly connection: DatabaseConnection,
    private readonly documents: DocumentService,
  ) {}

  async list(
    caller: DocumentCaller,
    query: {
      readonly from?: string;
      readonly to?: string;
      readonly customerId?: string;
    },
  ): Promise<Activity[]> {
    if (query.customerId)
      await assertCustomerSeen(this.documents, caller, query.customerId);
    else if (
      (await this.documents.roleScope(
        caller,
        this.documents.type(CUSTOMER),
        'view',
      )) === false
    )
      throw denied('You may not view customers.');
    let select = this.connection.query
      .selectFrom(TABLE)
      .selectAll()
      .orderBy('day', 'desc')
      .orderBy('time', 'desc')
      .orderBy('id')
      .limit(MOST);
    if (query.from) select = select.where('day', '>=', query.from);
    if (query.to) select = select.where('day', '<=', query.to);
    if (query.customerId)
      select = select.where('customerId', '=', query.customerId);
    return this.shown(caller, await select.execute<Row>());
  }

  async create(
    caller: DocumentCaller,
    input: ActivityInput,
  ): Promise<Activity> {
    const values = await this.values(caller, input);
    if (!(await mayChangeCustomer(this.documents, caller, input.customerId)))
      throw denied('You may not plan work with this customer.');
    const id = randomUUID();
    const after = this.following(values, input.next);
    await this.numbered(async (tx, runNo) => {
      await this.insert(tx, caller, { ...values, id, runNo });
      if (after)
        await this.insert(tx, caller, {
          ...after,
          id: randomUUID(),
          runNo: runNo + 1,
        });
    });
    return this.one(caller, id);
  }

  async update(
    caller: DocumentCaller,
    id: string,
    input: ActivityInput,
  ): Promise<Activity> {
    const held = await this.planned(caller, id);
    const values = await this.values(caller, input, held);
    if (
      input.customerId !== held.customerId &&
      !(await mayChangeCustomer(this.documents, caller, input.customerId))
    )
      throw denied('You may not plan work with this customer.');
    return this.write(caller, id, values, this.following(values, input.next));
  }

  /** What was planned took place: the result is not optional, and nothing is done on a day still to come. */
  async finish(
    caller: DocumentCaller,
    id: string,
    input: Outcome & {
      readonly result: string;
      readonly day: string;
      readonly time: string;
    },
  ): Promise<Activity> {
    const held = await this.planned(caller, id);
    notAhead(input.day);
    const { next, ...said } = input;
    const values = {
      ...said,
      minutes: input.minutes ?? held.minutes,
      nextStep: input.nextStep || null,
      nextDay: input.nextDay || null,
      status: 'done',
    };
    return this.write(
      caller,
      id,
      values,
      this.following(
        {
          ...values,
          customerId: held.customerId,
          salesUserId: held.salesUserId,
          kind: held.kind,
          place: held.place,
          quotationId: held.papers.quotation?.id,
          salesOrderId: held.papers.salesOrder?.id,
          contractId: held.papers.contract?.id,
        },
        next,
      ),
    );
  }

  /** Files sent to the customer first, now kept with this work too; one of another customer is refused. */
  async addFiles(
    caller: DocumentCaller,
    id: string,
    fileIds: readonly string[],
  ): Promise<Activity> {
    const held = await this.one(caller, id);
    if (!held.canEdit) throw denied('You may not change this activity.');
    const asked = [...new Set(fileIds)];
    const { query } = this.connection;
    const found = await query
      .selectFrom(ATTACHMENTS_COLLECTION)
      .select(['id'])
      .where('type', '=', CUSTOMER)
      .where('recordId', '=', held.customerId)
      // One without a comment waits to be sent and is thrown away after a day.
      .where('commentId', 'is not', null)
      .where('id', 'in', asked)
      .execute<Row>();
    if (found.length !== asked.length)
      throw invalid('fileIds', 'There is no such file with this customer.');
    const kept = await query
      .selectFrom(FILES)
      .select(['id'])
      .where('id', 'in', asked)
      .execute<Row>();
    const fresh = asked.filter(
      (file) => !kept.some((row) => asString(row.id) === file),
    );
    if (fresh.length)
      await query
        .insertInto(FILES)
        .values(fresh.map((file) => ({ id: file, activityId: id })))
        .execute();
    return this.one(caller, id);
  }

  async cancel(caller: DocumentCaller, id: string): Promise<Activity> {
    await this.planned(caller, id);
    return this.write(caller, id, { status: 'cancelled' });
  }

  /** Customers to plan work with: active ones the caller may open, or the chosen `ids` of them. */
  async customers(
    caller: DocumentCaller,
    query: { readonly search: string; readonly ids?: readonly string[] },
  ): Promise<CustomerOption[]> {
    if (query.ids) {
      const seen = [
        ...(await this.documents.viewable(
          caller,
          CUSTOMER,
          query.ids.slice(0, MAX_IN_VALUES),
        )),
      ];
      if (!seen.length) return [];
      const rows = await this.connection.query
        .selectFrom('customers')
        .select(['id', 'name', 'code', 'active'])
        .where('id', 'in', seen)
        .execute<Row>();
      return rows.map(option);
    }
    const { items } = await this.documents.list(caller, CUSTOMER, {
      filter: [{ field: 'active', op: 'eq', value: true }],
      ...(query.search ? { q: query.search } : { sort: ['name'] }),
      limit: 20,
    });
    return items.map(option);
  }

  /** The papers of one customer the caller may open, latest first, or the chosen `ids` of them. */
  async papers(
    caller: DocumentCaller,
    paper: ActivityPaper,
    query: {
      readonly customerId: string;
      readonly search: string;
      readonly ids?: readonly string[];
    },
  ): Promise<CustomerOption[]> {
    await assertCustomerSeen(this.documents, caller, query.customerId);
    const of = PAPERS[paper];
    const type = this.documents.type(of.type);
    if ((await this.documents.roleScope(caller, type, 'view')) === false)
      return [];
    const { items } = await this.documents.list(caller, of.type, {
      filter: [{ field: of.party, op: 'eq', value: query.customerId }],
      // A chosen one keeps its name also once cancelled.
      ...(query.ids
        ? { ids: query.ids.slice(0, MAX_IN_VALUES) }
        : { includeCancelled: false }),
      ...(query.search ? { q: query.search } : {}),
      sort: [`-${of.day}`],
      limit: 20,
    });
    return items.map((row: Row) => {
      const day = dateText(row[of.day]);
      return {
        id: asString(row.id),
        name: [
          text(row.number),
          text(row.title),
          day?.split('-').reverse().join('/'),
        ]
          .filter(Boolean)
          .join(', '),
        code: '',
        active: row.status !== 'cancelled',
      };
    });
  }

  private async write(
    caller: DocumentCaller,
    id: string,
    values: Row,
    after?: Row,
  ): Promise<Activity> {
    if (
      after &&
      !(await mayChangeCustomer(
        this.documents,
        caller,
        asString(after.customerId),
      ))
    )
      throw denied('You may not plan work with this customer.');
    const set = async (tx: DatabaseConnection): Promise<boolean> => {
      const { updatedCount } = await tx.query
        .updateTable(TABLE)
        .set({ ...values, updatedById: caller.userId, updatedAt: new Date() })
        .where('id', '=', id)
        // Of two people at once the first is kept.
        .where('status', '=', 'planned')
        .execute();
      return Boolean(updatedCount);
    };
    if (after)
      await this.numbered(async (tx, runNo) => {
        if (await set(tx))
          await this.insert(tx, caller, { ...after, id: randomUUID(), runNo });
      });
    else await set(this.connection);
    return this.one(caller, id);
  }

  /** The appointment that follows work done, from what was said of the next step; nothing when none is asked for. */
  private following(
    done: Row,
    next: NextInput | null | undefined,
  ): Row | undefined {
    if (!next) return undefined;
    if (done.status !== 'done')
      throw invalid('next', 'Only work done leads to the next appointment.');
    if (!done.nextStep)
      throw invalid('nextStep', 'Say what the next appointment is about.');
    if (next.day < companyToday())
      throw invalid('next', 'The next appointment cannot be in the past.');
    return {
      customerId: done.customerId,
      salesUserId: done.salesUserId,
      kind: next.kind,
      day: next.day,
      time: next.time,
      // At the same place only for the same kind of work.
      place: next.kind === done.kind ? done.place : null,
      content: done.nextStep,
      minutes: next.kind === done.kind ? done.minutes : null,
      status: 'planned',
      quotationId: done.quotationId ?? null,
      salesOrderId: done.salesOrderId ?? null,
      contractId: done.contractId ?? null,
    };
  }

  /** `work` with the next free number, tried again when somebody took it in the same moment. */
  private async numbered(
    work: (tx: DatabaseConnection, runNo: number) => Promise<void>,
  ): Promise<void> {
    const last = async (): Promise<number> => {
      const [row] = await this.connection.query
        .selectFrom(TABLE)
        .select((eb) => [eb.fn.max('runNo').as('top')])
        .execute<Row>();
      return Number(row?.top ?? 0);
    };
    for (let tried = 1; ; tried += 1) {
      const top = await last();
      try {
        await this.connection.transaction((tx) => work(tx, top + 1));
        return;
      } catch (error) {
        if (tried === 5 || (await last()) === top) throw error;
      }
    }
  }

  private async insert(
    tx: DatabaseConnection,
    caller: DocumentCaller,
    values: Row,
  ): Promise<void> {
    const now = new Date();
    await tx.query
      .insertInto(TABLE)
      .values({
        ...values,
        createdById: caller.userId,
        updatedById: caller.userId,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
  }

  private async one(caller: DocumentCaller, id: string): Promise<Activity> {
    const rows = await this.connection.query
      .selectFrom(TABLE)
      .selectAll()
      .where('id', '=', id)
      .execute<Row>();
    const [found] = await this.shown(caller, rows);
    if (!found)
      throw new ApiError({
        status: 'NOT_FOUND',
        reason: 'DOC_NOT_FOUND',
        domain: 'documents',
        message: 'There is no such activity.',
      });
    return found;
  }

  /** The activity, when it is still a plan and the caller may write it. */
  private async planned(caller: DocumentCaller, id: string): Promise<Activity> {
    const found = await this.one(caller, id);
    if (!found.canEdit) throw denied('You may not change this activity.');
    if (found.status !== 'planned')
      throw new ApiError({
        status: 'FAILED_PRECONDITION',
        reason: 'NOT_EDITABLE',
        domain: 'documents',
        message: 'It is done or cancelled already.',
      });
    return found;
  }

  private async values(
    caller: DocumentCaller,
    input: ActivityInput,
    held?: Activity,
  ): Promise<Row> {
    await assertCustomerSeen(this.documents, caller, input.customerId);
    const salesUserId = input.salesUserId || caller.userId;
    if (!(await this.people(caller, [salesUserId])).has(salesUserId))
      throw invalid('salesUserId', 'There is no such person.');
    const done = input.status === 'done';
    if (done) {
      if (!input.result) throw invalid('result', 'Say what came of it.');
      notAhead(input.day);
    }
    const papers: Row = {};
    for (const paper of ACTIVITY_PAPERS) {
      const { column, type, table, party } = PAPERS[paper];
      const id = input[column] || null;
      papers[column] = id;
      // One held already stays, also for who may not open it.
      if (
        !id ||
        (held?.papers[paper]?.id === id && held.customerId === input.customerId)
      )
        continue;
      const [row] = await this.connection.query
        .selectFrom(table)
        .select(['id'])
        .where('id', '=', id)
        .where(party, '=', input.customerId)
        .execute<Row>();
      if (!row || !(await this.documents.canView(caller, type, id)))
        throw invalid(column, 'The paper is not one of this customer.');
    }
    return {
      customerId: input.customerId,
      salesUserId,
      kind: input.kind,
      day: input.day,
      time: input.time,
      place: input.place || null,
      content: input.content,
      minutes: input.minutes ?? null,
      status: done ? 'done' : 'planned',
      result: done ? input.result : null,
      nextStep: input.nextStep || null,
      nextDay: input.nextDay || null,
      ...papers,
    };
  }

  private async people(
    caller: DocumentCaller,
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    for (const some of chunks([...new Set(ids)], MAX_IN_VALUES))
      for (const person of await this.documents.refOptions(
        caller,
        CUSTOMER,
        'ownerId',
        { ids: some },
      ))
        names.set(person.id, person.name);
    return names;
  }

  /** The files of these pieces of work, by work; one thrown away with its comment is left out. */
  private async filesOf(
    ids: readonly string[],
  ): Promise<Map<string, ActivityFile[]>> {
    const { query } = this.connection;
    const workOf = new Map<string, string>();
    for (const some of chunks(ids, MAX_IN_VALUES))
      for (const row of await query
        .selectFrom(FILES)
        .select(['id', 'activityId'])
        .where('activityId', 'in', some)
        .execute<Row>())
        workOf.set(asString(row.id), asString(row.activityId));
    const found = new Map<string, ActivityFile[]>();
    // Two reads and no join: the core keeps the id of a file as a uuid, which PostgreSQL never compares with our text.
    for (const some of chunks([...workOf.keys()], MAX_IN_VALUES))
      for (const row of await query
        .selectFrom(ATTACHMENTS_COLLECTION)
        .select(['id', 'filename', 'size'])
        .where('id', 'in', some)
        .orderBy('createdAt')
        .orderBy('id')
        .execute<Row>()) {
        const id = workOf.get(asString(row.id)) ?? '';
        const files = found.get(id) ?? [];
        files.push({
          id: asString(row.id),
          name: asString(row.filename),
          size: Number(row.size),
        });
        found.set(id, files);
      }
    return found;
  }

  /** Of these rows, those whose customer the caller may open, with the names a person reads. */
  private async shown(
    caller: DocumentCaller,
    rows: readonly Row[],
  ): Promise<Activity[]> {
    const seen = await this.documents.viewable(caller, CUSTOMER, [
      ...new Set(rows.map((row) => asString(row.customerId))),
    ]);
    const kept = rows.filter((row) => seen.has(asString(row.customerId)));
    if (!kept.length) return [];
    const ids = [...seen];
    const names = new Map<string, string>();
    const writable = new Set<string>();
    for (const some of chunks(ids, MAX_IN_VALUES))
      for (const row of await this.connection.query
        .selectFrom('customers')
        .select(['id', 'name'])
        .where('id', 'in', some)
        .execute<Row>())
        names.set(asString(row.id), asString(row.name));
    for (const id of ids)
      if (await mayChangeCustomer(this.documents, caller, id)) writable.add(id);
    const short = await shortNamesOf(this.connection, ids);
    const people = await this.people(
      caller,
      kept.map((row) => asString(row.salesUserId)),
    );
    const files = await this.filesOf(kept.map((row) => asString(row.id)));
    const numbers = new Map<string, string | null>();
    for (const paper of ACTIVITY_PAPERS) {
      const { column, type } = PAPERS[paper];
      const asked = [
        ...new Set(kept.flatMap((row) => text(row[column]) ?? [])),
      ];
      if (!asked.length) continue;
      for (const [id, number] of await this.documents.viewableNumbers(
        caller,
        this.documents.type(type),
        asked,
      ))
        numbers.set(id, number);
    }
    const paperOf = (row: Row, paper: ActivityPaper): PaperRef | null => {
      const id = text(row[PAPERS[paper].column]);
      return id ? { id, number: numbers.get(id) ?? null } : null;
    };
    return kept.map((row): Activity => {
      const customerId = asString(row.customerId);
      const salesUserId = asString(row.salesUserId);
      return {
        id: asString(row.id),
        code: `LH-${String(Number(row.runNo ?? 0)).padStart(4, '0')}`,
        customerId,
        customerName: short.get(customerId) ?? names.get(customerId) ?? '',
        salesUserId,
        salesUserName: people.get(salesUserId) ?? '',
        kind: ACTIVITY_KINDS.find((one) => one === row.kind) ?? 'other',
        day: dateText(row.day) ?? '',
        time: asString(row.time),
        minutes: row.minutes ? Number(row.minutes) : null,
        place: text(row.place),
        content: asString(row.content),
        status:
          ACTIVITY_STATUSES.find((one) => one === row.status) ?? 'planned',
        result: text(row.result),
        nextStep: text(row.nextStep),
        nextDay: dateText(row.nextDay) ?? null,
        papers: {
          quotation: paperOf(row, 'quotation'),
          salesOrder: paperOf(row, 'salesOrder'),
          contract: paperOf(row, 'contract'),
        },
        files: files.get(asString(row.id)) ?? [],
        canEdit: writable.has(customerId) || salesUserId === caller.userId,
        canPlan: writable.has(customerId),
      };
    });
  }
}
