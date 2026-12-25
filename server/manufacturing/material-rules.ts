import { companyToday } from '../accounting/company-today.js';
import { timeNow } from '../stock/voucher-common.js';
import type { DocumentRules } from '../documents/rules.js';
import { fillConsumption } from './consumption.js';
import { fillEntry } from './finished-goods.js';
import { readOrder, text, type Row } from './material-common.js';
import {
  fillTransfer,
  pendingTransferRows,
  returnableRows,
} from './material-issue.js';

/**
 * What a save fills in on the three papers (docs/design/san-xuat-fields/dot-3-xuat-nvl.md, dot-5-nhap-thanh-pham.md). The rows a paper
 * starts with come from its work order when the person sent none (the screens' "Xuất nguyên liệu", "Trả nguyên liệu" and "Nhập thành
 * phẩm" buttons open a paper made this way); each row's unit and stock quantity are written; the warehouses default to the order's. What
 * must hold before stock moves is checked at the approval (`material-issue.ts`, `consumption.ts`, `finished-goods.ts`), under the order's
 * lock, against what the approved papers already hold.
 */

const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === 't';

export function transferRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      values.postingDate ??= companyToday();
      values.postingTime ??= timeNow();
      return Promise.resolve();
    },
    lines: async ({ tx }, { before, values, lines, replaceLines }) => {
      const head: Row = { ...(before ?? {}), ...values };
      if (!text(head.workOrderId)) return;
      let rows = lines?.items;
      if (!rows && !before) {
        // A new paper with no rows: what the order still needs (a return: what is left in the workshop).
        rows = flag(head.isReturn)
          ? await returnableRows(tx, String(head.workOrderId))
          : flag(head.isAdditionalTransfer)
            ? []
            : await pendingTransferRows(tx, String(head.workOrderId));
        replaceLines('items', rows);
      }
      const order = await readOrder(tx, String(head.workOrderId));
      values.fromWarehouseId ??=
        text(head.fromWarehouseId) ??
        (flag(head.isReturn)
          ? text(order.head.wipWarehouseId)
          : text(order.head.sourceWarehouseId));
      // A return goes back line by line to where each was taken from (`fillTransfer`), so the head stays empty
      // unless somebody names one store.
      values.toWarehouseId ??=
        text(head.toWarehouseId) ??
        (flag(head.isReturn) ? null : text(order.head.wipWarehouseId));
      head.fromWarehouseId = values.fromWarehouseId;
      head.toWarehouseId = values.toWarehouseId;
      if (rows) await fillTransfer(tx, head, rows);
    },
  };
}

export function consumptionRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      values.postingDate ??= companyToday();
      values.postingTime ??= timeNow();
      return Promise.resolve();
    },
    lines: async ({ tx }, { before, values, lines }) => {
      const head: Row = { ...(before ?? {}), ...values };
      if (!text(head.workOrderId)) return;
      const rows = lines?.items;
      if (rows) await fillConsumption(tx, head, rows);
    },
  };
}

export function entryRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      values.postingDate ??= companyToday();
      values.postingTime ??= timeNow();
      return Promise.resolve();
    },
    lines: async ({ tx }, { before, values, lines, replaceLines }) => {
      const head: Row = { ...(before ?? {}), ...values };
      if (!text(head.workOrderId)) return;
      const costs = lines?.costs ?? [];
      const given = lines?.items;
      // Rows come from the order only on a new entry, or when the quantity changed and the person sent no rows.
      const made = await fillEntry(tx, head, given, costs);
      if (!given && (!before || 'fgCompletedQty' in values))
        replaceLines('items', made);
      for (const name of [
        'itemId',
        'itemName',
        'workOrderProductId',
        'bomId',
        'uomId',
        'fromWarehouseId',
        'toWarehouseId',
        'fgCompletedQty',
        'processLossQty',
        'fgQty',
        'totalAdditionalCosts',
      ])
        values[name] = head[name];
    },
  };
}
