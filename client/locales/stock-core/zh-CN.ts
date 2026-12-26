/** The refusals of the stock core (server/stock/error-reasons.ts) and the permission titles of its tables. */

export const errors = {
  ITEM_UOM_NOT_FOUND: '物料 {{item}} 未设置单位 {{uom}} 的换算系数。',
  ITEM_UOM_STOCK: '{{uom}} 是该物料的库存单位，无需换算。',
  ITEM_UOM_DUPLICATE: '换算表中已有单位 {{uom}}。',
  ITEM_UOM_FACTOR: '换算系数必须大于 0。',
  ITEM_UOM_FRACTION: '单位 {{uom}} 只能填整数。',
  ITEM_PURCHASE_UOM: '采购单位必须是库存单位或换算表中的单位。',
  UOM_CONVERSION_SAME: '请选择另一个单位。',
  UOM_CONVERSION_DUPLICATE: '{{from}} 与 {{to}} 之间已有换算。',
  UOM_CONVERSION_NOT_FOUND: '该换算已不存在。',
  ACCOUNTING_STOCK_NEGATIVE: '库存不足（现有 / 需要）：{{detail}}。',
  ACCOUNTING_STOCK_FROZEN: '该日期的库存交易已冻结。',
  ACCOUNTING_STOCK_BACKDATED: '您无权创建或修改过去日期的库存交易。',
  ACCOUNTING_STOCK_CLOSED: '该日期的库存交易已被库存结账单关闭。',
  ACCOUNTING_STOCK_EMPTY: '库存单据没有行。',
  ACCOUNTING_STOCK_QTY_ZERO: '库存行的数量不能为零。',
  ACCOUNTING_STOCK_VALUE_SOURCE:
    '库存账中没有要调整价值的货物（收货单未确认或已取消）。',
  ACCOUNTING_STOCK_NOT_STOCK_ITEM: '该物料不管理库存。',
  ACCOUNTING_STOCK_ITEM_EXPIRED: '该物料已超过停用日期。',
  ACCOUNTING_STOCK_WAREHOUSE_GROUP: '仓库组不能存放库存，请选择非组仓库。',
  ACCOUNTING_STOCK_RATE_MISSING: '缺少物料的计价单价。',
  ACCOUNTING_STOCK_RECEIPT_PRICE:
    '物料 {{item}} 还没有单价。须由可查看成本价的人员填写单价后才能确认本单。',
  ACCOUNTING_STOCK_ACCOUNT_MISSING: '物料或仓库未设置库存科目。',
  ACCOUNTING_STOCK_UNKNOWN_ITEM: '物料不存在。',
  ACCOUNTING_STOCK_UNKNOWN_WAREHOUSE: '仓库不存在。',
  ACCOUNTING_STOCK_METHOD_INVALID: '按当前会计制度，该物料不得使用此计价方法。',
  ACCOUNTING_STOCK_METHOD_UNSUPPORTED: '暂不支持此计价方法。',
  ACCOUNTING_STOCK_METHOD_LOCKED: '已有库存数据，无法更改。',
  ACCOUNTING_STOCK_METHOD_PER_COMPANY:
    '计价方式在设置时为全公司选定一次；物料没有自己的方式。',
  ACCOUNTING_STOCK_PERIOD_VALUATION_OFF:
    '“按期结价”已关闭：请选择无需期末结算的计价方式（如移动平均或先进先出）。',
  ACCOUNTING_STOCK_ITEM_LOCKED: '已有库存分录的物料不能更改此字段。',
  ACCOUNTING_STOCK_REPOST_PENDING: '正在重新计价；完成后再试。',
  ACCOUNTING_STOCK_CLOSING_DATE: '结账日期无效。',
  ACCOUNTING_STOCK_CLOSING_STATE: '库存结账单当前状态不允许此操作。',
  ACCOUNTING_STOCK_SETTING_INVALID: '此库存设置无效。',
  ACCOUNTING_STOCK_RETAIL_PRICE_MISSING:
    '该物料没有售价（价目表或标准价），无法按售价法计价。',
  ACCOUNTING_STOCK_RETAIL_MARGIN_MISSING:
    '当天该仓库和物料组没有设置零售毛利率。',
  ACCOUNTING_STOCK_BOOK_RATE_MISSING: '该物料当天没有生效的计划价或标准成本。',
  ACCOUNTING_STOCK_RATE_INVALID: '价格或比率无效。',
  ACCOUNTING_STOCK_RATE_NOT_FOUND: '价格或比率不存在。',
  ACCOUNTING_STOCK_PERIOD_INVALID: '期间无效。',
  ACCOUNTING_STOCK_PERIOD_STATE: '期间当前状态不允许此操作。',
  ACCOUNTING_STOCK_PERIOD_PREVIOUS_OPEN: '上一期间尚未结价。',
  ACCOUNTING_STOCK_PERIOD_RATE: '无法计算期间价格。',
  ACCOUNTING_STOCK_PERIOD_KIND_LOCKED: '已结期，无法更改平均价的计算期间。',
  ACCOUNTING_STOCK_PERIOD_INVENTORY_METHOD:
    '仅对采用永续盘存制的企业做期末结价。',
  ACCOUNTING_STOCK_ENTRY_TYPE: '缺少库存单类型或该类型不适用。',
  ACCOUNTING_STOCK_ENTRY_WAREHOUSE:
    '行的仓库与单据用途不符：入库只有目标仓，出库只有来源仓，调拨两者都要。',
  ACCOUNTING_STOCK_ENTRY_SAME_WAREHOUSE: '调拨的来源仓与目标仓相同。',
  ACCOUNTING_STOCK_ENTRY_TRANSIT:
    '两步调拨必须进入在途仓，收货单必须从在途仓出。',
  ACCOUNTING_STOCK_ENTRY_QTY: '行数量必须大于0。',
  ACCOUNTING_STOCK_ENTRY_ACCOUNT:
    '对方科目不能是库存科目；期初单据须用资产负债表科目。',
  ACCOUNTING_STOCK_ENTRY_COSTS: '附加费用只用于入库单。',
  ACCOUNTING_STOCK_ENTRY_RECEIPT:
    '收货单与在途单不符：必须已批准、经在途仓，且不得超收。',
  ACCOUNTING_STOCK_ENTRY_HAS_RECEIPTS: '该单仍有有效收货单：请先取消。',
  ACCOUNTING_STOCK_ENTRY_TYPE_LOCKED: '标准类型不可删除或更改用途。',
  ACCOUNTING_STOCK_COUNT_DUPLICATE: '盘点单中同一物料同一仓库出现两次。',
  ACCOUNTING_STOCK_COUNT_NEGATIVE: '盘点数量与单价不能为负。',
  ACCOUNTING_STOCK_COUNT_OPENING_USED:
    '期初库存只能录入尚无库存交易的物料与仓库。',
  ACCOUNTING_STOCK_COUNT_ACCOUNT:
    '盘点需短缺与盘盈科目（期初库存需对方科目）。',
  ACCOUNTING_STOCK_COUNT_NO_CHANGE: '没有与账面不同的行，无需过账。',
  ACCOUNTING_STOCK_BATCH_REQUIRED: '该物料按批次管理：行必须填写批次。',
  ACCOUNTING_STOCK_BATCH_REQUIRED_named:
    '第{{row}}行：{{itemName}}按批次管理，请选择批次。',
  ACCOUNTING_STOCK_BATCH_UNKNOWN: '该物料没有此批次。批次只能由入库创建。',
  ACCOUNTING_STOCK_BATCH_SHORTAGE:
    '该批次库存不足，个别计价法不允许批次负库存。',
  ACCOUNTING_STOCK_BATCH_RATE:
    '一批一价。向已有批次入库须按其单价，或新建批次。',
  ACCOUNTING_STOCK_BATCH_NOT_TRACKED:
    '个别计价按批次计价：请先为该物料开启“按批次管理”。',
  ACCOUNTING_STOCK_CLOSING_COUNT_MISSING: '仍有物料没有已过账的期末盘点。',
  ACCOUNTING_STOCK_CLOSING_PERIOD: '结转期间无效。',
  ACCOUNTING_STOCK_CLOSING_NOT_PERIODIC: '只有定期盘存的公司才做期末结转。',
  ACCOUNTING_STOCK_CLOSING_BUSY: '直到期末仍有重算或其他结转正在运行。',
  ACCOUNTING_STOCK_CLOSING_ORDER: '上一期未结转，或下一期已结转。',
  ACCOUNTING_STOCK_CLOSING_SPLIT: '按用途分摊的发出金额必须等于发出金额。',
  ACCOUNTING_STOCK_CLOSING_BALANCE: '结转后 611 科目仍有余额，不予过账。',
};

