import type { BooksSwitch } from '../features/books.js';
import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { DocumentRules } from '../documents/rules.js';
import type { DocumentType } from '../documents/registry.js';
import type { ProcessEngine } from '../process/engine.js';
import {
  assetStatusOf,
  depreciationRate,
  isRateEntered,
  lastDayOfMonth,
  type AssetFigures,
  type RateInput,
} from './asset-math.js';
import {
  ASSET_COLLECTION,
  ASSET_FINANCE_BOOKS,
  ASSET_FINANCE_BOOKS_COLLECTION,
  ASSET_MOVEMENT,
  ASSET_MOVEMENT_COLLECTION,
  ASSET_CATEGORY_ACCOUNTS_COLLECTION,
  ASSET_CATEGORY_COLLECTION,
  ASSET_CATEGORY_FINANCE_BOOKS_COLLECTION,
  financeBookFields,
  type AssetStatus,
} from './asset-types.js';
import { linkCardToPurchaseRow } from './asset-purchase-link.js';
import {
  activateSchedules,
  cancelSchedules,
  syncDraftSchedules,
} from './asset-schedule.js';
import {
  ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION,
  ASSET_CAPITALIZATION_COLLECTION,
  ASSET_REPAIR_COLLECTION,
  ASSET_VALUE_ADJUSTMENT_COLLECTION,
} from './asset-adjust-names.js';
import { companyToday } from './company-today.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import {
  JOURNAL_COLLECTION,
  JOURNAL_LINES_COLLECTION,
} from './journal-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, flag, text } from './records.js';

type Row = Record<string, unknown>;

/** The columns of a finance book row that a write may carry (the rest of a stored row is the table's own). */
const BOOK_FIELDS = Object.keys(financeBookFields());

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

const bookRow = (row: Row): Row => {
  const clean: Row = {};
  for (const name of BOOK_FIELDS)
    if (row[name] !== undefined) clean[name] = row[name];
  return clean;
};

/** The finance book rows of a card or of a category, in order, as the write would send them. */
async function storedRows(
  tx: DatabaseConnection,
  table: string,
  id: string,
): Promise<Row[]> {
  const rows = await tx.query
    .selectFrom(table)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  return rows.map(bookRow).map((row) => ({
    ...row,
    depreciationStartDate: dateText(row.depreciationStartDate),
  }));
}

export interface AssetItem {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly itemType: string | null;
  readonly isFixedAsset: boolean;
  readonly assetCategory: string | null;
}

export async function readAssetItem(
  tx: DatabaseConnection,
  id: string,
): Promise<AssetItem | undefined> {
  const row = await tx.query
    .selectFrom('items')
    .select([
      'id',
      'name',
      'active',
      'itemType',
      'isFixedAsset',
      'assetCategory',
    ])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return row
    ? {
        id: String(row.id),
        name: String(row.name),
        active: flag(row.active),
        itemType: text(row.itemType),
        isFixedAsset: flag(row.isFixedAsset),
        assetCategory: text(row.assetCategory),
      }
    : undefined;
}

export interface CategoryDetails {
  readonly id: string;
  readonly nonDepreciableCategory: boolean;
  readonly enableCwipAccounting: boolean;
  readonly accounts: Row | undefined;
  readonly financeBooks: Row[];
}

