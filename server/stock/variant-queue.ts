import type { DatabaseConnection } from '@nocobase/db';

import type { Combination } from './variants.js';

/**
 * Variants made or changed in the background (K57a; item.js 1472-1489 and item.py `update_variants`): a call that makes this many
 * new variants or more, and a save of a template with more variants than {@link UPDATE_NOW_MAX}, run as a job so nobody waits for them.
 * Both are replayable: a run that finds a combination made, or a variant already holding the value, does nothing for it.
 */
export const CREATE_NOW_MAX = 9;
export const UPDATE_NOW_MAX = 30;

/** What is kept of the person a run is for (the same shape the Excel and submission queues keep). */
export interface VariantIdentity {
  readonly principal: { readonly type: string; readonly id: string };
  readonly subjects?: readonly { readonly type: string; readonly id: string }[];
}

export type VariantJobPayload =
  | {
      readonly kind: 'create';
      readonly templateId: string;
      readonly combinations: readonly Combination[];
      readonly userId: string;
      readonly identity: VariantIdentity;
    }
  | {
      readonly kind: 'update';
      readonly templateId: string;
      readonly changed: Readonly<Record<string, unknown>>;
    };

export interface VariantJobs {
  /** Hands a run to the jobs service (or runs it in this process when there is none). */
  readonly enqueue: (payload: VariantJobPayload) => Promise<void>;
}

let jobs: VariantJobs | undefined;

/** Set by the provider while the application runs; without it, a save changes the variants in its own transaction. */
export function useVariantJobs(next: VariantJobs | undefined): void {
  jobs = next;
}

export const variantJobs = (): VariantJobs | undefined => jobs;

/** Variants a job changes in one statement. */
const CHUNK = 100;

/** Writes what a template's save changed into its variants, a hundred at a time. */
export async function copyToVariants(
  db: DatabaseConnection,
  templateId: string,
  changed: Readonly<Record<string, unknown>>,
  yieldNow: () => Promise<void> = () => Promise.resolve(),
): Promise<void> {
  const rows = await db.query
    .selectFrom('items')
    .select(['id'])
    .where('variantOf', '=', templateId)
    .orderBy('id')
    .execute<{ id: string }>();
  const ids = rows.map((row) => String(row.id));
  for (let at = 0; at < ids.length; at += CHUNK) {
    await db.query
      .updateTable('items')
      .set({ ...changed })
      .where('id', 'in', ids.slice(at, at + CHUNK))
      .execute();
    await yieldNow();
  }
}
