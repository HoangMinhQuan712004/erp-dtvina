import { createBody, changesOf } from '../../catalogs/form-model.js';
import { today } from '../invoices/draft.js';
import { ownStateBadge } from '../doc-screen/state-badge.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { DUNNING_STATIC } from './config.js';
import { completeRows, worked } from './rows.js';
import { DunningFields } from './fields.js';
import { DUNNING_LINES, DUNNING_TONES, DUNNING_WRITTEN } from './model.js';

const pick = <T extends Record<string, unknown>>(
  values: T | undefined,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(values ?? {}).filter(([name]) =>
      (DUNNING_WRITTEN as readonly string[]).includes(name),
    ),
  );

/**
 * Phiếu nhắc nợ (Dunning): a document that is approved and cancelled. What the form shows that the server works out itself (the
 * customer's name, the days and interest of a row, the totals, the status) is not sent; the server computes it again on save.
 */
export const DUNNING_SCREEN: ScreenConfig = {
  ...DUNNING_STATIC,
  approvable: true,
  stateBadge: ownStateBadge(
    'dunningStatus',
    'accounting.dunning.options.dunningStatus',
    DUNNING_TONES,
  ),
  mainCount: (draft) => (draft.lines[DUNNING_LINES] ?? []).length,
  Fields: DunningFields,
  initial: () => ({ postingDate: today() }),
  // "Create > Dunning" of the sales invoice (`create_dunning`): the overdue schedule rows and the default type fill the form.
  from: {
    param: 'fromInvoice',
    load: async (api, id) => {
      const { data } = await api.request<{
        data: {
          values: Record<string, unknown>;
          lines: Record<string, readonly Record<string, unknown>[]>;
        };
      }>({
        path: `accounting/dunnings/fromInvoice?salesInvoice=${encodeURIComponent(id)}`,
      });
      // The notice is the customer's: the invoice's own customer fills the head.
      const invoice = await api.request<{ data: Record<string, unknown> }>({
        path: `documents/salesInvoice/records/${encodeURIComponent(id)}`,
      });
      const completed = await completeRows(
        api,
        data.lines[DUNNING_LINES] ?? [],
      );
      const made = worked(
        {
          customer: invoice.data.customer,
          customerName: invoice.data.customerName,
          ...data.values,
        },
        completed,
      );
      return { values: made.values, lines: { [DUNNING_LINES]: made.rows } };
    },
  },
  body: (description, draft) => {
    const body = createBody(description, draft);
    return { ...body, values: pick(body.values) };
  },
  changes: (description, base, draft) => {
    const found = changesOf(description, base, draft);
    if (!found) return undefined;
    const values = pick(found.values);
    const lines = found.lines?.[DUNNING_LINES] ? { lines: found.lines } : {};
    return Object.keys(values).length || 'lines' in lines
      ? { ...(Object.keys(values).length ? { values } : {}), ...lines }
      : undefined;
  },
};
