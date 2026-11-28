import {
  ApiError,
  executeIdempotentMutation,
  mutationDigest,
  mutationReceiptCollection,
  mutationRetryWindowMs,
} from '@nocobase/app-server/router';
import type { DatabaseConnection } from '@nocobase/db';
import type { Context } from 'hono';

/**
 * The submission receipt of the application's own write routes (submission.md, "Server contract and custom actions";
 * `.agents/rules/architecture.md`, section 5). A route takes the caller's `Idempotency-Key` into an
 * {@link OperationReceipt}; the service names the operation and its input ({@link receiptCall}), answers a retry from
 * the receipt before any business check ({@link replayReceipt}), and runs its transaction inside the receipt's
 * ({@link runReceipt}), so the receipt, the business rows and the audit row commit or roll back together.
 *
 * Why two steps instead of one `executeIdempotentMutation` around the whole method: the services read the organisation,
 * plan numbers and resolve scopes through the root connection before their transaction, and on SQLite a transaction
 * holds the only connection. Those reads must stay outside the receipt's transaction, and a retry must not run them
 * (nor the state checks that the first attempt made false: "only a draft", "task already decided", a stale version)
 * before finding its receipt. So the receipt is looked up first; only when it is absent does the method do its work,
 * then its transaction runs as a savepoint of the receipt's. Two attempts racing with the same key still meet in the
 * library: the second's claim fails on the receipt's key and it answers the winner's result.
 */
export class OperationReceipt {
  /** Set once the answer came from an earlier execution under the same key. */
  replayed = false;
  constructor(
    readonly key: string,
    /** The server-validated identity, `<app>:<userId>`, as the standard Repository writes use it. */
    readonly principal: string,
  ) {}
}

export interface ReceiptCall {
  readonly receipt: OperationReceipt;
  /** Stable and target-bound: `<module>.<action>:<target…>`. */
  readonly operation: string;
  /** The request as the caller sent it; a changed request under the same key is 409 `OPERATION_CONFLICT`. */
  readonly input: unknown;
  /** Current access on a replay (the first execution checks its own). Throws to refuse. */
  readonly authorize?: () => void | Promise<void>;
}

/** The call of one operation, or undefined for an internal caller (Excel import, sweeps) that sends no key. */
export function receiptCall(
  receipt: OperationReceipt | ReceiptCall | undefined,
  spec: Omit<ReceiptCall, 'receipt'>,
): ReceiptCall | undefined {
  if (!receipt) return undefined;
  // A call handed down by another operation (duplicate → create) keeps that operation's name and input.
  if (!(receipt instanceof OperationReceipt)) return receipt;
  return { receipt, ...spec };
}

const noop = () => undefined;

/** The JSON envelope stored in the receipt: a `void` result has no JSON text of its own. */
interface Envelope<T> {
  readonly value: T;
}

/**
 * The earlier answer under this key, when there is one; undefined when the operation is to run. One indexed read.
 * Throws `OPERATION_CONFLICT` for a different request under the same key, `OPERATION_EXPIRED` past the retry window.
 */