export async function readCategory(
  tx: DatabaseConnection,
  id: string,
): Promise<CategoryDetails | undefined> {
  const row = await tx.query
    .selectFrom(ASSET_CATEGORY_COLLECTION)
    .select(['id', 'nonDepreciableCategory', 'enableCwipAccounting'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!row) return undefined;
  return {
    id,
    nonDepreciableCategory: flag(row.nonDepreciableCategory),
    enableCwipAccounting: flag(row.enableCwipAccounting),
    accounts: await tx.query
      .selectFrom(ASSET_CATEGORY_ACCOUNTS_COLLECTION)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .executeTakeFirst<Row>(),
    financeBooks: await storedRows(
      tx,
      ASSET_CATEGORY_FINANCE_BOOKS_COLLECTION,
      id,
    ),
  };
}

/**
 * `get_item_details` (asset.py:1281): the rows a new card takes from its category: the book, the method, the count, the frequency,
 * the proportions, and the salvage value as the percentage of the purchase amount. The start date is the category's, or today.
 */
export function defaultBooks(
  category: CategoryDetails,
  netPurchaseAmount: number,
  today: string,
): Row[] {
  return category.financeBooks.map((book) => ({
    financeBook: text(book.financeBook),
    depreciationMethod: book.depreciationMethod,
    totalNumberOfDepreciations: book.totalNumberOfDepreciations,
    frequencyOfDepreciation: book.frequencyOfDepreciation,
    dailyProrataBased: flag(book.dailyProrataBased),
    shiftBased: flag(book.shiftBased),
    salvageValuePercentage: numberOf(book.salvageValuePercentage),
    expectedValueAfterUsefulLife:
      netPurchaseAmount * (numberOf(book.salvageValuePercentage) / 100),
    depreciationStartDate: dateText(book.depreciationStartDate) ?? today,
    rateOfDepreciation: numberOf(book.rateOfDepreciation),
  }));
}

/** `get_depreciation_accounts` (depreciation.py:783): the accounts a depreciating card needs, from its category and the company. */
async function checkDepreciationAccounts(
  tx: DatabaseConnection,
  category: CategoryDetails,
): Promise<void> {
  const row = category.accounts;
  if (!text(row?.fixedAssetAccount))
    refuse(
      'ACCOUNTING_ASSET_CATEGORY_FIXED_ACCOUNT_MISSING',
      `Please set Fixed Asset Account in Asset Category ${category.id}.`,
      'assetCategory',
    );
  if (category.nonDepreciableCategory) return;
  const company = await readCompany(tx);
  if (
    !(
      text(row?.accumulatedDepreciationAccount) ??
      company.accumulatedDepreciationAccount
    ) ||
    !(
      text(row?.depreciationExpenseAccount) ??
      company.depreciationExpenseAccount
    )
  )
    refuse(
      'ACCOUNTING_ASSET_DEPRECIATION_ACCOUNTS_MISSING',
      `Please set Depreciation related Accounts in Asset Category ${category.id} or in the company.`,
      'assetCategory',
    );
}

const dateBefore = (a: string | null, b: string | null): boolean =>
  Boolean(a && b && a < b);

/**
 * The rules of the card, run on every save of a draft (asset.py `validate`, :124, in its order, then `before_save` :142 and the part of
 * `on_update` :207 that needs no schedule: `set_depr_rate_and_value_after_depreciation`, `set_total_booked_depreciations`). They are
 * one hook because they read the finance book rows the write sends, and rewrite them. Not here: the purchase documents of the card
 * (B20-3, so `purchase_amount` is the net amount), the schedule and `validate_expected_value_after_useful_life` (B20-2).
 */
export function assetRules(books?: BooksSwitch): DocumentRules {
  return {
    // on_update (:249) `create_asset_depreciation_schedule`: the draft schedules follow the card on every save of a draft.
    afterUpdate: async (context, change) => {
      if (change.before.status !== 'draft') return;
      await syncDraftSchedules(context.tx, change.id);
    },
    lines: async (context, change) => {
      const { tx } = context;
      if (change.before && change.before.status !== 'draft') return;
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const derived: Row = {};
      const set = (name: string, value: unknown): void => {
        header[name] = value;
        derived[name] = value;
      };
      /** The card of a company without books: every figure is zero and it depreciates nothing. */
      const withoutValue = (): void => {
        set('assetType', null);
        set('calculateDepreciation', false);
        set('isFullyDepreciated', false);
        for (const name of [
          'netPurchaseAmount',
          'purchaseAmount',
          'additionalAssetCost',
          'totalAssetCost',
          'valueAfterDepreciation',
          'openingAccumulatedDepreciation',
          'openingNumberOfBookedDepreciations',
        ])
          set(name, 0);
        set('assetQuantity', 1);
        set('assetStatus', 'draft');
        Object.assign(change.values, derived);
        change.replaceLines(ASSET_FINANCE_BOOKS, []);
      };
      const company = await readCompany(tx);
      const precision = precisionOf(company.defaultCurrency);
      const today = companyToday();
      const picture = text(header.image);
      if (
        picture &&
        !/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/u.test(
          picture,
        )
      )
        refuse(
          'ACCOUNTING_ASSET_IMAGE_INVALID',
          'The picture is a PNG, JPEG, WebP or GIF image.',
          'image',
        );
      const type = text(header.assetType);
      const composite = type === 'compositeAsset';
      const component = type === 'compositeComponent';
      const existing = type === 'existingAsset';

      // validate_item (:372): a fixed-asset item that is not kept in stock, in use. Its category is the card's (fetch_from).
      const itemId = text(header.itemCode);
      // Without the books a card may be a machine with a name of its own (owner, 2026-12-22): no item, no category to check.
      if (!itemId && (await books?.booksOff(tx))) {
        set('itemName', null);
        withoutValue();
        return;
      }
      const item = itemId ? await readAssetItem(tx, itemId) : undefined;
      if (!item)
        return refuse(
          'ACCOUNTING_ASSET_ITEM_MISSING',
          `Item ${itemId ?? ''} does not exist.`,
          'itemCode',
        );
      if (!item.active)
        refuse(
          'ACCOUNTING_ASSET_ITEM_DISABLED',
          `Item ${item.name} has been disabled.`,
          'itemCode',
        );
      if (!item.isFixedAsset)
        refuse(
          'ACCOUNTING_ASSET_ITEM_NOT_FIXED',
          `Item ${item.name} must be a Fixed Asset Item.`,
          'itemCode',
        );
      if (item.itemType === 'goods')
        refuse(
          'ACCOUNTING_ASSET_ITEM_STOCK',
          `Item ${item.name} must be a non-stock item.`,
          'itemCode',
        );
      const itemChanged = !change.before || change.before.itemCode !== itemId;
      set('itemName', item.name);
      if (itemChanged || !text(header.assetName)) set('assetName', item.name);
      set('assetCategory', item.assetCategory);
      const categoryId = item.assetCategory;
      // Kế toán off (docs/design/tai-san-khong-ke-toan.md, 6): the card is a record of the equipment, with no value and no
      // depreciation. Every figure is zero, the books' rows are empty and none of the accounting checks below applies.
      if (await books?.booksOff(tx)) {
        withoutValue();
        return;
      }
      const category = categoryId
        ? await readCategory(tx, categoryId)
        : undefined;
      if (!category)
        return refuse(
          'ACCOUNTING_ASSET_CATEGORY_MISSING',
          `Item ${item.name} has no asset category.`,
          'itemCode',
        );
      if (!text(header.defaultFinanceBook) && company.defaultFinanceBook)
        set('defaultFinanceBook', company.defaultFinanceBook);
      if (header.assetQuantity === null || header.assetQuantity === undefined)
        set('assetQuantity', 1);
      if (
        header.additionalAssetCost === null ||
        header.additionalAssetCost === undefined
      )
        set('additionalAssetCost', 0);

      const calculate = flag(header.calculateDepreciation);
      let rows: Row[] =
        change.lines?.[ASSET_FINANCE_BOOKS]?.map(bookRow) ??
        (change.id
          ? await storedRows(tx, ASSET_FINANCE_BOOKS_COLLECTION, change.id)
          : []);

      // validate_category (:461): no depreciation for a non-depreciable category; the accounts the depreciation needs.
      if (calculate) {
        if (category.nonDepreciableCategory)
          refuse(
            'ACCOUNTING_ASSET_NON_DEPRECIABLE',
            'This asset category is marked as non-depreciable. Please disable depreciation calculation or choose a different category.',
            'calculateDepreciation',
          );
        await checkDepreciationAccounts(tx, category);
      }

      // validate_precision (:475).
      let net = roundTo(numberOf(header.netPurchaseAmount), precision);
      if (numberOf(header.netPurchaseAmount)) set('netPurchaseAmount', net);
      let opening = roundTo(
        numberOf(header.openingAccumulatedDepreciation),
        precision,
      );
      if (numberOf(header.openingAccumulatedDepreciation))
        set('openingAccumulatedDepreciation', opening);

      // set_purchase_doc_row_item (:542): with no purchase document the purchase amount is the net amount.
      if (!existing && !composite && !text(header.purchaseInvoice))
        set('purchaseAmount', net);

      // set_missing_values (:411) with the form's `get_item_details` (:1281): a card with no rows takes its category's. ERPNext runs this
      // after validate_asset_values and leaves the fill to the form; erp2 has no such form step on the server, so it comes first.
      if (!rows.length) rows = defaultBooks(category, net, today);

      // validate_asset_values (:484).
      if (!net && !composite)
        refuse(
          'ACCOUNTING_ASSET_NET_AMOUNT_REQUIRED',
          'Net Purchase Amount is mandatory.',
          'netPurchaseAmount',
        );
      const invoiceId = text(header.purchaseInvoice);
      if (
        category.enableCwipAccounting &&
        !existing &&
        !composite &&
        !invoiceId
      )
        refuse(
          'ACCOUNTING_ASSET_PURCHASE_DOCUMENT_REQUIRED',
          `Please create purchase receipt or purchase invoice for the item ${item.name}.`,
          'itemCode',
        );
      // validate_asset_values / validate_purchase_document: an existing asset names no purchase document; a card made from one names a
      // submitted invoice of the company.
      if (existing && invoiceId)
        refuse(
          'ACCOUNTING_ASSET_PURCHASE_EXISTING',
          'An existing asset cannot be linked to a purchase invoice.',
          'purchaseInvoice',
        );
      if (invoiceId) {
        const invoice = await tx.query
          .selectFrom('purchaseInvoices')
          .select(['status', 'isReturn'])
          .where('id', '=', invoiceId)
          .executeTakeFirst<Row>();
        if (!invoice || invoice.status !== 'approved')
          refuse(
            'ACCOUNTING_ASSET_PURCHASE_DOCUMENT_DRAFT',
            `Purchase Invoice ${invoiceId} must be submitted.`,
            'purchaseInvoice',
          );
      }
      // set_purchase_doc_row_item (asset.py:297): a card that names the invoice is tied to the row of its item. A composite card has none.
      if (invoiceId && !composite) {
        const linkedRow = await linkCardToPurchaseRow({
          tx,
          invoiceId,
          itemId: String(itemId),
          cardId: change.id ?? null,
          isNew: !change.before,
          quantity: Number(header.assetQuantity) || 1,
          netAmount: net,
          precision,
          chosenRow: text(header.purchaseInvoiceItem),
          isSplit: !!text(header.splitFrom),
        });
        set('purchaseInvoiceItem', linkedRow.row);
        if (!existing) set('purchaseAmount', linkedRow.purchaseAmount);
      }
      const available = dateText(header.availableForUseDate);
      // `validate_in_use_date` is `on_submit` in ERPNext (asset.py:261, :414) and `mandatory_depends_on` is a form rule the server
      // does not enforce: a draft that does not depreciate (the card a purchase invoice makes has no such date, `ignore_mandatory`)
      // is saved without it and the approval asks for it. The depreciation schedule of a draft is worked from the date, so a
      // card that calculates depreciation needs it to be saved.
      if (calculate && !available && !composite && !component)
        refuse(
          'ACCOUNTING_ASSET_AVAILABLE_DATE_REQUIRED',
          'Available for use date is required.',
          'availableForUseDate',
        );
      if (calculate) {
        if (!rows.length)
          refuse(
            'ACCOUNTING_ASSET_FINANCE_BOOKS_REQUIRED',
            'Enter depreciation details.',
            'lines.financeBooks',
          );
        if (flag(header.isFullyDepreciated))
          refuse(
            'ACCOUNTING_ASSET_FULLY_DEPRECIATED_CALC',
            'Depreciation cannot be calculated for fully depreciated assets.',
            'isFullyDepreciated',
          );
        if (!existing && dateBefore(available, dateText(header.purchaseDate)))
          refuse(
            'ACCOUNTING_ASSET_AVAILABLE_BEFORE_PURCHASE',
            'Available-for-use Date should be after purchase date.',
            'availableForUseDate',
          );
      }

      // validate_opening_accumulated_depreciation (:529).
      if (!existing) {
        opening = 0;
        set('openingAccumulatedDepreciation', 0);
        set('openingNumberOfBookedDepreciations', 0);
      } else if (!calculate && opening > net)
        refuse(
          'ACCOUNTING_ASSET_OPENING_DEPRECIATION',
          `Opening Accumulated Depreciation must be less than or equal to ${net}.`,
          'openingAccumulatedDepreciation',
        );
      let openingBooked = Math.trunc(
        numberOf(header.openingNumberOfBookedDepreciations),
      );

      // validate_cost_center (:395): a leaf cost centre, or the company's depreciation cost centre.
      const costCenter = text(header.costCenter);
      if (costCenter) {
        const center = await tx.query
          .selectFrom('costCenters')
          .select(['id', 'name', 'isGroup'])
          .where('id', '=', costCenter)
          .executeTakeFirst<Row>();
        if (center && flag(center.isGroup))
          refuse(
            'ACCOUNTING_ASSET_COST_CENTER_GROUP',
            `Cost Center ${String(center.name)} is a group cost center and group cost centers cannot be used in transactions.`,
            'costCenter',
          );
      } else if (!company.depreciationCostCenter)
        refuse(
          'ACCOUNTING_ASSET_COST_CENTER_MISSING',
          'Please set a Cost Center for the Asset or set an Asset Depreciation Cost Center for the company.',
          'costCenter',
        );

      // validate_gross_and_purchase_amount (:586): the net amount is that of one asset.
      if (!existing && net && net !== numberOf(header.purchaseAmount))
        refuse(
          'ACCOUNTING_ASSET_NET_AMOUNT_PURCHASE',
          'Net Purchase Amount should be equal to purchase amount of one single Asset. Please do not book expense of multiple assets against one single Asset.',
          'netPurchaseAmount',
        );

      // validate_finance_books (:438): several rows need distinct, named books.
      if (calculate && rows.length !== 1) {
        const seen = new Set<string>();
        for (const [index, row] of rows.entries()) {
          const book = text(row.financeBook);
          if (book && seen.has(book))
            refuse(
              'ACCOUNTING_ASSET_FINANCE_BOOK_DUPLICATE',
              `Row #${index + 1}: Please use a different Finance Book.`,
              `lines.financeBooks.${index}.financeBook`,
            );
          if (!book)
            refuse(
              'ACCOUNTING_ASSET_FINANCE_BOOK_EMPTY',
              `Row #${index + 1}: Finance Book should not be empty since you're using multiple.`,
              `lines.financeBooks.${index}.financeBook`,
            );
          seen.add(book!);
        }
      }
      if (calculate) set('isFullyDepreciated', false);

      // on_update: set_depr_rate_and_value_after_depreciation (:207). A split card keeps what it was given.
      if (!text(header.splitFrom)) {
        const valueAfter = roundTo(
          net - opening + numberOf(header.additionalAssetCost),
          precision,
        );
        set('valueAfterDepreciation', valueAfter);
        if (calculate) {
          const figures: AssetFigures = {
            netPurchaseAmount: net,
            openingAccumulatedDepreciation: opening,
            openingNumberOfBookedDepreciations: openingBooked,
          };
          rows = rows.map((row, index) =>
            normalizeBook(row, index, {
              figures,
              header,
              net,
              existing,
              available,
              purchaseDate: dateText(header.purchaseDate),
              valueAfter,
              precision,
              openingBooked: (value: number) => {
                openingBooked = value;
              },
              opening,
            }),
          );
          // validate_opening_depreciation_values may have zeroed the opening count.
          set('openingNumberOfBookedDepreciations', openingBooked);
        }
        // Not calculating: the rows stay as the card has them or took them from the category (set_missing_values, :432); only a card
        // that depreciates has its rows worked on (validate_finance_books, :439).
      }
      // set_total_booked_depreciations (:641): the opening count (no schedule yet).
      rows = rows.map((row) => ({
        ...row,
        totalNumberOfBookedDepreciations: openingBooked,
      }));

      // before_save (:142): the total cost and the status (a draft is `draft`, a composite one under construction `workInProgress`).
      net = numberOf(header.netPurchaseAmount);
      set(
        'totalAssetCost',
        roundTo(net + numberOf(header.additionalAssetCost), precision),
      );
      set(
        'assetStatus',
        assetStatusOf({
          docstatus: 0,
          assetType: type,
          journalEntryForScrap: text(header.journalEntryForScrap),
          sold: false,
          calculateDepreciation: calculate,
          isFullyDepreciated: flag(header.isFullyDepreciated),
          netPurchaseAmount: net,
          valueAfterDepreciation: numberOf(header.valueAfterDepreciation),
          book: null,
        }),
      );
      Object.assign(change.values, derived);
      change.replaceLines(ASSET_FINANCE_BOOKS, rows);
    },
  };
}

interface BookContext {
  readonly figures: AssetFigures;
  readonly header: Row;
  readonly net: number;
  readonly existing: boolean;
  readonly available: string | null;
  readonly purchaseDate: string | null;
  readonly valueAfter: number;
  readonly precision: number;
  readonly opening: number;
  readonly openingBooked: (value: number) => void;
}

/**
 * `set_depreciation_rate` and `validate_asset_finance_books` (asset.py:665, :660) for one row: the salvage value, the start date, the
 * count and the frequency, the rate of the declining methods, and for a card that already exists the opening depreciation. The row
 * takes the value after depreciation of the card.
 */
function normalizeBook(row: Row, index: number, context: BookContext): Row {
  const line = `lines.financeBooks.${index}`;
  const number = index + 1;
  const result: Row = { ...row };
  const expected = roundTo(
    numberOf(row.expectedValueAfterUsefulLife),
    context.precision,
  );
  result.expectedValueAfterUsefulLife = expected;
  if (expected < 0)
    refuse(
      'ACCOUNTING_ASSET_BOOK_SALVAGE_NEGATIVE',
      `Row ${number}: Expected Value After Useful Life cannot be negative.`,
      `${line}.expectedValueAfterUsefulLife`,
    );
  if (expected >= context.net)
    refuse(
      'ACCOUNTING_ASSET_BOOK_SALVAGE_TOO_HIGH',
      `Row ${number}: Expected Value After Useful Life must be less than Net Purchase Amount.`,
      `${line}.expectedValueAfterUsefulLife`,
    );
  let start = dateText(row.depreciationStartDate);
  if (!start) {
    if (!context.available)
      refuse(
        'ACCOUNTING_ASSET_AVAILABLE_DATE_REQUIRED',
        'Available for use date is required.',
        'availableForUseDate',
      );
    start = lastDayOfMonth(context.available!);
  }
  result.depreciationStartDate = start;
  // validate_depreciation_start_date (:736)
  if (dateBefore(start, context.purchaseDate))
    refuse(
      'ACCOUNTING_ASSET_BOOK_START_BEFORE_PURCHASE',
      `Row #${number}: Next Depreciation Date cannot be before Purchase Date.`,
      `${line}.depreciationStartDate`,
    );
  if (dateBefore(start, context.available))
    refuse(
      'ACCOUNTING_ASSET_BOOK_START_BEFORE_AVAILABLE',
      `Row #${number}: Next Depreciation Date cannot be before Available-for-use Date.`,
      `${line}.depreciationStartDate`,
    );
  // validate_total_number_of_depreciations_and_frequency (:727)
  if (!(numberOf(row.totalNumberOfDepreciations) > 0))
    refuse(
      'ACCOUNTING_ASSET_BOOK_COUNT',
      `Row #${number}: Total Number of Depreciations must be greater than zero.`,
      `${line}.totalNumberOfDepreciations`,
    );
  if (!(numberOf(row.frequencyOfDepreciation) > 0))
    refuse(
      'ACCOUNTING_ASSET_BOOK_FREQUENCY',
      `Row #${number}: Frequency of Depreciation must be greater than zero.`,
      `${line}.frequencyOfDepreciation`,
    );
  // validate_written_down_value_rate (:686)
  if (
    row.depreciationMethod === 'writtenDownValue' &&
    !numberOf(row.rateOfDepreciation) &&
    !expected
  )
    refuse(
      'ACCOUNTING_ASSET_BOOK_WDV_RATE',
      `Row #${number}: Set a Rate of Depreciation or an Expected Value After Useful Life for the Written Down Value method.`,
      `${line}.rateOfDepreciation`,
    );
  // validate_opening_depreciation_values (:698): a card that already exists carries what was depreciated before.
  if (context.existing) {
    const depreciable = roundTo(context.net - expected, context.precision);
    if (context.opening > depreciable)
      refuse(
        'ACCOUNTING_ASSET_BOOK_OPENING',
        `Row #${number}: Opening Accumulated Depreciation must be less than or equal to ${depreciable}.`,
        'openingAccumulatedDepreciation',
      );
    let booked = Math.trunc(
      numberOf(context.header.openingNumberOfBookedDepreciations),
    );
    if (context.opening) {
      if (!booked)
        refuse(
          'ACCOUNTING_ASSET_OPENING_COUNT_REQUIRED',
          'Please set opening number of booked depreciations.',
          'openingNumberOfBookedDepreciations',
        );
    } else booked = 0;
    context.openingBooked(booked);
    if (numberOf(row.totalNumberOfDepreciations) <= booked)
      refuse(
        'ACCOUNTING_ASSET_BOOK_OPENING_COUNT',
        `Row #${number}: Total Number of Depreciations cannot be less than or equal to Opening Number of Booked Depreciations.`,
        `${line}.totalNumberOfDepreciations`,
      );
  }
  // set_depreciation_rate (:647): `is_rate_of_depreciation_entered`, then the rate of the declining methods.
  const input: RateInput = {
    depreciationMethod: text(row.depreciationMethod),
    expectedValueAfterUsefulLife: expected,
    totalNumberOfDepreciations: numberOf(row.totalNumberOfDepreciations),
    frequencyOfDepreciation: numberOf(row.frequencyOfDepreciation),
    rateOfDepreciation: numberOf(row.rateOfDepreciation),
    valueAfterDepreciation: numberOf(row.valueAfterDepreciation),
    totalNumberOfBookedDepreciations: numberOf(
      row.totalNumberOfBookedDepreciations,
    ),
    increaseInAssetLife: numberOf(row.increaseInAssetLife),
  };
  result.isRateOfDepreciationEntered = isRateEntered(input, context.figures);
  result.rateOfDepreciation = depreciationRate(input, context.figures, true);
  result.valueAfterDepreciation = context.valueAfter;
  return result;
}

// ------------------------------------------------------------------------------------------------------------------------ steps

export interface AssetStepDeps {
  readonly engine: () => ProcessEngine;
  readonly documents: () => DocumentService;
  readonly movementType: () => DocumentType;
  /** The journal entry type, whose depreciation entries a cancelled card cancels. */
  readonly journalType: () => DocumentType;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly log: (message: string, error: unknown) => void;
  /** The capitalisation type, whose approved documents of the card a cancelled card cancels (B20-4). */
  readonly capitalizationType?: () => DocumentType;
}

/**
 * What the approval and the cancellation of a card do (asset.py `before_submit`, `on_submit` :260, `on_cancel` :275):
 *
 * - Approved: a composite card needs a capitalisation first (there is none until B20-4: the same refusal as ERPNext's without one);
 *   the in-use date (`validate_in_use_date`); the status of an approved card; and, after the commit, the Receipt movement that
 *   records the first location and custodian (`make_asset_movement`, :619).
 * - Cancelled: the card must be `Submitted`, `Partially Depreciated` or `Fully Depreciated` (`validate_cancellation`, :794); its
 *   approved movements are cancelled (`cancel_movement_entries`, which puts the location and custodian back to what the remaining
 *   movements say); the status is `Cancelled`.
 */
export function assetOnStep(deps: AssetStepDeps) {
  return async (
    tx: DatabaseConnection,
    step: {
      readonly id: string;
      readonly to: string;
      readonly actorId: string;
    },
  ): Promise<void> => {
    if (step.to === 'approved') return approve(deps, tx, step);
    if (step.to === 'cancelled') return cancel(deps, tx, step);
  };
}

async function approve(
  deps: AssetStepDeps,
  tx: DatabaseConnection,
  step: { readonly id: string; readonly actorId: string },
): Promise<void> {
  const row = await tx.query
    .selectFrom(ASSET_COLLECTION)
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!row) return;
  const books = await storedRows(tx, ASSET_FINANCE_BOOKS_COLLECTION, step.id);
  const type = text(row.assetType);
  // before_submit (:253)
  if (type === 'compositeAsset') {
    const capitalized = await tx.query
      .selectFrom('assetCapitalizations')
      .select(['id'])
      .where('targetAsset', '=', step.id)
      .where('status', '=', 'approved')
      .executeTakeFirst<Row>();
    if (!capitalized)
      refuse(
        'ACCOUNTING_ASSET_CAPITALIZE_FIRST',
        'Please capitalize this asset before submitting.',
        'assetType',
      );
  }
  // validate_in_use_date (:343)
  const available = dateText(row.availableForUseDate);
  if (!available && type !== 'compositeComponent')
    refuse(
      'ACCOUNTING_ASSET_AVAILABLE_DATE_REQUIRED',
      'Available for use date is required.',
      'availableForUseDate',
    );
  for (const [index, book] of books.entries())
    if (dateBefore(dateText(book.depreciationStartDate), available))
      refuse(
        'ACCOUNTING_ASSET_BOOK_START_BEFORE_AVAILABLE',
        `Depreciation Row ${index + 1}: Depreciation Posting Date cannot be before Available-for-use Date.`,
        `lines.financeBooks.${index}.depreciationStartDate`,
      );
  const calculate = flag(row.calculateDepreciation);
  // The default finance book's row (`get_default_finance_book_idx`), else the first.
  const defaultBook = text(row.defaultFinanceBook);
  const bookRow =
    books.find(
      (book) => text(book.financeBook) === defaultBook && defaultBook,
    ) ?? books[0];
  const status = assetStatusOf({
    docstatus: 1,
    assetType: type,
    journalEntryForScrap: text(row.journalEntryForScrap),
    sold: false,
    calculateDepreciation: calculate,
    isFullyDepreciated: flag(row.isFullyDepreciated),
    netPurchaseAmount: numberOf(row.netPurchaseAmount),
    valueAfterDepreciation: numberOf(row.valueAfterDepreciation),
    book: bookRow
      ? {
          expectedValueAfterUsefulLife: numberOf(
            bookRow.expectedValueAfterUsefulLife,
          ),
          valueAfterDepreciation: numberOf(bookRow.valueAfterDepreciation),
        }
      : null,
  });
  await tx.query
    .updateTable(ASSET_COLLECTION)
    .set({ assetStatus: status })
    .where('id', '=', step.id)
    .execute();
  // on_submit (:260): the draft schedules become the live ones (`make_depreciation_schedule` before, `submit` of each schedule).
  await activateSchedules(tx, step.id);
  // make_asset_movement (:619, called by `on_submit`:262): the first movement is a Receipt dated the purchase date; it sets the location
  // and the custodian. It is made and approved in the card's own transaction, as ERPNext does.
  const caller = deps.callerFor(step.actorId);
  if (!caller) return;
  const documents = deps.documents();
  // A card of today is received now, so that a transfer made right after it is not "earlier"; another day keeps its start.
  const bought = dateText(row.purchaseDate);
  const receivedAt =
    bought === companyToday()
      ? new Date().toISOString()
      : `${bought}T00:00:00.000Z`;
  await documents.join(tx, async () => {
    const created = await documents.create(caller, ASSET_MOVEMENT, {
      values: {
        purpose: 'receipt',
        transactionDate: receivedAt,
      },
      lines: {
        assets: [
          {
            values: {
              asset: step.id,
              assetName: text(row.assetName),
              targetLocation: text(row.location),
              toEmployee: text(row.custodian),
            },
          },
        ],
      },
    });
    await documents.transition(
      caller,
      ASSET_MOVEMENT,
      String(created.id),
      'submit',
    );
  });
}

