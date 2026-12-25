import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import {
  ASSET_COLLECTION,
  ASSET_MOVEMENT_COLLECTION,
  ASSET_MOVEMENT_ITEMS,
  ASSET_MOVEMENT_ITEMS_COLLECTION,
  DISPOSED_ASSET_STATUSES,
} from './asset-types.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import { AccountingError } from './errors.js';
import { text } from './records.js';

type Row = Record<string, unknown>;

/** asset_movement.py:15-16. */
const LOCATION_PURPOSES = ['receipt', 'transfer', 'transferAndIssue'];
const CUSTODIAN_PURPOSES = ['issue', 'receipt', 'transferAndIssue'];

/** The statuses of a card that cannot be moved (`validate_asset`: Scrapped, Sold, Capitalized). */
const UNMOVABLE = [...DISPOSED_ASSET_STATUSES];

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

const time = (value: unknown): number =>
  value instanceof Date ? value.getTime() : new Date(String(value)).getTime();

/** The minute of a moment: the form's boxes hold no seconds, a movement written by the system does. */
const minute = (at: number): number => Math.floor(at / 60_000);

/** A moment as a person of the company reads it: "25/12/2026 03:35". */
const momentWords = (at: number): string =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: NUMBERING_TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(at);

/**
 * asset_movement.py `validate` (:50): no card twice, each card approved and not disposed of, the purpose's location and custodian
 * rules, and a date not before the latest approved movement of the card. Returns the rows the write keeps: a transfer with no source
 * location takes the card's current one (`validate_location`, :112). One company, so "does not belong to the company" is not a rule;
 * the custodian is a user, who belongs to the app.
 */
