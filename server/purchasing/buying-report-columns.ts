import type { ReportFilters, ReportKey } from './buying-reports.js';

/**
 * The columns of each report of Mua hàng, by the key a row carries: what the screens and the Excel file show. `price`
 * columns hold `null` for a person without the price group and are left out of their file; `kind` says how a value is
 * written.
 */
export type ColumnKind = 'text' | 'date' | 'qty' | 'money' | 'flag';
export interface ReportColumn {
  readonly key: string;
  readonly kind: ColumnKind;
  readonly price?: boolean;
  readonly label: { 'vi-VN': string; 'en-US': string; 'zh-CN': string };
}

const col = (
  key: string,
  kind: ColumnKind,
  vi: string,
  en: string,
  zh: string,
  price = false,
): ReportColumn => ({
  key,
  kind,
  ...(price ? { price } : {}),
  label: { 'vi-VN': vi, 'en-US': en, 'zh-CN': zh },
});

const NUMBER = col('number', 'text', 'Số chứng từ', 'Number', '单号');
const SUPPLIER = col(
  'supplierName',
  'text',
  'Nhà cung cấp',
  'Supplier',
  '供应商',
);
const ITEM = [
  col('itemCode', 'text', 'Mã hàng', 'Item code', '物料编码'),
  col('itemName', 'text', 'Tên hàng', 'Item name', '物料名称'),
];
const UOM = col('uom', 'text', 'Đơn vị', 'Unit', '单位');
const STORE = col('warehouseName', 'text', 'Kho', 'Warehouse', '仓库');

export const REPORT_COLUMNS: Readonly<
  Record<ReportKey, readonly ReportColumn[]>
> = {
  openOrders: [
    NUMBER,
    SUPPLIER,
    col('date', 'date', 'Ngày đặt', 'Order date', '下单日期'),
    col('scheduleDate', 'date', 'Ngày cần hàng', 'Required by', '需求日期'),
    ...ITEM,
    STORE,
    UOM,
    col('qty', 'qty', 'Số lượng đặt', 'Ordered', '订购数量'),
    col('receivedQty', 'qty', 'Đã nhận', 'Received', '已收货'),
    col('toReceiveQty', 'qty', 'Còn phải nhận', 'To receive', '待收货'),
    col('invoicedQty', 'qty', 'Đã lập hoá đơn', 'Invoiced', '已开票'),
    col('toInvoiceQty', 'qty', 'Còn phải lập hoá đơn', 'To invoice', '待开票'),
    col('daysLate', 'qty', 'Trễ (ngày)', 'Days late', '逾期天数'),
    col(
      'openValue',
      'money',
      'Giá trị còn lại',
      'Open value',
      '剩余金额',
      true,
    ),
  ],
  openRequests: [
    NUMBER,
    col('purpose', 'text', 'Mục đích', 'Purpose', '用途'),
    col('date', 'date', 'Ngày yêu cầu', 'Request date', '申请日期'),
    col('scheduleDate', 'date', 'Ngày cần hàng', 'Required by', '需求日期'),
    ...ITEM,
    STORE,
    UOM,
    col('qty', 'qty', 'Số lượng yêu cầu', 'Requested', '申请数量'),
    col(
      'stockQty',
      'qty',
      'Số lượng theo đơn vị kho',
      'In stock unit',
      '库存单位数量',
    ),
    col('orderedQty', 'qty', 'Đã đặt', 'Ordered', '已下单'),
    col('toOrderQty', 'qty', 'Còn phải đặt', 'To order', '待下单'),
    col('receivedQty', 'qty', 'Đã nhận', 'Received', '已收货'),
    col('toReceiveQty', 'qty', 'Còn phải nhận', 'To receive', '待收货'),
    col('late', 'flag', 'Trễ hạn', 'Late', '逾期'),
  ],
  unbilledReceipts: [
    NUMBER,
    SUPPLIER,
    col('date', 'date', 'Ngày nhận', 'Received on', '收货日期'),
    col('daysWaiting', 'qty', 'Số ngày chờ', 'Days waiting', '等待天数'),
    ...ITEM,
    STORE,
    UOM,
    col('qty', 'qty', 'Số nhận', 'Received', '收货数量'),
    col('returnedQty', 'qty', 'Đã trả', 'Returned', '已退货'),
    col('invoicedQty', 'qty', 'Đã lập hoá đơn', 'Invoiced', '已开票'),
    col(
      'waitingQty',
      'qty',
      'Còn lại chưa có hoá đơn',
      'Not invoiced',
      '未开票数量',
    ),
    col(
      'amount',
      'money',
      'Số tiền tạm tính',
      'Provisional amount',
      '暂估金额',
      true,
    ),
  ],
  itemHistory: [
    ...ITEM,
    col('times', 'qty', 'Số lần mua', 'Times bought', '采购次数'),
    col('lastDate', 'date', 'Mua lần cuối', 'Last bought', '最近采购日'),
    col(
      'lastSupplier',
      'text',
      'Nhà cung cấp lần cuối',
      'Last supplier',
      '最近供应商',
    ),
    col(
      'lastRate',
      'money',
      'Giá lần cuối (đơn vị kho)',
      'Last price (stock unit)',
      '最近单价(库存单位)',
      true,
    ),
    col('changePercent', 'qty', 'Thay đổi %', 'Change %', '变动 %', true),
    col(
      'cheaperSupplier',
      'text',
      'Nơi khác rẻ hơn',
      'Cheaper elsewhere',
      '他处更便宜',
      true,
    ),
    col(
      'cheaperRate',
      'money',
      'Giá nơi rẻ hơn',
      'Cheaper price',
      '更低单价',
      true,
    ),
  ],
  analysis: [
    col('label', 'text', 'Đối tượng', 'Row', '对象'),
    col('documents', 'qty', 'Số chứng từ', 'Documents', '单据数'),
    col('total', 'money', 'Tổng', 'Total', '合计', true),
  ],
  quotationComparison: [
    ...ITEM,
    NUMBER,
    SUPPLIER,
    col('date', 'date', 'Ngày báo giá', 'Quoted on', '报价日期'),
    col('validTill', 'date', 'Hiệu lực đến', 'Valid till', '有效期至'),
    col('deliveryDays', 'qty', 'Số ngày giao', 'Delivery days', '交货天数'),
    UOM,
    col('qty', 'qty', 'Số lượng', 'Quantity', '数量'),
    col('rate', 'money', 'Đơn giá', 'Rate', '单价', true),
    col(
      'rateByStockUnit',
      'money',
      'Đơn giá theo đơn vị kho',
      'Rate per stock unit',
      '库存单位单价',
      true,
    ),
    col('lowest', 'flag', 'Giá thấp nhất', 'Lowest', '最低价', true),
  ],
};

