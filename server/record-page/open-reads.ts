/**
 * Application change (.agents/rules/performance.md, "Opening a record in one round"): the reads a record's screen makes
 * after the record itself, answered with it, so opening a record is one request and the screen is drawn once.
 *
 * Each read is made through the application's own route, with the caller's own headers: it is checked, scoped and priced
 * exactly as when the browser asks by itself, and one that is refused or fails is left out (the screen then asks, and
 * is refused, as before). Nothing here reads a table or decides a right. The paths are the ones the screen asks for,
 * to the letter; a path that drifts only costs that one request again.
 */

type Fetch = (request: Request) => Response | Promise<Response>;

export interface OpenRead {
  readonly path: string;
  readonly json?: unknown;
  readonly body: unknown;
}

/** A read to make: a path, or a `POST` that only computes with the body the screen sends. */
type Wanted = string | { readonly path: string; readonly json: unknown };

interface Bundle {
  readonly record: Record<string, unknown>;
  readonly process?: unknown;
  readonly related?: {
    readonly ancestors?: readonly Related[];
    readonly descendants?: readonly Related[];
  };
}

interface Related {
  readonly type: string;
  readonly id: string | null;
  readonly forbidden?: boolean;
}

/** More than this many different items on one paper: the screen asks for the rest itself. */
const MAX_ITEMS = 40;

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

const rows = (value: unknown): readonly Record<string, unknown>[] =>
  Array.isArray(value) ? (value as Record<string, unknown>[]) : [];

/** The items the paper names: its own product and the item of every line. */
export function paperItems(bundle: Bundle): readonly string[] {
  const head = bundle.record;
  return distinct([
    text(head.itemId),
    ...lineRows(head).map(
      (line) => text(line.itemCode) || text(line.itemId) || text(line.item),
    ),
  ]).slice(0, MAX_ITEMS);
}

/**
 * The rows of exactly those items, so the screen names and pictures its lines without reading the whole catalog
 * (`client/pages/stock/catalog-rows.ts`, which still reads it for an item that is not among these). Read through the
 * catalog's own route, so with the caller's own rights; refused or failed, the screen asks as before.
 */
export async function paperRows(
  fetch: Fetch,
  request: Request,
  bundle: Bundle,
): Promise<{ readonly item: readonly unknown[] } | undefined> {
  const ids = paperItems(bundle);
  const base = baseOf(request);
  if (!ids.length || !base) return undefined;
  try {
    const answer = await fetch(
      new Request(
        `${base}documents/item/records?limit=${MAX_ITEMS}&ids=${ids.map(encodeURIComponent).join(',')}`,
        { headers: headersOf(request) },
      ),
    );
    if (answer.status !== 200) return undefined;
    const body = (await answer.json()) as { data?: { items?: unknown[] } };
    return body.data?.items ? { item: body.data.items } : undefined;
  } catch {
    return undefined;
  }
}

/** Every line row of the record, whatever its table is called (`lines.items`, `lines.requiredItems`…). */
function lineRows(
  record: Record<string, unknown>,
): readonly Record<string, unknown>[] {
  const lines = record.lines;
  return lines && typeof lines === 'object'
    ? Object.values(lines).flatMap(rows)
    : [];
}

const distinct = (values: readonly string[]): readonly string[] => [
  ...new Set(values.filter(Boolean)),
];

const record = (type: string, id: string): string =>
  `documents/${type}/records/${encodeURIComponent(id)}`;