export const permissions = {
  stockSettings: '库存设置',
  stockSection: '库存',
  stockPeriodClosing: '库存期末结转',
  stockLedger: '库存分类账',
  stockComparison: '库存价值与总账对比',
  stockRepost: '重新计价单',
  stockClosing: '库存结账单',
  warehouseTypes: '仓库类型',
  stockValuationPeriods: '期末结价',
  stockRetailMargins: '零售毛利率',
  stockStandardCosts: '标准成本和计划价',
};

export const catalogFields = {
  purchaseUom: '默认采购单位',
  conversionFactor: '换算系数',
  itemCode: '物料',
  unitCost: '批次成本',
  receiptVoucherType: '入库类型',
  receiptVoucherNo: '入库单号',
  hasBatchNo: '按批次管理',
  isStockItem: '管理库存',
  valuationMethod: '计价方法',
  valuationRate: '计价单价',
  endOfLife: '停用日期',
  allowNegativeStock: '允许负库存',
  defaultInventoryAccount: '库存科目',
  warehouseType: '仓库类型',
  defaultInTransitWarehouse: '默认在途仓库',
  vatMethod: '增值税计税方法',
};

/** The words of the unit conversion tables, spread into `catalogs`. */
export const unitCatalogs = {
  itemUoms: {
    factor: '等于多少{{unit}}',
  },
  uomConversions: {
    title: '单位换算',
    empty: '暂无换算。',
    factorOf: '1 {{from}} 等于多少 {{to}}',
    newFactor: '等于 1 个本单位的数量',
    otherUnit: '单位',
    add: '添加',
    remove: '删除 {{from}} 到 {{to}} 的换算',
    failed: '无法保存，请重试。',
  },
};
