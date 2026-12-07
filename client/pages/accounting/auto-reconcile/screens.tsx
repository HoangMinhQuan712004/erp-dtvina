import { changesOf, createBody } from '../../catalogs/form-model.js';
import { ownStateBadge } from '../doc-screen/state-badge.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { AUTO_STATIC } from './config.js';
import { AutoReconcileFields } from './fields.js';
import { AUTO_TONES, AUTO_WRITTEN } from './model.js';

const pick = (
  values: Record<string, unknown> | undefined,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(values ?? {}).filter(([name]) =>
      (AUTO_WRITTEN as readonly string[]).includes(name),
    ),
  );

/**
 * Đối trừ tự động (Process Payment Reconciliation): the person writes only the party and the filters; the status, the progress
 * and the error log belong to the job, so the body is cut to the written cells.
 */
export const AUTO_SCREEN: ScreenConfig = {
  stateBadge: ownStateBadge(
    'reconciliationStatus',
    'accounting.processPaymentReconciliation.options.reconciliationStatus',
    AUTO_TONES,
  ),
  ...AUTO_STATIC,
  approvable: true,
  Fields: AutoReconcileFields,
  body: (description, draft) => {
    const body = createBody(description, draft);
    return { ...body, values: pick(body.values) };
  },
  changes: (description, base, draft) => {
    const found = changesOf(description, base, draft);
    if (!found) return undefined;
    const values = pick(found.values);
    return Object.keys(values).length ? { values } : undefined;
  },
};
