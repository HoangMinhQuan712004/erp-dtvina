import { randomUUID } from 'node:crypto';

import { ApiError } from '@nocobase/app-server/router';
import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../../../accounting/company-today.js';
import { asString, dateText, flag, text } from '../../../accounting/records.js';
import {
  MAX_IN_VALUES,
  type DocumentCaller,
  type DocumentService,
} from '../../../documents/service.js';
import {
  assertCustomerSeen,
  CUSTOMER,
  mayChangeCustomer,
  shortNamesOf,
} from '../customer/profile.js';
import {
  ACTIVITY_KINDS,
  ACTIVITY_STATUSES,
  type Activity,
  type ActivityKind,
} from './kinds.js';

type Row = Record<string, unknown>;

const TABLE = 'dtvActivities';
/** A month of the whole company is far below it. */
const MOST = 1000;

export interface ActivityInput {
  readonly customerId: string;
  /** The caller when left out. */
  readonly salesUserId?: string | null;
  readonly kind: ActivityKind;
  readonly day: string;
  readonly time: string;
  readonly place?: string | null;
  readonly content: string;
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
    const now = new Date();
    const id = randomUUID();
    await this.connection.query
      .insertInto(TABLE)
      .values({
        id,
        ...values,
        status: 'planned',
        createdById: caller.userId,
        updatedById: caller.userId,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
    return this.one(caller, id);
  }

  async update(
    caller: DocumentCaller,
    id: string,
    input: ActivityInput,
  ): Promise<Activity> {
    const held = await this.planned(caller, id);
    const values = await this.values(caller, input);
    if (
      input.customerId !== held.customerId &&
      !(await mayChangeCustomer(this.documents, caller, input.customerId))
    )
      throw denied('You may not plan work with this customer.');
    return this.write(caller, id, values);
  }

  /** What was planned took place: the result is not optional, and nothing is done on a day still to come. */
  async finish(
    caller: DocumentCaller,
    id: string,
    input: {
      readonly result: string;
      readonly day: string;
      readonly time: string;
    },
  ): Promise<Activity> {
    await this.planned(caller, id);
    if (input.day > companyToday())
      throw invalid('day', 'Work cannot be done on a day still to come.');
    return this.write(caller, id, { ...input, status: 'done' });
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

  private async write(
    caller: DocumentCaller,
    id: string,
    values: Row,
  ): Promise<Activity> {
    await this.connection.query
      .updateTable(TABLE)
      .set({ ...values, updatedById: caller.userId, updatedAt: new Date() })
      .where('id', '=', id)
      // Of two people at once the first is kept.
      .where('status', '=', 'planned')
      .execute();
    return this.one(caller, id);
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
  ): Promise<Row> {
    await assertCustomerSeen(this.documents, caller, input.customerId);
    const salesUserId = input.salesUserId || caller.userId;
    if (!(await this.people(caller, [salesUserId])).has(salesUserId))
      throw invalid('salesUserId', 'There is no such person.');
    return {
      customerId: input.customerId,
      salesUserId,
      kind: input.kind,
      day: input.day,
      time: input.time,
      place: input.place || null,
      content: input.content,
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
    return kept.map((row): Activity => {
      const customerId = asString(row.customerId);
      const salesUserId = asString(row.salesUserId);
      return {
        id: asString(row.id),
        customerId,
        customerName: short.get(customerId) ?? names.get(customerId) ?? '',
        salesUserId,
        salesUserName: people.get(salesUserId) ?? '',
        kind: ACTIVITY_KINDS.find((one) => one === row.kind) ?? 'other',
        day: dateText(row.day) ?? '',
        time: asString(row.time),
        place: text(row.place),
        content: asString(row.content),
        status:
          ACTIVITY_STATUSES.find((one) => one === row.status) ?? 'planned',
        result: text(row.result),
        canEdit: writable.has(customerId) || salesUserId === caller.userId,
      };
    });
  }
}