export async function replayReceipt<T>(
  connection: DatabaseConnection,
  call: ReceiptCall | undefined,
): Promise<{ readonly data: T } | undefined> {
  if (!call) return undefined;
  const { receipt } = call;
  const id = mutationDigest([receipt.principal, call.operation, receipt.key]);
  // Only the id here, and the library reads the row again below: the second read happens only on a replay (a retry),
  // never on the ordinary first attempt, which is this one indexed miss. Reading the whole row here and answering
  // from it would copy the library's key, window, digest and replay-authorization checks, which must stay in one
  // place; a miss handled by the library instead would open a transaction and insert a receipt only to roll it back.
  const found = await connection.query
    .selectFrom(mutationReceiptCollection)
    .select(['id'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (!found) return undefined;
  // The library answers from the receipt it now finds; it checks the key, the window, the digest and `authorize`.
  const result = await executeIdempotentMutation<Envelope<T>>({
    connection,
    key: receipt.key,
    principal: receipt.principal,
    operation: call.operation,
    input: call.input,
    authorize: call.authorize ?? noop,
    authorizeReplay: noop,
    execute: () => {
      throw new Error('A receipt that was found is replayed, never executed.');
    },
  });
  receipt.replayed = result.replayed;
  return { data: result.data.value };
}

/**
 * Runs `work` under the receipt: the receipt's transaction is opened first and handed to `work`, whose own
 * `connection.transaction(...)` becomes a savepoint of it. Without a call, `work` runs on `connection` as before.
 * The result is stored as JSON and answered as JSON: dates come back as strings, as on the wire.
 */
export async function runReceipt<T>(
  connection: DatabaseConnection,
  call: ReceiptCall | undefined,
  work: (connection: DatabaseConnection) => Promise<T>,
): Promise<T> {
  if (!call) return work(connection);
  const { receipt } = call;
  const result = await executeIdempotentMutation<Envelope<T>>({
    connection,
    key: receipt.key,
    principal: receipt.principal,
    operation: call.operation,
    input: call.input,
    // The first execution checks access itself, inside `work` or just before it.
    authorize: noop,
    // A race lost to the same key answers the winner's result: the authorization below is the caller's current one.
    authorizeReplay: async () => {
      await call.authorize?.();
    },
    execute: async (transaction) => ({ value: await work(transaction) }),
  });
  receipt.replayed = result.replayed;
  return result.data.value;
}

/**
 * A service's own transaction under the receipt: `connection.transaction(work)` without a call, else a savepoint of
 * the receipt's transaction. The usual form of {@link runReceipt}.
 */
export function transactionUnder<T>(
  connection: DatabaseConnection,
  call: ReceiptCall | undefined,
  work: (transaction: DatabaseConnection) => Promise<T>,
): Promise<T> {
  return runReceipt(connection, call, (outer) => outer.transaction(work));
}

const KEY_FORMAT =
  /^(\d{13})\.[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu;

function refuseKey(reason: string, message: string): never {
  throw new ApiError({
    status: 'FAILED_PRECONDITION',
    reason,
    domain: 'app',
    message,
  });
}

/**
 * The receipt of a request, from its `Idempotency-Key` header; 400 `OPERATION_KEY_REQUIRED` without one, as the
 * standard Repository writes refuse an unkeyed write (`server/providers/submission.ts`, `required: true`).
 *
 * The key's form and retry window are checked here too, before the route reads a body or stores a file, with the
 * reasons `executeIdempotentMutation` gives (`INVALID_OPERATION_KEY`, `OPERATION_CLOCK_SKEW`, `OPERATION_EXPIRED`):
 * a key the library would refuse after the work never lets the work start. The library checks again.
 */
export function operationReceipt(
  context: Context,
  appName: string,
  userId: string,
): OperationReceipt {
  const key = context.req.header('Idempotency-Key');
  if (!key)
    throw new ApiError({
      status: 'INVALID_ARGUMENT',
      reason: 'OPERATION_KEY_REQUIRED',
      domain: 'app',
      message: 'This action requires an Idempotency-Key header.',
    });
  const match = KEY_FORMAT.exec(key);
  if (!match)
    refuseKey(
      'INVALID_OPERATION_KEY',
      'An operation key must contain a millisecond timestamp and UUID.',
    );
  const issuedAt = Number(match[1]);
  const now = Date.now();
  if (issuedAt > now + 60_000)
    refuseKey('OPERATION_CLOCK_SKEW', 'The operation key is in the future.');
  if (issuedAt + mutationRetryWindowMs <= now)
    refuseKey(
      'OPERATION_EXPIRED',
      'The operation retry window has expired. Check its outcome before starting another operation.',
    );
  return new OperationReceipt(key, `${appName}:${userId}`);
}

/** `Idempotency-Replayed: true` on an answer that came from the receipt. */
export function markReplayed(
  context: Context,
  receipt: OperationReceipt,
): void {
  if (receipt.replayed) context.header('Idempotency-Replayed', 'true');
}

/** What the API document says of every route that joins the receipt. */
export const RECEIPT_NOTE =
  ' Requires an `Idempotency-Key` header (400 `OPERATION_KEY_REQUIRED`): the same key answers the first result again with `Idempotency-Replayed: true` and runs nothing twice; a different request under it is 409 `OPERATION_CONFLICT`.';

/**
 * How long a claim that has not finished holds its key. The receipt table has no heartbeat or start column, only `expiresAt`,
 * which the hourly prune already reads: an unfinished claim keeps `expiresAt` this far ahead, and a finished one moves it to
 * the end of the retry window. A process that dies mid-run therefore frees its key by itself after this long (a retry
 * after it runs again, a retry before it gets 409 `OPERATION_IN_PROGRESS`), and the prune deletes an abandoned claim too.
 * Longer than any batch the claiming routes make in the request (opening invoices: under 50 rows, a few seconds).
 */
export const CLAIM_LEASE_MS = 5 * 60_000;

const receiptId = (call: ReceiptCall) =>
  mutationDigest([call.receipt.principal, call.operation, call.receipt.key]);

const issuedAtOf = (key: string) => Number(key.slice(0, 13));

/**
 * Takes the key before the work, for an operation whose work cannot run inside the receipt's transaction (it goes through
 * services that open their own). The claim is one `INSERT` on the receipt's primary key, committed at once in its own short
 * transaction, so of two attempts (this process or another) exactly one inserts. The other reads the row: finished → its
 * stored answer (`owned: false`); still running → 409 `OPERATION_IN_PROGRESS`; running but past its lease → the dead claim
 * is deleted and the claim tried once more. The owner then runs the work and calls {@link finishReceipt} (in the
 * transaction that makes the business rows, when it can) or {@link releaseReceipt} when the work failed.
 */
export async function claimReceipt<T>(
  connection: DatabaseConnection,
  call: ReceiptCall,
): Promise<{ readonly owned: true } | { readonly owned: false; readonly value: T }> {
  const { receipt } = call;
  const id = receiptId(call);
  const digest = mutationDigest(call.input);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await connection.transaction(async (tx) => {
        await tx.query
          .insertInto(mutationReceiptCollection)
          .values({
            id,
            digest,
            result: null,
            expiresAt: new Date(Date.now() + CLAIM_LEASE_MS),
          })
          .execute();
      });
      return { owned: true };
    } catch (error) {
      const row = await connection.query
        .selectFrom(mutationReceiptCollection)
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Record<string, unknown>>();
      if (!row) throw error;
      if (row.digest !== digest)
        throw new ApiError({
          status: 'ALREADY_EXISTS',
          reason: 'OPERATION_CONFLICT',
          domain: 'app',
          message: 'This operation key belongs to a different request.',
        });
      if (row.result !== null && row.result !== undefined) {
        await call.authorize?.();
        const data = (
          typeof row.result === 'string' ? JSON.parse(row.result) : row.result
        ) as Envelope<T>;
        receipt.replayed = true;
        return { owned: false, value: data.value };
      }
      if (new Date(row.expiresAt as string | Date).getTime() > Date.now())
        throw new ApiError({
          status: 'ABORTED',
          reason: 'OPERATION_IN_PROGRESS',
          domain: 'app',
          message:
            'This operation is still running. Wait a moment and send the same request again.',
        });
      // A claim whose process died: free it (only while it is still unfinished and past its lease) and claim again.
      await connection.query
        .deleteFrom(mutationReceiptCollection)
        .where('id', '=', id)
        .where('result', 'is', null)
        .where('expiresAt', '<=', new Date())
        .execute();
    }
  }
  throw new ApiError({
    status: 'ABORTED',
    reason: 'OPERATION_IN_PROGRESS',
    domain: 'app',
    message:
      'This operation is still running. Wait a moment and send the same request again.',
  });
}

/** Stores the answer on a claim taken by {@link claimReceipt}, and holds the key for the whole retry window. */
export async function finishReceipt<T>(
  connection: DatabaseConnection,
  call: ReceiptCall,
  value: T,
): Promise<T> {
  const result = JSON.stringify({ value } satisfies Envelope<T>);
  await connection.query
    .updateTable(mutationReceiptCollection)
    .set({
      result,
      expiresAt: new Date(issuedAtOf(call.receipt.key) + mutationRetryWindowMs),
    })
    .where('id', '=', receiptId(call))
    .execute();
  return (JSON.parse(result) as Envelope<T>).value;
}

/** Gives the key back after the work failed, so the same request can run again. */
export async function releaseReceipt(
  connection: DatabaseConnection,
  call: ReceiptCall,
): Promise<void> {
  await connection.query
    .deleteFrom(mutationReceiptCollection)
    .where('id', '=', receiptId(call))
    .where('result', 'is', null)
    .execute();
}