export async function validateMovement(
  tx: DatabaseConnection,
  header: Row,
  items: readonly Row[],
  selfId?: string,
  /** Told the moment of the latest approved movement of each card. */
  onPrevious?: (at: number) => void,
): Promise<Row[]> {
  const purpose = text(header.purpose);
  if (items.length === 0)
    refuse(
      'ACCOUNTING_ASSET_MOVEMENT_LINES_REQUIRED',
      'Add the assets to move.',
      `lines.${ASSET_MOVEMENT_ITEMS}`,
    );
  const seen = new Set<string>();
  const result: Row[] = [];
  for (const [index, item] of items.entries()) {
    const line = `lines.${ASSET_MOVEMENT_ITEMS}.${index}`;
    const number = index + 1;
    const assetId = text(item.asset) ?? '';
    // validate_duplicate_assets (:51)
    if (seen.has(assetId))
      refuse(
        'ACCOUNTING_ASSET_MOVEMENT_ASSET_STATE',
        `Row #${number}: Asset ${assetId} is already added in another row.`,
        `${line}.asset`,
      );
    seen.add(assetId);
    // validate_asset (:59): an approved card that is not scrapped, sold or capitalised.
    const asset = await tx.query
      .selectFrom(ASSET_COLLECTION)
      .select(['id', 'assetName', 'status', 'assetStatus', 'location', 'custodian'])
      .where('id', '=', assetId)
      .executeTakeFirst<Row>();
    if (
      !asset ||
      asset.status !== 'approved' ||
      UNMOVABLE.includes(String(asset.assetStatus))
    )
      refuse(
        'ACCOUNTING_ASSET_MOVEMENT_ASSET_STATE',
        `Asset ${assetId} is ${text(asset?.assetStatus) ?? 'missing'} and cannot be moved.`,
        `${line}.asset`,
        { asset: assetId },
      );
    const row: Row = { ...item, assetName: text(asset!.assetName) };
    const sourceGiven = text(item.sourceLocation);
    const currentLocation = text(asset!.location);
    const currentCustodian = text(asset!.custodian);

    const checkLocation = (): void => {
      if (purpose === 'transfer' || purpose === 'transferAndIssue') {
        if (sourceGiven) {
          if (currentLocation !== sourceGiven)
            refuse(
              'ACCOUNTING_ASSET_MOVEMENT_SOURCE_LOCATION_WRONG',
              `Asset ${assetId} does not belong to the location ${sourceGiven}.`,
              `${line}.sourceLocation`,
            );
        } else row.sourceLocation = currentLocation;
        if (!text(item.targetLocation))
          refuse(
            'ACCOUNTING_ASSET_MOVEMENT_TARGET_LOCATION',
            `Target Location is required for transferring Asset ${assetId}.`,
            `${line}.targetLocation`,
          );
        if (row.sourceLocation === text(item.targetLocation))
          refuse(
            'ACCOUNTING_ASSET_MOVEMENT_SAME_LOCATION',
            'Source and Target Location cannot be same.',
            `${line}.targetLocation`,
          );
      }
      if (purpose === 'receipt' && !text(item.targetLocation))
        refuse(
          'ACCOUNTING_ASSET_MOVEMENT_TARGET_LOCATION',
          `Target Location is required while receiving Asset ${assetId}.`,
          `${line}.targetLocation`,
        );
    };
    const checkEmployee = (): void => {
      if (purpose === 'transferAndIssue' && !text(item.fromEmployee))
        refuse(
          'ACCOUNTING_ASSET_MOVEMENT_FROM_EMPLOYEE',
          `From Employee is required while issuing Asset ${assetId}.`,
          `${line}.fromEmployee`,
        );
      if (text(item.fromEmployee) && currentCustodian !== text(item.fromEmployee))
        refuse(
          'ACCOUNTING_ASSET_MOVEMENT_FROM_EMPLOYEE_WRONG',
          `Asset ${assetId} does not belong to the custodian ${String(item.fromEmployee)}.`,
          `${line}.fromEmployee`,
        );
      if (!text(item.toEmployee))
        refuse(
          'ACCOUNTING_ASSET_MOVEMENT_TO_EMPLOYEE',
          `Employee is required while issuing Asset ${assetId}.`,
          `${line}.toEmployee`,
        );
    };
    // validate_movement (:81)
    if (purpose === 'transferAndIssue') {
      checkLocation();
      checkEmployee();
    } else if (purpose === 'receipt' || purpose === 'transfer') checkLocation();
    else checkEmployee();

    // validate_transaction_date (:90): not before the latest approved movement of the card.
    let previous = tx.query
      .selectFrom(ASSET_MOVEMENT_COLLECTION)
      .innerJoin(
        ASSET_MOVEMENT_ITEMS_COLLECTION,
        `${ASSET_MOVEMENT_ITEMS_COLLECTION}.documentId`,
        `${ASSET_MOVEMENT_COLLECTION}.id`,
      )
      .select([`${ASSET_MOVEMENT_COLLECTION}.transactionDate`])
      .where(`${ASSET_MOVEMENT_ITEMS_COLLECTION}.asset`, '=', assetId)
      .where(`${ASSET_MOVEMENT_COLLECTION}.status`, '=', 'approved');
    if (selfId) previous = previous.where(`${ASSET_MOVEMENT_COLLECTION}.id`, '!=', selfId);
    const latest = await previous
      .orderBy(`${ASSET_MOVEMENT_COLLECTION}.transactionDate`, 'desc')
      .limit(1)
      .executeTakeFirst<Row>();
    if (latest) onPrevious?.(time(latest.transactionDate));
    if (
      latest &&
      minute(time(latest.transactionDate)) >
        minute(time(header.transactionDate))
    )
      refuse(
        'ACCOUNTING_ASSET_MOVEMENT_DATE_BEFORE',
        "Transaction date can't be earlier than previous movement date.",
        'transactionDate',
        { at: momentWords(time(latest.transactionDate)) },
      );
    result.push(row);
  }
  return result;
}

