/** Đơn mua hàng và Phiếu nhận hàng: hai loại chứng từ và chỗ đặt trang (server: server/purchasing/documents.ts). */
export const ORDER_KEY = 'purchaseOrder';
export const RECEIPT_KEY = 'purchaseReceipt';

export const ORDER_PATH = '/purchasing/purchase-orders';
export const RECEIPT_PATH = '/purchasing/purchase-receipts';

/** Mở phiếu nhận từ một đơn: `?order=<id>`. */
export const FROM_ORDER_PARAM = 'order';
