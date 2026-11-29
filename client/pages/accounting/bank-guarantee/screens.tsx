import { changesOf, createBody } from '../../catalogs/form-model.js';
import { today } from '../invoices/draft.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { GUARANTEE_STATIC } from './config.js';
import { GuaranteeFields } from './fields.js';
import { GUARANTEE_WRITTEN } from './model.js';

const pick = (
  values: Record<string, unknown> | undefined,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(values ?? {}).filter(([name]) =>
      (GUARANTEE_WRITTEN as readonly string[]).includes(name),
    ),
  );

/** Bảo lãnh ngân hàng (Bank Guarantee): a document that is approved and cancelled and posts nothing. */
export const GUARANTEE_SCREEN: ScreenConfig = {
  ...GUARANTEE_STATIC,
  approvable: true,
  Fields: GuaranteeFields,
  initial: () => ({ startDate: today(), bgType: 'receiving' }),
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