/** The paths the screen of this record asks for. */
export function openPaths(
  type: string,
  id: string,
  bundle: Bundle,
  /** The items of the paper kept by lot, from the rows that go with the page. */
  batchItems: readonly string[] = [],
): readonly Wanted[] {
  const head = bundle.record;
  const lines = lineRows(head);
  const status = text(head.status);
  const typed = status === 'draft' || status === 'returned';
  const paths: Wanted[] = [`work/route/${type}/${encodeURIComponent(id)}`];
  const linked = (field: string): readonly string[] =>
    distinct(lines.map((line) => text(line[field])));
  const customer = text(head.customer);
  const supplier = text(head.supplier);
  if (customer) paths.push(record('customer', customer));
  if (supplier) paths.push(record('supplier', supplier));
  const unit = encodeURIComponent(id);
  switch (type) {
    case 'salesInvoice':
      paths.push('accounting/controls', 'settings/stock');
      for (const order of linked('salesOrder'))
        paths.push(record('salesOrder', order));
      // The card of a saved invoice asks beside the invoice's own id; the form of a draft asks without.
      if (customer)
        paths.push(
          `sales/creditStatus?customer=${customer}${typed ? '' : `&exclude=${unit}`}`,
        );
      if (typed) {
        paths.push(`sales/invoiceNotices?id=${unit}`);
        // What the form of a draft asks as soon as it is drawn: the notes and orders it bills, the stock of its lines
        // and the lots of its items, asked with the page so the form is drawn once.
        if (customer && lines.some((line) => line.soDetail || line.dnDetail))
          paths.push(
            `sales/invoiceSources?customer=${encodeURIComponent(customer)}`,
          );
        if (String(head.updateStock) === 'true') {
          paths.push({
            path: 'sales/deliveryContext',
            json: { lines: stockLines(lines, text(head.setWarehouse)) },
          });
          for (const item of batchItems)
            paths.push(
              `stock/trace/batches?itemCode=${encodeURIComponent(item)}`,
            );
        }
        if (customer)
          paths.push(
            `sales/customerAdvances?customer=${customer}&orders=${linked('salesOrder').join(',')}`,
          );
      }
      break;
    case 'purchaseInvoice':
      // The form of a draft: the stock rules, what the supplier's receipts and orders still owe an invoice, what was
      // paid ahead, the accounts to pay from, the same number on another invoice, the receipts it bills and its returns.
      // Its goods are asked for by the saved invoice too.
      paths.push(`purchasing/invoices/${unit}/goods`);
      if (typed) {
        paths.push(
          'purchasing/formSettings',
          'accounting/controls',
          'settings/stock',
          'purchasing/invoices/paymentSources',
          `purchasing/returns?${new URLSearchParams({ of: id, includeCancelled: 'true', pageSize: '200' }).toString()}`,
        );
        if (String(head.isPaid) !== 'true')
          paths.push(`purchasing/invoices/${unit}/advances`);
        if (supplier) {
          paths.push(
            `purchasing/invoices/sources?supplier=${encodeURIComponent(supplier)}`,
          );
          const billNo = text(head.billNo).trim();
          if (billNo)
            paths.push(
              `purchasing/invoices/billCheck?${new URLSearchParams({ supplier, billNo, except: id }).toString()}`,
            );
        }
        for (const receipt of linked('purchaseReceipt'))
          paths.push(record('purchaseReceipt', receipt));
      }
      break;
    case 'salesOrder':
      paths.push(
        `sales/orders/${unit}/viewFigures?v=0`,
        `stock/delays/salesOrders/${unit}?v=0`,
      );
      if (['approved', 'active', 'paused', 'completed'].includes(status))
        paths.push({ path: `sales/orders/${unit}/workImpact`, json: {} });
      if (customer) {
        // The card of a saved order counts the order itself; only a paper not yet confirmed asks without it, for the
        // button that sends an order over the limit.
        paths.push(`sales/creditStatus?customer=${customer}`);
        if (typed || status === 'review')
          paths.push(`sales/creditStatus?customer=${customer}&exclude=${unit}`);
      }
      // The form of a draft: its choice lists, its taxes, what the list asks for each line and what may still be sold.
      break;
    case 'workOrder':
      paths.push(`manufacturing/workOrders/${unit}/overview`);
      // What the screen of a saved order asks once it is drawn: the order and bill it comes from, what is left to buy,
      // its job cards and its latest changes.
      if (!typed) {
        const order = text(head.salesOrderId);
        const bom = text(head.bomId);
        if (order) paths.push(record('salesOrder', order));
        if (bom) paths.push(record('bom', bom));
        if (status === 'approved' || status === 'active')
          paths.push(`manufacturing/workOrders/${unit}/toBuy`);
        if (
          rows((head.lines as Record<string, unknown> | undefined)?.operations)
            .length
        )
          paths.push(
            `documents/jobCard/records?limit=100&count=false&filter=${encodeURIComponent(
              JSON.stringify([{ field: 'workOrderId', op: 'eq', value: id }]),
            )}`,
          );
        paths.push(`${record(type, id)}/activity?limit=3&v=0`);
      }
      if (typed) paths.push({ path: 'work/route/preview', json: { type, id } });
      break;
    default:
      break;
  }
  // An item list added by the lines and again by the type is read once.
  return [...new Set(paths)];
}

