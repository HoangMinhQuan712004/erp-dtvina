import { changesOf, createBody } from '../../catalogs/form-model.js';
import { ownStateBadge } from '../doc-screen/state-badge.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { PURCHASE_REQUEST_STATIC, REQUEST_STATIC } from './config.js';
import { PaymentRequestFields } from './fields.js';
import {
  REQUEST_LINES,
  REQUEST_TONES,
  REQUEST_WRITTEN,
  referenceOf,
} from './model.js';

const pick = (
  values: Record<string, unknown> | undefined,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(values ?? {}).filter(([name]) =>
      (REQUEST_WRITTEN as readonly string[]).includes(name),
    ),
  );

/** `salesInvoice:<id>` as the add link carries the invoice, or nothing. */
export function parseInvoice(
  value: string,
):
  | { readonly type: 'salesInvoice' | 'purchaseInvoice'; readonly id: string }
  | undefined {
  const [type, id] = value.split(':');
  return (type === 'salesInvoice' || type === 'purchaseInvoice') && id
    ? { type, id }
    : undefined;
}

/**
 * Yêu cầu thanh toán (Payment Request): made from an invoice (its "Create" menu), never typed from nothing (the reference is
 * read only in ERPNext), so the list has no "Thêm" button and a blank add form says where to start.
 */
const screenOf = (module: 'purchasing' | 'accounting'): ScreenConfig => ({
  stateBadge: ownStateBadge(
    'paymentRequestStatus',
    'accounting.paymentRequest.options.paymentRequestStatus',
    REQUEST_TONES,
  ),
  ...REQUEST_STATIC,
  approvable: true,
  noCreateButton: true,
  mainCount: (draft) => (draft.lines[REQUEST_LINES] ?? []).length,
  Fields: PaymentRequestFields,
  from: {
    param: 'fromInvoice',
    required: {
      titleKey: 'accounting.paymentRequestScreen.fromRequired.title',
      textKey: 'accounting.paymentRequestScreen.fromRequired.text',
    },
    load: async (api, value, params) => {
      const invoice = parseInvoice(value);
      if (!invoice) throw new Error('not an invoice');
      const schedules = params.get('schedules') ?? '';
      const { data } = await api.request<{
        data: {
          values: Record<string, unknown>;
          lines: Record<string, readonly Record<string, unknown>[]>;
        };
      }>({
        path: `${module}/paymentRequests/fromInvoice?${new URLSearchParams(referenceOf(module, invoice.type))}&referenceName=${encodeURIComponent(invoice.id)}${schedules ? `&schedules=${encodeURIComponent(schedules)}` : ''}`,
      });
      return data;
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
    const lines = found.lines?.[REQUEST_LINES] ? { lines: found.lines } : {};
    return Object.keys(values).length || 'lines' in lines
      ? { ...(Object.keys(values).length ? { values } : {}), ...lines }
      : undefined;
  },
});

export const REQUEST_SCREEN = screenOf('accounting');
/** Mua hàng's: its own API and addresses. */
export const PURCHASE_REQUEST_SCREEN: ScreenConfig = {
  ...screenOf('purchasing'),
  ...PURCHASE_REQUEST_STATIC,
  // Mua hàng asks to pay suppliers; what a customer is asked to pay stays in Kế toán.
  // `eq`: an `in` on a choice the list holds no options for is dropped on the way to the server.
  listOnly: [{ field: 'paymentRequestType', op: 'eq', value: 'outward' }],
  listWithout: ['paymentRequestType'],
};
