import type { DocumentTypeDescription } from '#components/document-list';
import type { RecordPageContextValue } from '#components/record-page/context';

import {
  createBody,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../../pages/catalogs/form-model.js';
import { relatedDocuments } from '../../../pages/purchasing/model.js';
import type { SlipKind } from './kinds.js';

export const numberOf = (value: unknown): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

/** What `POST /api/documents/<slip>/draft` answers for an order (server/documents/service.ts, `draftFrom`). */
export interface SourceDraft {
  readonly values: Readonly<Record<string, unknown>>;
  readonly lines: {
    readonly items?: readonly {
      readonly values: Readonly<Record<string, unknown>>;
      readonly source?: { readonly lineId?: string };
    }[];
  };
}

/** The order an address asks a new slip for: `?source=<type>:<id>`, or `?order=<id>` as the core's order screens write it. */
export function orderAsked(kind: SlipKind, params: URLSearchParams): string {
  const source = params.get('source') ?? '';
  const [type, ...rest] = source.split(':');
  if (type === kind.order && rest.length) return rest.join(':');
  return params.get('order') ?? '';
}

/**
 * What the slip takes of each line of the order, when the screen of the order says so (`order/model.ts`, `shipPath`):
 * `?take=<line>:<quantity>,…`. Left out, the slip takes all the order still waits for.
 */
export function takeAsked(
  params: URLSearchParams,
): ReadonlyMap<string, number> | undefined {
  const take = new Map(
    (params.get('take') ?? '').split(',').flatMap((part) => {
      const at = part.lastIndexOf(':');
      const qty = Number(part.slice(at + 1));
      return at > 0 && qty > 0 ? [[part.slice(0, at), qty] as const] : [];
    }),
  );
  return take.size ? take : undefined;
}

/** A record the form can open on: the head and the lines still waited for, each naming its order line. */
export function recordOf(
  kind: SlipKind,
  orderId: string,
  draft: SourceDraft,
  day: string,
  take?: ReadonlyMap<string, number>,
): Record<string, unknown> {
  const lines = (draft.lines.items ?? []).map((line) => ({
    ...line.values,
    [kind.orderId]: orderId,
    [kind.orderLineId]: line.source?.lineId ?? line.values[kind.orderLineId],
  }));
  const taken = take
    ? lines.flatMap((line: Record<string, unknown>) => {
        const qty = take.get(textOf(line[kind.orderLineId]));
        // Read a moment ago: another slip may have taken some since.
        return qty ? [{ ...line, qty: Math.min(qty, numberOf(line.qty)) }] : [];
      })
    : [];
  return {
    ...draft.values,
    [kind.orderId]: orderId,
    postingDate: day,
    // Nothing left of what was asked for is nothing: the rest of the order was not asked for.
    lines: { items: take ? taken : lines },
  };
}

/** The form's trailing empty line is no line of the slip. */
export const writtenLines = (draft: CatalogDraft): CatalogDraft => ({
  ...draft,
  lines: {
    ...draft.lines,
    items: (draft.lines.items ?? []).filter(
      (row) => row.values.itemId || row.values.qty,
    ),
  },
});

/** The body of a new slip. Lines of an order name what they take from, so the order's own progress counts them. */
export function slipBody(
  kind: SlipKind,
  description: DocumentTypeDescription,
  draft: CatalogDraft,
): Record<string, unknown> {
  const made = createBody(description, writtenLines(draft));
  const orders = new Set<string>();
  const items = (made.lines?.items ?? []).map((line) => {
    const id = textOf(line.values[kind.orderId]);
    const lineId = textOf(line.values[kind.orderLineId]);
    if (!id || !lineId) return line;
    orders.add(id);
    return { ...line, source: { type: kind.order, id, lineId } };
  });
  return {
    ...made,
    ...(orders.size
      ? { sources: [...orders].map((id) => ({ type: kind.order, id })) }
      : {}),
    lines: { ...made.lines, items },
  };
}

/** The goods and their VAT, as typed: the order's own discount and charges are the server's to share out. */
export function estimateOf(rows: readonly LineDraft[]): {
  readonly goods: number;
  readonly vat: number;
} {
  let goods = 0;
  let vat = 0;
  for (const { values } of rows) {
    const amount = Math.round(numberOf(values.qty) * numberOf(values.rate));
    goods += amount;
    vat += Math.round((amount * numberOf(values.vatPercent)) / 100);
  }
  return { goods, vat };
}

/** The cells the form draws; a refusal that names any other is said at the head of the form, never swallowed. */
const LINE_CELLS =
  /^lines\.items\.\d+\.(?:itemId|qty|rate|vatPercent|warehouseId)$/u;

export function splitProblems(
  kind: SlipKind,
  problems: Readonly<Record<string, string>>,
): {
  readonly shown: Record<string, string>;
  /** Refusals with no cell of their own. */
  readonly homeless: readonly string[];
} {
  const head = new Set([
    kind.party,
    'postingDate',
    'warehouseId',
    'remarks',
    'address',
  ]);
  const shown: Record<string, string> = {};
  const homeless = new Set<string>();
  for (const [path, message] of Object.entries(problems))
    if (head.has(path) || LINE_CELLS.test(path)) shown[path] = message;
    else homeless.add(message);
  return { shown, homeless: [...homeless] };
}

/** The number of the slip's order, for who may open the order. */
export function orderNumberOf(
  kind: SlipKind,
  page: Pick<RecordPageContextValue, 'bundle'>,
): string {
  const id = textOf(page.bundle.record[kind.orderId]);
  const order = relatedDocuments(page.bundle).find(
    (item) => item.type === kind.order && item.id === id && !item.forbidden,
  );
  return order?.number ?? '';
}
