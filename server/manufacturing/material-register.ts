import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { postingServiceToken } from '../accounting/posting.js';
import { documentRegistryToken, docKey } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { processEngineToken } from '../process/engine.js';
import { readStockContext } from '../stock/context.js';
import {
  InventoryAccounts,
  registerStockVoucherType,
  useStockGlComposer,
  type StockGlComposer,
} from '../stock/gl.js';
import { stockLedgerServiceToken, type SleRow } from '../stock/ledger.js';
import { accountIdOfNumber } from '../stock/voucher-common.js';
import {
  MANUFACTURE_CONSUMPTION,
  afterConsumptionStep,
  consumptionVoucher,
} from './consumption.js';
import {
  ENTRY_COLLECTION,
  ENTRY_COSTS_COLLECTION,
  MANUFACTURE_ENTRY,
  afterEntryStep,
  entryVoucher,
} from './finished-goods.js';
import {
  numberOf,
  readOrder,
  roundTo,
  rowsOf,
  text,
  type Row,
} from './material-common.js';
import { entryCostParts } from './operating-cost.js';
import {
  MANUFACTURE_TRANSFER,
  TRANSFER_COLLECTION,
  TRANSFER_ITEMS_COLLECTION,
  afterTransferStep,
  transferVoucher,
} from './material-issue.js';
import {
  consumptionRules,
  entryRules,
  transferRules,
} from './material-rules.js';
import { assertNotCosted } from './costing.js';
import { materialPaperTypes } from './material-types.js';
import { WORK_ORDER } from './work-order-types.js';

/**
 * Joins the three papers of dots 3 and 5 to the application: their types, rules, the entries facing their stock accounts and the step
 * that posts them to the stock ledger and the books (`registerStockVoucherType`). `ManufacturingProvider.boot` calls it after the work
 * order is registered, in place of the three `shell(...)` types of `types.ts` (the list "nối sau commit" at the end of
 * docs/design/san-xuat-fields/dot-5-nhap-thanh-pham.md); a test calls it on an app that has no shell for them. Returns the way back.
 */
export function registerMaterialPapers(
  container: Application['container'],
): (() => void)[] {
  const registry = container.resolve(documentRegistryToken);
  const documents = container.resolve(documentServiceToken);
  const posting = container.resolve(postingServiceToken);
  const stock = container.resolve(stockLedgerServiceToken);
  const releases: (() => void)[] = [];
  for (const type of materialPaperTypes()) releases.push(registry.add(type));
  // After the step the order counts what is below it: "Chưa bắt đầu" to "Đang làm", and with the entries to "Hoàn thành".
  const settle =
    (
      type: string,
      table: string,
      after: (
        tx: DatabaseConnection,
        step: { id: string; cancelling: boolean },
      ) => Promise<void>,
    ) =>
    async (
      tx: DatabaseConnection,
      step: { readonly id: string; readonly cancelling: boolean },
    ) => {
      await after(tx, step);
      const head = await tx.query
        .selectFrom(table)
        .select(['workOrderId'])
        .where('id', '=', step.id)
        .executeTakeFirst<Row>();
      const order = text(head?.workOrderId);
      if (!order || !container.has(processEngineToken)) return;
      await container
        .resolve(processEngineToken)
        .settle(tx, [docKey(WORK_ORDER, order)], {
          type,
          id: step.id,
          number: null,
        });
    };
  releases.push(
    documents.useRules(MANUFACTURE_TRANSFER, transferRules()),
    documents.useRules(MANUFACTURE_CONSUMPTION, consumptionRules()),
    documents.useRules(MANUFACTURE_ENTRY, entryRules()),
    useStockGlComposer(MANUFACTURE_TRANSFER, transferComposer()),
    useStockGlComposer(MANUFACTURE_CONSUMPTION, issueToCostComposer()),
    useStockGlComposer(MANUFACTURE_ENTRY, entryComposer()),
    registerStockVoucherType(posting, stock, {
      type: MANUFACTURE_TRANSFER,
      load: transferVoucher,
      after: settle(
        MANUFACTURE_TRANSFER,
        TRANSFER_COLLECTION,
        afterTransferStep,
      ),
    }),
    registerStockVoucherType(posting, stock, {
      type: MANUFACTURE_CONSUMPTION,
      load: consumptionVoucher,
      after: settle(
        MANUFACTURE_CONSUMPTION,
        'manufactureConsumptions',
        afterConsumptionStep,
      ),
    }),
    registerStockVoucherType(posting, stock, {
      type: MANUFACTURE_ENTRY,
      load: entryVoucher,
      // A costing the period has is cancelled first (dot-6-gia-thanh-ky.md, "Nối sau commit", 3).
      beforeCancel: (tx, id) => assertNotCosted(tx, 'manufacture_entries', id),
      after: settle(MANUFACTURE_ENTRY, ENTRY_COLLECTION, afterEntryStep),
    }),
  );
  return releases;
}

