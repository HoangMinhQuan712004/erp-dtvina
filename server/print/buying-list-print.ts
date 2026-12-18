import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentRecord, DocumentRefs } from '../documents/service.js';
import { dateParts, numberText, wordsText } from './format.js';
import type { PrintLanguage } from './language.js';
import { voucherAccounts } from './stock-print.js';

/**
 * Bảng kê thu mua on paper: the figures under `d.bl` for Mẫu số 02/TNDN (Thông tư 20/2026/TT-BTC) and Mẫu số 06 - VT of the
 * company's circular. A purchase invoice of kind `buyingList` brings them. The identity number is read from the record, so a
 * person without the group `identity` prints it empty; a price a person may not see prints empty too.
 */

type Row = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : '';
const num = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const round = (value: number): number => Math.round(value * 1e4) / 1e4;
const moneyText = (value: number): string => numberText(round(value), 2);
const rateText = (value: number): string => numberText(round(value), 4);
const qtyText = (value: number): string => numberText(round(value), 6);

export const isBuyingListRecord = (record: DocumentRecord): boolean =>
  record.purchaseKind === 'buyingList';

const dayText = (value: unknown): string => dateParts(value)?.text ?? '';

/** One row of the sheet as the two forms print it. */
export function sheetRows(
  record: DocumentRecord,
  refs: DocumentRefs,
  address: string,
) {
  const rows = ((record.lines ?? {}) as Record<string, Row[]>).items ?? [];
  const prices = rows.every((row) => row.baseNetAmount !== undefined);
  return rows.map((row, index) => {
    const qty = num(row.qty);
    const amount = num(row.baseNetAmount);
    const item = refs.catalogs.item?.[text(row.itemCode)];
    return {
      no: index + 1,
      date: dayText(record.postingDate),
      sellerName: text(record.sellerName),
      sellerAddress: text(record.sellerAddress),
      sellerIdNumber: text(record.sellerIdNumber),
      sellerPhone: text(record.sellerPhone),
      name:
        [text(row.itemName) || text(item?.name), text(row.description)]
          // The description starts as a copy of the name: say it once.
          .filter((part, at, all) => Boolean(part) && all.indexOf(part) === at)
          .join(', ') || '',
      uom: text(refs.catalogs.uom?.[text(row.uom)]?.name) || text(row.uom),
      address,
      qtyText: qtyText(qty),
      rateText: prices ? rateText(qty ? amount / qty : 0) : '',
      amountText: prices ? moneyText(amount) : '',
      note: text(row.lineNote),
    };
  });
}

export async function buyingListPrint(
  connection: DatabaseConnection,
  record: DocumentRecord,
  refs: DocumentRefs,
  language: PrintLanguage,
): Promise<Record<string, unknown>> {
  const knex = await connection.client<Knex>();
  const placeId = text(record.buyingPlace);
  const found: unknown = placeId
    ? await knex('buying_places').where('id', placeId).first('name', 'address')
    : undefined;
  const place = typeof found === 'object' && found ? (found as Row) : undefined;
  const placeText = [text(place?.name), text(place?.address)]
    .filter(Boolean)
    .join(', ');
  const rows = sheetRows(
    record,
    refs,
    text(place?.address) || text(place?.name),
  );
  const prices = rows.length > 0 && rows.every((row) => row.amountText !== '');
  const total = round(
    (((record.lines ?? {}) as Record<string, Row[]>).items ?? []).reduce(
      (sum, row) => sum + num(row.baseNetAmount),
      0,
    ),
  );
  const accounts = await voucherAccounts(
    connection,
    'purchaseInvoice',
    text(record.id),
  );
  return {
    place: placeText,
    placeName: text(place?.name),
    placeAddress: text(place?.address),
    buyerName: text(record.buyerName),
    signerName: text(record.signerName),
    note: rows
      .map((row) => row.note)
      .filter(Boolean)
      .join('; '),
    debit: accounts.debit.join(', '),
    credit: accounts.credit.join(', '),
    rows,
    totalText: prices ? moneyText(total) : '',
    totalWords: prices ? wordsText(total, 'VND', language) : '',
  };
}

const tag = (path: string, example: string, kind = 'text') => ({
  tag: `{d.bl.${path}}`,
  kind,
  titleKey: null,
  example,
});
const row = (name: string, example: string) =>
  ({ ...tag(`rows[i].${name}`, example, 'rows'), line: 'bl.rows' }) as const;

/** The tags of `d.bl` for the "Thẻ dữ liệu" screen and the check of an uploaded template. */
export const buyingListTags = () => [
  tag('place', 'Điểm thu mua A, Xã B'),
  tag('placeName', 'Điểm thu mua A'),
  tag('placeAddress', 'Xã B, huyện C'),
  tag('buyerName', 'Nguyễn Văn A'),
  tag('signerName', 'Trần Thị B'),
  tag('note', 'Gạo loại 1'),
  tag('debit', '156'),
  tag('credit', '331'),
  tag('totalText', '4.285.000'),
  tag('totalWords', 'Bốn triệu hai trăm tám mươi lăm nghìn đồng chẵn'),
  row('no', '1'),
  row('date', '05/12/2026'),
  row('sellerName', 'Lê Thị Hoa'),
  row('sellerAddress', 'Ấp 3, xã C'),
  row('sellerIdNumber', '079123456789'),
  row('sellerPhone', '0901234567'),
  row('name', 'Gạo thường'),
  row('uom', 'Kg'),
  row('address', 'Điểm thu mua A'),
  row('qtyText', '250'),
  row('rateText', '14.500'),
  row('amountText', '3.625.000'),
  row('note', ''),
];