/**
 * `set_latest_location_and_custodian_in_asset` (:152): after an approval or a cancellation, the location and the custodian of each
 * card are the latest approved movement's that sets them (the location from a receipt, transfer or transfer-and-issue; the custodian
 * from an issue, receipt or transfer-and-issue, or any movement that names one), newest transaction date first, then newest number.
 * No movement left: the custodian is emptied and the location stays (`if location and ...`). ERPNext's Asset Activity log is the
 * audit trail of the card here.
 */
export async function applyLatestMovements(
  tx: DatabaseConnection,
  assetIds: readonly string[],
): Promise<void> {
  for (const assetId of new Set(assetIds)) {
    const rows = await tx.query
      .selectFrom(ASSET_MOVEMENT_COLLECTION)
      .innerJoin(
        ASSET_MOVEMENT_ITEMS_COLLECTION,
        `${ASSET_MOVEMENT_ITEMS_COLLECTION}.documentId`,
        `${ASSET_MOVEMENT_COLLECTION}.id`,
      )
      .select([
        `${ASSET_MOVEMENT_COLLECTION}.purpose`,
        `${ASSET_MOVEMENT_COLLECTION}.transactionDate`,
        `${ASSET_MOVEMENT_COLLECTION}.number`,
        `${ASSET_MOVEMENT_ITEMS_COLLECTION}.targetLocation`,
        `${ASSET_MOVEMENT_ITEMS_COLLECTION}.toEmployee`,
      ])
      .where(`${ASSET_MOVEMENT_ITEMS_COLLECTION}.asset`, '=', assetId)
      .where(`${ASSET_MOVEMENT_COLLECTION}.status`, '=', 'approved')
      .orderBy(`${ASSET_MOVEMENT_COLLECTION}.transactionDate`, 'desc')
      .orderBy(`${ASSET_MOVEMENT_COLLECTION}.number`, 'desc')
      .execute<Row>();
    const location = rows.find((row) => LOCATION_PURPOSES.includes(String(row.purpose)));
    const employee = rows.find(
      (row) => CUSTODIAN_PURPOSES.includes(String(row.purpose)) || text(row.toEmployee),
    );
    const set: Row = { custodian: text(employee?.toEmployee) };
    const newLocation = text(location?.targetLocation);
    if (newLocation) set.location = newLocation;
    await tx.query
      .updateTable(ASSET_COLLECTION)
      .set(set)
      .where('id', '=', assetId)
      .execute();
  }
}

/** The rules of the movement document: the checks on every save of a draft, and the rows the transfer completes. */
export function assetMovementRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      if (change.before && change.before.status !== 'draft') return;
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const items = change.lines?.[ASSET_MOVEMENT_ITEMS];
      if (!items && change.before) return;
      const rows = await validateMovement(context.tx, header, items ?? [], change.id);
      change.replaceLines(ASSET_MOVEMENT_ITEMS, rows);
    },
  };
}

/** What approving or cancelling the movement does: the check again at the moment of approval, then the card takes the latest values. */
export async function movementOnStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly to: string },
): Promise<void> {
  if (step.to !== 'approved' && step.to !== 'cancelled') return;
  const header = await tx.query
    .selectFrom(ASSET_MOVEMENT_COLLECTION)
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!header) return;
  const items = await tx.query
    .selectFrom(ASSET_MOVEMENT_ITEMS_COLLECTION)
    .selectAll()
    .where('documentId', '=', step.id)
    .orderBy('sort')
    .execute<Row>();
  // validate runs again on submit in Frappe (the card may have moved since the draft was saved); not on cancel.
  if (step.to === 'approved') {
    let previous = 0;
    await validateMovement(tx, header, items, step.id, (at) => {
      previous = Math.max(previous, at);
    });
    // Same minute, typed without seconds: it still stands after the one before it, in the history and as who holds it.
    if (previous >= time(header.transactionDate))
      await tx.query
        .updateTable(ASSET_MOVEMENT_COLLECTION)
        .set({ transactionDate: new Date(previous + 1) })
        .where('id', '=', step.id)
        .execute();
  }
  await applyLatestMovements(
    tx,
    items.map((item) => String(item.asset)),
  );
}