/**
 * The account the material's value goes to when the workshop uses it (san-xuat.md 5.1, 5.2): TT99 chi phí nguyên vật liệu trực tiếp
 * (621), TT133 chi phí sản xuất kinh doanh dở dang (154). The finished good comes in against 154. A chart without the account leaves the
 * row to the company's stock adjustment account, which the books then show as the gap to set up.
 */
async function costAccount(
  tx: DatabaseConnection,
  outgoing: boolean,
): Promise<string | null> {
  const { company } = await readStockContext(tx);
  const number = outgoing && company.framework === 'tt99' ? '621' : '154';
  return accountIdOfNumber(tx, number);
}

/** A paper that only takes material out for the workshop to use. */
export function issueToCostComposer(): StockGlComposer {
  return {
    counterAccount: (tx, _voucher, row: SleRow) =>
      costAccount(tx, row.actualQty < 0),
  };
}

/**
 * The entry of finished goods: the material goes out against 621 (TT99) or 154 (TT133); the finished good comes in against 154 for what the
 * material came to, and the operating cost and each additional cost against the account of that cost (`operating-cost.ts`: ERPNext's
 * additional cost credits its expense account, bom/services/operations_cost.py:16). The parts add up to the value of the finished good, so
 * the stock and the books carry the same figure.
 */
export function entryComposer(): StockGlComposer {
  return {
    counterAccount: (tx, _voucher, row: SleRow) =>
      costAccount(tx, row.actualQty < 0),
    async counterParts(tx, voucher, row: SleRow, amount) {
      if (row.actualQty <= 0 || !amount) return null;
      const head = await tx.query
        .selectFrom(ENTRY_COLLECTION)
        .select(['workOrderId', 'operatingCost'])
        .where('id', '=', voucher.id)
        .executeTakeFirst<Row>();
      if (!head) return null;
      const order = await readOrder(tx, text(head.workOrderId));
      const costs = await rowsOf(tx, ENTRY_COSTS_COLLECTION, voucher.id);
      const parts = await entryCostParts(tx, order, {
        operating: numberOf(head.operatingCost),
        costs,
      });
      const base = await costAccount(tx, false);
      if (!parts.length || !base) return null;
      const byAccount = new Map<string, number>();
      for (const part of parts)
        byAccount.set(
          part.account,
          roundTo((byAccount.get(part.account) ?? 0) + part.amount, 9),
        );
      const cost = [...byAccount.values()].reduce((all, value) => all + value, 0);
      const rest = roundTo(amount - cost, 9);
      // What is left after the costs is what the material came to (and the consumption papers): the 154 the entry credited before.
      byAccount.set(base, roundTo((byAccount.get(base) ?? 0) + rest, 9));
      return [...byAccount].map(([account, value]) => ({
        account,
        amount: value,
        costCenter: null,
      }));
    },
  };
}

/**
 * A transfer between warehouses: when both warehouses keep the same stock account nothing is booked; when they differ the receiving
 * warehouse's account faces the issuing one's (the same way as a stock entry of a transfer).
 */
export function transferComposer(): StockGlComposer {
  return {
    async counterAccount(tx, voucher, row: SleRow) {
      const line = await tx.query
        .selectFrom(TRANSFER_ITEMS_COLLECTION)
        .select(['itemId', 'targetWarehouseId'])
        .where('id', '=', String(row.voucherDetailNo))
        .executeTakeFirst<Row>();
      const own = text(line?.targetWarehouseId);
      if (!line || !own) return null;
      const context = await readStockContext(tx);
      const accounts = new InventoryAccounts(await tx.client<Knex>(), context);
      void voucher;
      return accounts.of(String(line.itemId), own);
    },
  };
}
