import type { LineRules, Rule } from '../../catalogs/conditions.js';

/**
 * The depreciation book rows (asset_finance_book.json), one table at two places: the rows of an asset category (what a new card takes)
 * and the rows of a card. ERPNext's field conditions, as data:
 * - `rate_of_depreciation` shows and is required only for "Written Down Value" (`writtenDownValue`);
 * - `shift_based` shows only for "Straight Line";
 * - the card's `expected_value_after_useful_life` shows only on a card (`parent.doctype == 'Asset'`), and so is
 *   `depreciation_start_date` required there only;
 * - the read-only figures (`value_after_depreciation`, `value_adjustment_amount`, `total_number_of_booked_depreciations`) are the
 *   books' own, shown read only once they hold something.
 */
const WRITTEN_DOWN: Rule = {
  field: 'depreciationMethod',
  oneOf: ['writtenDownValue'],
};
const STRAIGHT: Rule = { field: 'depreciationMethod', oneOf: ['straightLine'] };

/** The rules of the card's rows. */
export const CARD_BOOK_RULES: LineRules = {
  depends: {
    rateOfDepreciation: WRITTEN_DOWN,
    shiftBased: STRAIGHT,
    valueAdjustmentAmount: { field: 'valueAdjustmentAmount', filled: true },
    totalNumberOfBookedDepreciations: {
      field: 'totalNumberOfBookedDepreciations',
      filled: true,
    },
    increaseInAssetLife: { field: 'increaseInAssetLife', filled: true },
  },
  // `mandatory_depends_on: parent.doctype == 'Asset'`: always on a card. The server fills it from the date the card is ready
  // when it is left empty (asset.py), so the form does not stop a draft for it.
  mandatory: { rateOfDepreciation: WRITTEN_DOWN },
  expected: { depreciationStartDate: {} },
  readOnly: {
    valueAfterDepreciation: {},
    valueAdjustmentAmount: {},
    totalNumberOfBookedDepreciations: {},
    increaseInAssetLife: {},
  },
};

/** The rules of the category's rows (no expected value, no read-only figures). */
export const CATEGORY_BOOK_RULES: LineRules = {
  depends: {
    rateOfDepreciation: WRITTEN_DOWN,
    shiftBased: STRAIGHT,
  },
  mandatory: { rateOfDepreciation: WRITTEN_DOWN },
};

/** The table's rules in the shape a catalog's configuration keeps. */
export const CATEGORY_LINE_RULES: Readonly<Record<string, LineRules>> = {
  financeBooks: CATEGORY_BOOK_RULES,
  accounts: {
    mandatory: { fixedAssetAccount: {} },
  },
};