export const REPORT_TITLES: Readonly<Record<ReportKey, ReportColumn['label']>> =
  {
    openOrders: {
      'vi-VN': 'Đơn mua còn thiếu',
      'en-US': 'Open purchase orders',
      'zh-CN': '未完成采购订单',
    },
    openRequests: {
      'vi-VN': 'Yêu cầu còn phải đặt và nhận',
      'en-US': 'Open purchase requests',
      'zh-CN': '未完成采购申请',
    },
    unbilledReceipts: {
      'vi-VN': 'Hàng nhận chưa có hoá đơn',
      'en-US': 'Receipts not yet invoiced',
      'zh-CN': '已收货未开票',
    },
    itemHistory: {
      'vi-VN': 'Lịch sử giá theo mặt hàng',
      'en-US': 'Purchase price history by item',
      'zh-CN': '物料采购价格历史',
    },
    analysis: {
      'vi-VN': 'Phân tích mua theo kỳ',
      'en-US': 'Purchase analysis',
      'zh-CN': '采购分析',
    },
    quotationComparison: {
      'vi-VN': 'So sánh báo giá',
      'en-US': 'Quotation comparison',
      'zh-CN': '报价比较',
    },
  };

/** The columns of the purchases of one item (the row of the item history that opens). */
export const ITEM_PURCHASE_COLUMNS: readonly ReportColumn[] = [
  col('date', 'date', 'Ngày', 'Date', '日期'),
  col('type', 'text', 'Loại chứng từ', 'Document', '单据类型'),
  NUMBER,
  SUPPLIER,
  ...ITEM,
  UOM,
  col('qty', 'qty', 'Số lượng', 'Quantity', '数量'),
  col('rate', 'money', 'Đơn giá', 'Rate', '单价', true),
  col(
    'rateByStockUnit',
    'money',
    'Đơn giá theo đơn vị kho',
    'Rate per stock unit',
    '库存单位单价',
    true,
  ),
  col('amount', 'money', 'Thành tiền', 'Amount', '金额', true),
];

/** The columns of a report under its filters: the opened item history and the quantity analysis differ. */
export function columnsFor(
  report: ReportKey,
  filters: ReportFilters,
): readonly ReportColumn[] {
  if (report === 'itemHistory' && filters.detail) return ITEM_PURCHASE_COLUMNS;
  if (report === 'analysis' && filters.measure === 'qty')
    return REPORT_COLUMNS.analysis.map((column) =>
      column.key === 'total'
        ? { ...column, kind: 'qty', price: false }
        : column,
    );
  return REPORT_COLUMNS[report];
}
