/** The refusals of the stock core (server/stock/error-reasons.ts) and the permission titles of its tables. */

export const errors = {
  ACCOUNTING_STOCK_NEGATIVE: '库存将低于零。',
  ACCOUNTING_STOCK_FROZEN: '该日期的库存交易已冻结。',
  ACCOUNTING_STOCK_BACKDATED: '您无权创建或修改过去日期的库存交易。',
  ACCOUNTING_STOCK_CLOSED: '该日期的库存交易已被库存结账单关闭。',
  ACCOUNTING_STOCK_EMPTY: '库存单据没有行。',
  ACCOUNTING_STOCK_QTY_ZERO: '库存行的数量不能为零。',
  ACCOUNTING_STOCK_NOT_STOCK_ITEM: '该物料不管理库存。',
  ACCOUNTING_STOCK_ITEM_EXPIRED: '该物料已超过停用日期。',
  ACCOUNTING_STOCK_WAREHOUSE_GROUP: '仓库组不能存放库存，请选择非组仓库。',
  ACCOUNTING_STOCK_RATE_MISSING: '缺少物料的计价单价。',
  ACCOUNTING_STOCK_ACCOUNT_MISSING: '物料或仓库未设置库存科目。',
  ACCOUNTING_STOCK_UNKNOWN_ITEM: '物料不存在。',
  ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE: '仓库不存在。',
  ACCOUNTING_STOCK_METHOD_INVALID: '按当前会计制度，该物料不得使用此计价方法。',
  ACCOUNTING_STOCK_METHOD_UNSUPPORTED: '暂不支持此计价方法。',
  ACCOUNTING_STOCK_METHOD_LOCKED: '已有库存分录的物料不能更改计价方法。',
  ACCOUNTING_STOCK_ITEM_LOCKED: '已有库存分录的物料不能更改此字段。',
  ACCOUNTING_STOCK_REPOST_PENDING: '正在重新计价；完成后再试。',
  ACCOUNTING_STOCK_CLOSING_DATE: '结账日期无效。',
  ACCOUNTING_STOCK_CLOSING_STATE: '库存结账单当前状态不允许此操作。',
  ACCOUNTING_STOCK_SETTING_INVALID: '此库存设置无效。',
};

export const permissions = {
  stockLedger: '库存分类账',
  stockRepost: '重新计价单',
  stockClosing: '库存结账单',
  warehouseTypes: '仓库类型',
};

export const catalogFields = {
  isStockItem: '管理库存',
  valuationMethod: '计价方法',
  valuationRate: '计价单价',
  endOfLife: '停用日期',
  allowNegativeStock: '允许负库存',
  defaultInventoryAccount: '库存科目',
  warehouseType: '仓库类型',
};
