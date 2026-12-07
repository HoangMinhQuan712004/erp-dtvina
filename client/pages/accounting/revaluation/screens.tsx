import { changesOf, createBody } from '../../catalogs/form-model.js';
import { today } from '../invoices/draft.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { REVALUATION_STATIC } from './config.js';
import { RevaluationFields } from './fields.js';
import { REVALUATION_LINES, REVALUATION_WRITTEN } from './model.js';

const pick = (
  values: Record<string, unknown> | undefined,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(values ?? {}).filter(([name]) =>
      (REVALUATION_WRITTEN as readonly string[]).includes(name),
    ),
  );

/**
 * Đánh giá lại tỷ giá (Exchange Rate Revaluation): a document that is approved and cancelled; "Lấy dòng" fills the table from the
 * books, the person edits the new rate of a row, and an approved one makes its journals with a button (`revaluation.ts`).
 */
export const REVALUATION_SCREEN: ScreenConfig = {
  ...REVALUATION_STATIC,
  approvable: true,
  mainCount: (draft) => (draft.lines[REVALUATION_LINES] ?? []).length,
  Fields: RevaluationFields,
  initial: () => ({ postingDate: today(), roundingLossAllowance: '0' }),
  body: (description, draft) => {
    const body = createBody(description, draft);
    return { ...body, values: pick(body.values) };
  },
  changes: (description, base, draft) => {
    const found = changesOf(description, base, draft);
    if (!found) return undefined;
    const values = pick(found.values);
    const lines = found.lines?.[REVALUATION_LINES] ? { lines: found.lines } : {};
    return Object.keys(values).length || 'lines' in lines
      ? { ...(Object.keys(values).length ? { values } : {}), ...lines }
      : undefined;
  },
};