async function cancel(
  deps: AssetStepDeps,
  tx: DatabaseConnection,
  step: { readonly id: string; readonly actorId: string },
): Promise<void> {
  const row = await tx.query
    .selectFrom(ASSET_COLLECTION)
    .select(['assetStatus'])
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  const status = text(row?.assetStatus) as AssetStatus | null;
  // validate_cancellation (:794)
  if (status === 'outOfOrder' || status === 'inMaintenance')
    refuse(
      'ACCOUNTING_ASSET_CANCEL_MAINTENANCE',
      'There are active maintenance or repairs against the asset. You must complete all of them before cancelling the asset.',
    );
  if (
    status !== 'submitted' &&
    status !== 'partiallyDepreciated' &&
    status !== 'fullyDepreciated'
  )
    refuse(
      'ACCOUNTING_ASSET_CANCEL_STATUS',
      `Asset cannot be cancelled, as it is already ${status ?? ''}.`,
      undefined,
      { status },
    );
  // cancel_movement_entries (:762): every approved movement of the card, each putting the location and custodian back.
  const movements = await tx.query
    .selectFrom(ASSET_MOVEMENT_COLLECTION)
    .innerJoin(
      'assetMovementItems',
      'assetMovementItems.documentId',
      'assetMovements.id',
    )
    .selectAll('assetMovements')
    .where('assetMovementItems.asset', '=', step.id)
    .where('assetMovements.status', '=', 'approved')
    .orderBy('assetMovements.transactionDate', 'desc')
    .execute<Row>();
  const type = deps.movementType();
  const seen = new Set<string>();
  for (const movement of movements) {
    const id = String(movement.id);
    if (seen.has(id)) continue;
    seen.add(id);
    await deps.engine().fire(tx, type, movement, 'cancel', {
      actor: { id: step.actorId, system: true },
      input: { reason: 'The asset was cancelled.' },
    });
  }
  // delete_depreciation_entries (:777): the depreciation entries of the card are cancelled, each giving its row back; then the schedules.
  const entries = await tx.query
    .selectFrom(JOURNAL_COLLECTION)
    .innerJoin(
      JOURNAL_LINES_COLLECTION,
      `${JOURNAL_LINES_COLLECTION}.documentId`,
      `${JOURNAL_COLLECTION}.id`,
    )
    .select([`${JOURNAL_COLLECTION}.id as id`])
    .distinct()
    .where(`${JOURNAL_LINES_COLLECTION}.referenceType`, '=', 'asset')
    .where(`${JOURNAL_LINES_COLLECTION}.referenceName`, '=', step.id)
    .where(`${JOURNAL_COLLECTION}.voucherType`, '=', 'depreciationEntry')
    .where(`${JOURNAL_COLLECTION}.status`, '=', 'approved')
    .execute<{ id: string }>();
  for (const entry of entries) {
    const journal = await tx.query
      .selectFrom(JOURNAL_COLLECTION)
      .selectAll()
      .where('id', '=', entry.id)
      .executeTakeFirst<Row>();
    if (!journal) continue;
    await deps.engine().fire(tx, deps.journalType(), journal, 'cancel', {
      actor: { id: step.actorId, system: true },
      input: { reason: 'The asset was cancelled.' },
    });
  }
  // cancel_asset_depr_schedules (:280), then set_status (:281), both before the capitalisations (:282) as in ERPNext.
  await cancelSchedules(tx, step.id);
  // cancel_capitalization (asset.py:785): the capitalisations of this target card go with it.
  if (deps.capitalizationType) {
    const capitalizations = await tx.query
      .selectFrom('assetCapitalizations')
      .selectAll()
      .where('targetAsset', '=', step.id)
      .where('status', '=', 'approved')
      .execute<Row>();
    for (const capitalization of capitalizations)
      await deps
        .engine()
        .fire(tx, deps.capitalizationType(), capitalization, 'cancel', {
          actor: { id: step.actorId, system: true },
          input: { reason: 'The asset was cancelled.' },
        });
  }
  await tx.query
    .updateTable(ASSET_COLLECTION)
    .set({ assetStatus: 'cancelled', bookedFixedAsset: false })
    .where('id', '=', step.id)
    .execute();
  // `check_no_back_links_exist` (frappe document.py, run after `on_cancel`): a submitted document that still links to the card stops
  // the cancel, and the whole cancel is rolled back. The movements, depreciation entries and capitalisations of this target card were
  // cancelled above (`ignore_linked_doctypes` leaves out the ledger only).
  await refuseWhileLinked(tx, step.id);
}

