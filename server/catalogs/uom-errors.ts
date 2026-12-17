/**
 * The refusals of the units of an item (docs/design/mua-hang-fields/dot-0-nen.md, mục 1.3). Every one is a value that is wrong in
 * itself; the client translates `docs.errors.<reason>` with the metadata (`item`, `uom`: names).
 */
export type UomErrorReason =
  | 'UOM_CONVERSION_SAME'
  | 'UOM_CONVERSION_DUPLICATE'
  | 'UOM_CONVERSION_NOT_FOUND'
  | 'ITEM_UOM_NOT_FOUND'
  | 'ITEM_UOM_STOCK'
  | 'ITEM_UOM_DUPLICATE'
  | 'ITEM_UOM_FACTOR'
  | 'ITEM_UOM_FRACTION'
  | 'ITEM_PURCHASE_UOM';
