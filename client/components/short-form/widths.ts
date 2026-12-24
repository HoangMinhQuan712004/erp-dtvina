/**
 * The one table of column widths of the short forms (mb-moi-*, chủ dự án 2026-12-22): a column of the same name is as wide on
 * every form. `DocLines short` reads `width` as it stands (no floors, no growth); the item's name takes what is left.
 * Each is a variable with the wide pane's width as its fallback: under 1500px `short-form.css` sets the compact table
 * (khung-man-that.md).
 */
export const SHORT_INDEX_PX = 40;
export const SHORT_NAME_MIN_PX = 210;
/** The last column: copy and bin; `_ONE` where the lines are not added by hand. */
export const SHORT_ACTIONS_PX = 72;
export const SHORT_ACTIONS_ONE_PX = 48;
/** Under this pane width a line's buttons are one menu. */
export const SHORT_ONE_BUTTON_BELOW_PX = 1180;

export const SHORT_WIDTH = {
  qty: 'var(--col-qty,96px)',
  uom: 'var(--col-uom,86px)',
  rate: 'var(--col-rate,124px)',
  discount: 'var(--col-discount,62px)',
  tax: 'var(--col-tax,138px)',
  amount: 'var(--col-amount,118px)',
  taxAmount: 'var(--col-tax-amount,104px)',
  stockAfter: 'var(--col-stock-after,172px)',
  stock: 'var(--col-stock,110px)',
  lastRate: 'var(--col-last-rate,122px)',
  lot: 'var(--col-lot,188px)',
  own: 'var(--col-own,156px)',
  reason: 'var(--col-reason,156px)',
  note: 'var(--col-note,146px)',
  noteQty: 'var(--col-note-qty,118px)',
  returnThis: 'var(--col-return-this,114px)',
  taken: 'var(--col-taken,92px)',
  shortage: 'var(--col-shortage,124px)',
  reduceThis: 'var(--col-reduce-this,124px)',
  after: 'var(--col-after,104px)',
} as const;
