/**
 * The seller of a customer is whose work a sale is (#240): a paper that follows from another keeps the owner of that one,
 * whoever makes it, and that person is told. So a quotation quoted again and the order of a quotation stay in their
 * list and count as their sales. Who wrote the new paper is unchanged: the log and "nobody approves their own" read it.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { text } from '../accounting/records.js';
import type {
  DocumentCaller,
  CreateDocumentInput,
} from '../documents/service.js';
import type { DocumentRules } from '../documents/rules.js';
import type { Row } from './shared.js';

/** The quotation a new paper follows: the one it quotes again, or the one an order takes its goods from. */
function followed(
  kind: 'quotation' | 'salesOrder',
  input: CreateDocumentInput,
): string | null {
  if (kind === 'quotation') return text(input.values.supersedes);
  const sources = [
    ...(input.sources ?? []),
    ...Object.values(input.lines ?? {}).flatMap((lines) =>
      lines.flatMap((line) => (line.source ? [line.source] : [])),
    ),
  ];
  return sources.find((source) => source.type === 'quotation')?.id ?? null;
}

async function atWork(
  connection: DatabaseConnection,
  id: string,
): Promise<boolean> {
  const user = await connection.query
    .selectFrom('user')
    .select(['disabledAt', 'deletedAt'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return !!user && !user.disabledAt && !user.deletedAt;
}

export function keepingOwner(
  kind: 'quotation' | 'salesOrder',
  rules: DocumentRules,
  /** Says in Hộp thư that somebody made this paper for its owner; once the write is committed. */
  tell: (
    caller: DocumentCaller,
    made: { type: string; id: string; number: string; to: string },
  ) => Promise<void>,
): DocumentRules {
  return {
    ...rules,
    keptOwner: async (connection, input) => {
      const id = followed(kind, input);
      if (!id) return null;
      const before = await connection.query
        .selectFrom('quotations')
        .select(['ownerId', 'unitId', 'customer'])
        .where('id', '=', id)
        .executeTakeFirst<Row>();
      if (!before) return null;
      // The old owner; their account locked, the customer's; neither, whoever makes the paper.
      const customer = await connection.query
        .selectFrom('customers')
        .select(['ownerId'])
        .where('id', '=', String(before.customer))
        .executeTakeFirst<Row>();
      for (const owner of [text(before.ownerId), text(customer?.ownerId)])
        if (owner && (await atWork(connection, owner)))
          return { ownerId: owner, unitId: text(before.unitId) };
      return null;
    },
    afterCreate: async (context, created) => {
      await rules.afterCreate?.(context, created);
      const row = await context.tx.query
        .selectFrom(kind === 'quotation' ? 'quotations' : 'salesOrders')
        .select(['number', 'ownerId'])
        .where('id', '=', created.id)
        .executeTakeFirst<Row>();
      const to = text(row?.ownerId);
      if (!to || to === context.caller.userId) return;
      context.tx.afterCommit(() =>
        tell(context.caller, {
          type: kind,
          id: created.id,
          number: text(row?.number) ?? '',
          to,
        }),
      );
    },
  };
}
