import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { lockEntries } from '../process/progress.js';
import { assertQuoting, rfqLines } from './quote-rules.js';
import { REQUEST_FOR_QUOTATION, SUPPLIER_QUOTATION } from './quote-types.js';
import {
  assertOpenRequest,
  inLineUnit,
  requestState,
  type MadeDocument,
} from './request-commands.js';
import { MATERIAL_REQUEST } from './request-types.js';
import { readSupplier, refuse, today, type Row } from './shared.js';

/** The documents made towards a quotation: from a material request, and from a request for quotation (dot-3, 1.6 and 4). */

export interface QuoteCommandDeps {
  readonly documents: () => DocumentService;
}

const EPSILON = 1e-9;

/**
 * A draft request for quotation of what a material request still has to order, to the suppliers sent, else to the usual
 * ones of its lines.
 */
export async function createRfq(
  tx: DatabaseConnection,
  deps: QuoteCommandDeps,
  caller: DocumentCaller,
  requestId: string,
  suppliers?: readonly string[],
): Promise<MadeDocument> {
  await lockEntries(tx, [docKey(MATERIAL_REQUEST, requestId)]);
  const state = await requestState(tx, requestId);
  assertOpenRequest(state.header);
  if (state.header.purpose !== 'purchase')
    refuse(
      'PURCHASING_MR_LINK',
      'Only a request to buy asks for prices.',
      undefined,
      { number: text(state.header.number) ?? '' },
    );
  const open = state.lines.filter(
    (line) => (state.open.get(String(line.id)) ?? 0) > EPSILON,
  );
  if (!open.length)
    refuse('PURCHASING_MR_NOTHING_LEFT', 'Every line is fully ordered.');
  const chosen = [
    ...new Set(
      suppliers?.length
        ? suppliers
        : open.flatMap((line) => text(line.supplier) ?? []),
    ),
  ];
  if (!chosen.length)
    refuse(
      'PURCHASING_RFQ_NO_SUPPLIER',
      'Choose at least one supplier.',
      'suppliers',
    );
  const items: { values: Row }[] = [];
  for (const line of open)
    items.push({
      values: {
        itemCode: String(line.itemCode),
        description: text(line.description),
        qty: await inLineUnit(tx, line, state.open.get(String(line.id)) ?? 0),
        uom: String(line.uom),
        conversionFactor: numberOf(line.conversionFactor) || 1,
        ...(text(line.warehouse) ? { warehouse: text(line.warehouse) } : {}),
        scheduleDate: dateText(line.scheduleDate),
        materialRequest: requestId,
        materialRequestItem: String(line.id),
      },
    });
  const documents = deps.documents();
  const scheduleDate = dateText(state.header.scheduleDate);
  const warehouse = text(state.header.setWarehouse);
  const created = await documents.join(tx, () =>
    documents.create(caller, REQUEST_FOR_QUOTATION, {
      values: {
        transactionDate: today(),
        ...(scheduleDate ? { scheduleDate } : {}),
        ...(warehouse ? { deliveryWarehouse: warehouse } : {}),
      },
      lines: {
        items,
        suppliers: chosen.map((supplier) => ({ values: { supplier } })),
      },
    }),
  );
  return { id: String(created.id), number: text(created.number) };
}

/** A draft quotation of one supplier asked: the lines and quantities of the request, no price. */
export async function createQuotation(
  tx: DatabaseConnection,
  deps: QuoteCommandDeps,
  caller: DocumentCaller,
  rfqId: string,
  supplierId: string,
): Promise<MadeDocument> {
  await lockEntries(tx, [docKey(REQUEST_FOR_QUOTATION, rfqId)]);
  await assertQuoting(tx, rfqId, await readSupplier(tx, supplierId));
  const lines = await rfqLines(tx, rfqId);
  const documents = deps.documents();
  const created = await documents.join(tx, () =>
    documents.create(caller, SUPPLIER_QUOTATION, {
      values: {
        supplier: supplierId,
        requestForQuotation: rfqId,
        transactionDate: today(),
      },
      lines: {
        items: lines.map((line) => ({
          values: {
            itemCode: line.itemCode,
            description: text(line.row.description),
            qty: numberOf(line.row.qty),
            uom: String(line.row.uom),
            conversionFactor: numberOf(line.row.conversionFactor) || 1,
            requestForQuotationItem: line.id,
          },
        })),
      },
    }),
  );
  return {
    id: String(created.id),
    number: text(created.number),
    supplier: supplierId,
  };
}
