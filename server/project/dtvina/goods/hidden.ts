import { AsyncLocalStorage } from 'node:async_hooks';

import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../../../accounting/errors.js';
import type { PostingService } from '../../../accounting/posting.js';
import { text } from '../../../accounting/records.js';
import type {
  CreateDocumentInput,
  DocumentCaller,
  DocumentService,
} from '../../../documents/service.js';
import { asSystemWrite } from '../../../documents/system-write.js';
import { DocumentError } from '../../../documents/values.js';
import { requestTelemetryStore } from '../../../telemetry/request-store.js';
import { belongsToSlip, makingFor, type SlipFace } from './face.js';

/**
 * The core vouchers behind a goods slip (docs/superpowers/specs/2026-12-28-dtvina-design.md, 3.3). A person confirms or
 * cancels the slip; the server writes, approves and cancels the voucher in the same transaction, so either both hold or
 * neither does. The right asked for is the one on the slip.
 */
export interface GoodsDeps {
  readonly documents: () => DocumentService;
  readonly posting: () => PostingService;
}

/** The core types a slip may write, with their tables. */
export const HIDDEN_TABLES = {
  purchaseInvoice: 'purchaseInvoices',
  salesInvoice: 'salesInvoices',
  stockEntry: 'stockEntries',
} as const;
export type HiddenType = keyof typeof HIDDEN_TABLES;

export interface HiddenInvoice extends Pick<
  CreateDocumentInput,
  'values' | 'lines'
> {
  readonly type: HiddenType;
}

export const IN_FORCE = ['approved', 'active', 'completed'];

/**
 * Runs `work` in the open transaction, as the server, for the person who took the step on the slip (or wrote the output of a
 * work order, `../output/write.ts`). What this caller may do is remembered per request under the person's id
 * (`memoizePerRequest`), so it gets a memory of its own: otherwise the rest of the request would believe the person holds every
 * right.
 */
export function asServer<T>(
  tx: DatabaseConnection,
  documents: () => DocumentService,
  type: string,
  userId: string,
  work: (caller: DocumentCaller) => Promise<T>,
): Promise<T> {
  const caller: DocumentCaller = {
    userId,
    authz: {
      authorize: () => Promise.resolve({ effect: 'permit' }),
    } as unknown as DocumentCaller['authz'],
  };
  const run = () =>
    documents().join(tx, () => asSystemWrite([type], () => work(caller)));
  const request = requestTelemetryStore.getStore();
  return request
    ? requestTelemetryStore.run({ ...request, memo: new Map() }, run)
    : run();
}

/** Writes the voucher of a slip and approves it. Read back with a query: a type that is switched off is not read by the service. */
export async function writeHidden(
  tx: DatabaseConnection,
  deps: GoodsDeps,
  caller: Pick<DocumentCaller, 'userId'>,
  input: HiddenInvoice,
  slip: SlipFace,
): Promise<{ readonly type: HiddenType; readonly id: string }> {
  const { type, ...document } = input;
  return asServer(tx, deps.documents, type, caller.userId, async (server) => {
    const made = await makingFor(type, slip, () =>
      deps.documents().create(server, type, document),
    );
    const id = String(made.id);
    await belongsToSlip(tx, type, id, slip);
    await deps.documents().transition(server, type, id, 'submit');
    const row = await tx.query
      .selectFrom(HIDDEN_TABLES[type])
      .select(['status'])
      .where('id', '=', id)
      .executeTakeFirst<{ status: string }>();
    // An approval flow left on the hidden type would hold it where nobody can see it.
    if (!IN_FORCE.includes(text(row?.status) ?? ''))
      throw new DocumentError(
        'RULE_REJECTED',
        'The goods slip cannot take effect: an approval flow is set on a voucher the server writes by itself. An administrator must remove that flow.',
      );
    return { type, id };
  });
}

export async function cancelHidden(
  tx: DatabaseConnection,
  deps: GoodsDeps,
  caller: Pick<DocumentCaller, 'userId'>,
  slip: { readonly hiddenType: string; readonly hiddenId: string },
  reason: string,
): Promise<void> {
  if (!(slip.hiddenType in HIDDEN_TABLES))
    throw new Error(`Unknown hidden voucher type ${slip.hiddenType}.`);
  const type = slip.hiddenType as HiddenType;
  await asServer(tx, deps.documents, type, caller.userId, (server) =>
    throughSlip.run(slip.hiddenId, () =>
      deps.documents().cancel(server, type, slip.hiddenId, reason),
    ),
  );
}

/** The voucher being cancelled by its slip. */
const throughSlip = new AsyncLocalStorage<string>();

/**
 * A hidden voucher is cancelled through its slip only: cancelled by itself it would leave a confirmed slip with nothing
 * behind it, which could never be cancelled again. `slips` are the tables whose `hiddenId` names vouchers.
 */
export function guardHidden(
  deps: GoodsDeps & { readonly connection: () => DatabaseConnection },
  slips: readonly string[],
): (() => void)[] {
  return Object.keys(HIDDEN_TABLES).map((type) =>
    deps.documents().useAfterCancel(type, async (_caller, { id }) => {
      if (throughSlip.getStore() === id) return;
      for (const table of slips) {
        const slip = await deps
          .connection()
          .query.selectFrom(table)
          .select(['number'])
          .where('hiddenId', '=', id)
          .where('hiddenType', '=', type)
          .executeTakeFirst<{ number: string | null }>();
        if (slip)
          throw new AccountingError(
            'ACCOUNTING_DTV_HIDDEN_VOUCHER',
            `This voucher was written by slip ${slip.number}: cancel the slip.`,
            undefined,
            { number: slip.number },
          );
      }
    }),
  );
}
