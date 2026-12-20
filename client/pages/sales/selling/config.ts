/** Báo giá và Đơn bán hàng: hai loại chứng từ và chỗ đặt trang (server: server/sales/documents.ts). */
export const QUOTATION_KEY = 'quotation';
export const ORDER_KEY = 'salesOrder';
export const DELIVERY_KEY = 'deliveryNote';

export const QUOTATION_PATH = '/sales/quotations';
export const ORDER_PATH = '/sales/orders';
export const DELIVERY_PATH = '/sales/delivery-notes';

/** Lập phiếu giao từ một đơn bán: `/sales/delivery-notes/new?source=salesOrder:<id>` (the drawer's "Tạo ▾"). */
export const FROM_ORDER_PARAM = 'source';

/** Lập đơn từ một báo giá: `/sales/orders/new?quotation=<id>`. */
export const FROM_QUOTATION_PARAM = 'quotation';

/** The reasons a quotation is lost for (server/sales/commands.ts `LOST_REASONS`). */
export const LOST_REASONS = [
  'priceHigher',
  'slowDelivery',
  'noStock',
  'projectStopped',
  'other',
] as const;
