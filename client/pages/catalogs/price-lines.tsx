import { PRICE_SPEC, linesFor } from './line-specs.js';

/**
 * The price lines of a price list (docs/design/catalogs.md, "Bảng dòng giá"): the shared line editor with the price list's
 * columns, its search over ten lines or more, Enter down the prices, and "Thêm nhiều mặt hàng…".
 */
export const PriceLinesEditor = linesFor('priceList', PRICE_SPEC);