/** The submitted documents that name a card (asset_value_adjustment, asset_repair, asset_shift_allocation, asset_capitalization_asset_item, journal entry account). */
async function refuseWhileLinked(
  tx: DatabaseConnection,
  assetId: string,
): Promise<void> {
  const linked = async (
    collection: string,
    field = 'asset',
  ): Promise<Row | undefined> =>
    tx.query
      .selectFrom(collection)
      .select(['id', 'number'])
      .where(field, '=', assetId)
      .where('status', '=', 'approved')
      .executeTakeFirst<Row>();
  const found: [string, Row | undefined][] = [
    ['assetValueAdjustment', await linked(ASSET_VALUE_ADJUSTMENT_COLLECTION)],
    ['assetRepair', await linked(ASSET_REPAIR_COLLECTION)],
    ['assetShiftAllocation', await linked('assetShiftAllocations')],
    [
      'assetCapitalization',
      await tx.query
        .selectFrom(ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION)
        .innerJoin(
          ASSET_CAPITALIZATION_COLLECTION,
          `${ASSET_CAPITALIZATION_COLLECTION}.id`,
          `${ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION}.documentId`,
        )
        .select([
          `${ASSET_CAPITALIZATION_COLLECTION}.id as id`,
          `${ASSET_CAPITALIZATION_COLLECTION}.number as number`,
        ])
        .where(
          `${ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION}.asset`,
          '=',
          assetId,
        )
        .where(`${ASSET_CAPITALIZATION_COLLECTION}.status`, '=', 'approved')
        .executeTakeFirst<Row>(),
    ],
    [
      'journalEntry',
      await tx.query
        .selectFrom(JOURNAL_COLLECTION)
        .innerJoin(
          JOURNAL_LINES_COLLECTION,
          `${JOURNAL_LINES_COLLECTION}.documentId`,
          `${JOURNAL_COLLECTION}.id`,
        )
        .select([
          `${JOURNAL_COLLECTION}.id as id`,
          `${JOURNAL_COLLECTION}.number as number`,
        ])
        .where(`${JOURNAL_LINES_COLLECTION}.referenceType`, '=', 'asset')
        .where(`${JOURNAL_LINES_COLLECTION}.referenceName`, '=', assetId)
        .where(`${JOURNAL_COLLECTION}.status`, '=', 'approved')
        .executeTakeFirst<Row>(),
    ],
  ];
  const first = found.find(([, row]) => row);
  if (!first) return;
  const [documentType, row] = first;
  refuse(
    'ACCOUNTING_ASSET_CANCEL_LINKED',
    `Cannot cancel the asset because ${documentType} ${text(row!.number) ?? String(row!.id)} is linked with it.`,
    undefined,
    { documentType, documentId: String(row!.id), number: text(row!.number) },
  );
}