const numberOf = (value: unknown): number => {
  const parsed = Number(value ?? '');
  return Number.isFinite(parsed) ? parsed : 0;
};

/** The body the draft invoice sends to `sales/deliveryContext` for its lines, to the letter (use-delivery-context.ts). */
function stockLines(
  lines: readonly Record<string, unknown>[],
  warehouse: string,
): readonly unknown[] {
  return lines
    .filter((line) => text(line.itemCode))
    .map((line) => ({
      itemCode: text(line.itemCode),
      warehouse: text(line.warehouse) || warehouse || null,
      qty:
        line.qty === null || line.qty === undefined || line.qty === ''
          ? null
          : numberOf(line.qty) * (numberOf(line.conversionFactor) || 1),
      soDetail: text(line.soDetail) || null,
      batchNo: text(line.batchNo) || null,
    }));
}

/** Where the application's API stands, from the address of the request being answered. */
function baseOf(request: Request): string | undefined {
  const url = new URL(request.url);
  const at = url.pathname.indexOf('/documents/');
  return at < 0 ? undefined : `${url.origin}${url.pathname.slice(0, at)}/`;
}

/** The caller's own headers, without the ones that belong to the request that carried them. */
function headersOf(request: Request): Headers {
  const headers = new Headers(request.headers);
  for (const name of [
    'x-with-reads',
    'idempotency-key',
    'content-length',
    'content-type',
    'accept-encoding',
    'if-none-match',
    'if-modified-since',
  ])
    headers.delete(name);
  return headers;
}

export async function openReads(
  fetch: Fetch,
  request: Request,
  type: string,
  id: string,
  bundle: Bundle,
  paper: Promise<{ readonly item: readonly unknown[] } | undefined>,
): Promise<readonly OpenRead[]> {
  const base = baseOf(request);
  if (!base) return [];
  const headers = headersOf(request);
  const batchItems =
    type === 'salesInvoice'
      ? rows((await paper)?.item)
          .filter((row) => row.hasBatchNo === true || row.hasBatchNo === 'true')
          .map((row) => text(row.id))
      : [];
  const answers = await Promise.all(
    openPaths(type, id, bundle, batchItems).map(async (wanted) => {
      const path = typeof wanted === 'string' ? wanted : wanted.path;
      try {
        const answer = await fetch(
          new Request(
            base + path,
            typeof wanted === 'string'
              ? { headers }
              : {
                  method: 'POST',
                  headers: {
                    ...Object.fromEntries(headers),
                    'content-type': 'application/json',
                  },
                  body: JSON.stringify(wanted.json),
                },
          ),
        );
        if (answer.status !== 200) return undefined;
        const body = await answer.json();
        return typeof wanted === 'string'
          ? { path, body }
          : { path, json: wanted.json, body };
      } catch {
        return undefined;
      }
    }),
  );
  const found: OpenRead[] = answers.filter((read) => read !== undefined);
  // The process is already in the bundle, read the same way (`GET …/process`).
  if (bundle.process)
    found.push({
      path: `${record(type, id)}/process`,
      body: { data: bundle.process },
    });
  return found;
}
