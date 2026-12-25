/** 来自 B20-1(服务器部分):固定资产,包括资产类别、位置、班次系数、资产卡、折旧账簿和资产调拨。 */

export const errors = {
  ACCOUNTING_ITEM_ASSET_STOCK: '固定资产物料不能按库存管理。',
  ACCOUNTING_ITEM_ASSET_CATEGORY_REQUIRED: '固定资产物料必须选择资产类别。',
  ACCOUNTING_ITEM_ASSET_EXISTS: '该物料已有资产卡,不能取消"是固定资产"。',
  ACCOUNTING_ASSET_CATEGORY_NON_DEPRECIABLE:
    '该类别下仍有正在折旧的资产,不能设为不折旧。',
  ACCOUNTING_ASSET_CATEGORY_BOOK_COUNT: '账簿行的折旧总次数至少为 1。',
  ACCOUNTING_ASSET_CATEGORY_BOOK_FREQUENCY:
    '账簿行两次折旧之间的月数至少为 1。',
  ACCOUNTING_ASSET_CATEGORY_BOOK_SALVAGE: '残值率必须在 0 到 100 之间。',
  ACCOUNTING_ASSET_CATEGORY_BOOK_RATE: '折旧率不能为负数。',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNTS_REQUIRED: '资产类别需要一行科目。',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_DUPLICATE: '资产类别只能有一行科目。',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_INVALID: '科目必须是启用的明细科目。',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_TYPE:
    '该科目的类型与此栏不符。请修改科目类型或选择其他科目。',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_CURRENCY: '科目的币种必须是公司本位币。',
  ACCOUNTING_ASSET_CATEGORY_CWIP_ACCOUNT:
    '启用在建工程核算时，须在科目行或“默认科目”中设置在建工程科目。',
  ACCOUNTING_ASSET_CATEGORY_DEPRECIATION_ACCOUNTS:
    '该类别下有正在折旧的资产，因此必须有累计折旧和折旧费用科目（在科目行或“默认科目”中设置）。',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_IN_USE: '该类别仍有在用资产,不能修改科目。',
  ACCOUNTING_ASSET_CATEGORY_FIXED_ACCOUNT_MISSING:
    '请在资产类别中设置固定资产科目。',
  ACCOUNTING_ASSET_DEPRECIATION_ACCOUNTS_MISSING:
    '请在资产类别或“默认科目”中设置累计折旧和折旧费用科目。',
  ACCOUNTING_ASSET_SHIFT_FACTOR_VALUE: '班次系数必须大于 0。',
  ACCOUNTING_ASSET_SHIFT_FACTOR_DEFAULT:
    '已有其他默认班次系数。请先取消它的默认标记。',
  ACCOUNTING_ASSET_ITEM_MISSING: '物料不存在。',
  ACCOUNTING_ASSET_ITEM_DISABLED: '物料已停用。',
  ACCOUNTING_ASSET_ITEM_NOT_FIXED: '资产卡的物料必须是固定资产物料。',
  ACCOUNTING_ASSET_ITEM_STOCK: '资产卡的物料不能按库存管理。',
  ACCOUNTING_ASSET_CATEGORY_MISSING: '该物料没有资产类别。',
  ACCOUNTING_ASSET_NON_DEPRECIABLE:
    '该资产类别不折旧。请关闭折旧计算或选择其他类别。',
  ACCOUNTING_ASSET_NET_AMOUNT_REQUIRED: '请输入净购入金额。',
  ACCOUNTING_ASSET_NET_AMOUNT_PURCHASE:
    '净购入金额必须等于单项资产的购入金额。',
  ACCOUNTING_ASSET_PURCHASE_DOCUMENT_REQUIRED:
    '该类别核算在建工程,资产卡必须由采购入库单或采购发票生成。',
  ACCOUNTING_ASSET_AVAILABLE_DATE_REQUIRED: '请输入可使用日期。',
  ACCOUNTING_ASSET_AVAILABLE_BEFORE_PURCHASE: '可使用日期不能早于购入日期。',
  ACCOUNTING_ASSET_FINANCE_BOOKS_REQUIRED: '请输入折旧信息。',
  ACCOUNTING_ASSET_FULLY_DEPRECIATED_CALC: '已提足折旧的资产不再计算折旧。',
  ACCOUNTING_ASSET_OPENING_DEPRECIATION: '期初累计折旧不能超过净购入金额。',
  ACCOUNTING_ASSET_OPENING_COUNT_REQUIRED: '请输入期初已记账折旧次数。',
  ACCOUNTING_ASSET_COST_CENTER_GROUP: '成本中心是分组,不能用于记账。',
  ACCOUNTING_ASSET_COST_CENTER_MISSING:
    '请为资产选择成本中心，或在“默认科目”中设置折旧成本中心。',
  ACCOUNTING_ASSET_FINANCE_BOOK_DUPLICATE:
    '每个财务账簿只能有一行。请选择其他账簿。',
  ACCOUNTING_ASSET_FINANCE_BOOK_EMPTY: '有多行账簿时,每行都必须选择财务账簿。',
  ACCOUNTING_ASSET_BOOK_SALVAGE_NEGATIVE:
    '使用寿命结束后的预计价值不能为负数。',
  ACCOUNTING_ASSET_BOOK_SALVAGE_TOO_HIGH:
    '使用寿命结束后的预计价值必须小于净购入金额。',
  ACCOUNTING_ASSET_BOOK_START_BEFORE_PURCHASE: '下次折旧日期不能早于购入日期。',
  ACCOUNTING_ASSET_BOOK_START_BEFORE_AVAILABLE:
    '折旧开始日期不能早于可使用日期。',
  ACCOUNTING_ASSET_BOOK_COUNT: '折旧总次数必须大于 0。',
  ACCOUNTING_ASSET_BOOK_FREQUENCY: '两次折旧之间的月数必须大于 0。',
  ACCOUNTING_ASSET_BOOK_WDV_RATE:
    '余额递减法需要折旧率或使用寿命结束后的预计价值。',
  ACCOUNTING_ASSET_BOOK_OPENING: '期初累计折旧不能超过可折旧金额。',
  ACCOUNTING_ASSET_BOOK_OPENING_COUNT: '折旧总次数必须大于期初已记账折旧次数。',
  ACCOUNTING_ASSET_CAPITALIZE_FIRST: '组合资产须先资本化才能审批。',
  ACCOUNTING_ASSET_CANCEL_MAINTENANCE:
    '资产处于故障或维护中。请先完成维修和维护再取消资产卡。',
  ACCOUNTING_ASSET_CANCEL_STATUS: '资产卡在当前状态下不能取消。',
  ACCOUNTING_ASSET_CANCEL_LINKED:
    '无法作废资产卡:仍有已提交的单据与其关联。请先作废该单据。',
  ACCOUNTING_ASSET_MOVEMENT_ASSET_STATE:
    '资产未审批、已出售、已报废或已资本化,或被重复选择,不能调拨。',
  ACCOUNTING_ASSET_MOVEMENT_TARGET_LOCATION: '请选择目标位置。',
  ACCOUNTING_ASSET_MOVEMENT_SOURCE_LOCATION_WRONG: '资产不在所选的源位置。',
  ACCOUNTING_ASSET_MOVEMENT_FROM_EMPLOYEE: '请选择当前保管资产的人。',
  ACCOUNTING_ASSET_MOVEMENT_FROM_EMPLOYEE_WRONG: '此人不是资产的当前保管人。',
  ACCOUNTING_ASSET_MOVEMENT_TO_EMPLOYEE: '请选择接收资产的人。',
  ACCOUNTING_ASSET_MOVEMENT_SAME_LOCATION: '源位置和目标位置不能相同。',
  ACCOUNTING_ASSET_MOVEMENT_DATE_BEFORE:
    '调拨时间不能早于上一次调拨（{{at}}）。',
  ACCOUNTING_ASSET_MOVEMENT_LINES_REQUIRED: '请至少添加一项资产。',
  ACCOUNTING_ASSET_SCHEDULE_START_TOO_EARLY:
    '该资产已有期初已计提期数；折旧开始日期须在可使用日期之后至少这么多期。请更正日期。',
  ACCOUNTING_ASSET_SCHEDULE_LOW_VALUE:
    '资产原值过小，无法按所填期数折旧：首期金额不大于零。',
  ACCOUNTING_ASSET_SCHEDULE_NO_DEFAULT_SHIFT:
    '按班次折旧需先设置一个默认班次系数。',
  ACCOUNTING_ASSET_SCHEDULE_NOT_FOUND: '未找到该资产和账簿的折旧计划。',
  ACCOUNTING_ASSET_SCHEDULE_NOT_CALCULATED: '该资产未设置计提折旧。',
  ACCOUNTING_ASSET_SCHEDULE_ASSET_NOT_APPROVED: '资产卡片尚未审批，请先审批。',
  ACCOUNTING_ASSET_SCHEDULE_NOT_DRAFT: '只能修改尚未审批的资产卡片的折旧计划。',
  ACCOUNTING_ASSET_SCHEDULE_NOT_MANUAL:
    '只有“手动”折旧账簿的计划可以手工修改。',
  ACCOUNTING_ASSET_SCHEDULE_ROW_BOOKED: '该期已有折旧凭证，不能修改。',
  ACCOUNTING_ASSET_SCHEDULE_MANUAL_AMOUNT: '每期折旧金额必须大于零。',
  ACCOUNTING_ASSET_SCHEDULE_MANUAL_DATE: '折旧日期不能早于可使用日期。',
  ACCOUNTING_ASSET_SCHEDULE_MANUAL_TOTAL:
    '未入账各期折旧金额之和必须等于应折旧价值（折旧后价值减预计残值）。',
  ACCOUNTING_ASSET_EXPECTED_VALUE:
    '预计残值不能小于整个计划执行完后的剩余价值。',
  ACCOUNTING_ASSET_DEPR_ENTRY_TYPE: '含折旧科目的凭证必须是“折旧凭证”类型。',
  ACCOUNTING_ASSET_DEPR_ENTRY_EXPENSE: '折旧费用科目必须是费用类科目。',
  ACCOUNTING_ASSET_DEPR_ACCOUNT_ROOT: '折旧费用科目必须是收入或费用类科目。',
  ACCOUNTING_ASSET_DEPR_ROW_BOOKED: '该折旧期已有凭证。',
  ACCOUNTING_ASSET_DEPR_STATUS:
    '资产状态不允许计提折旧（须为已审批或部分折旧，且计提折旧）。',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_SCHEDULE:
    '未找到该资产和账簿正在使用的折旧计划。',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_NOT_SHIFT_BASED:
    '该资产和账簿的折旧计划不按班次折旧。',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_BOOKED: '已计提折旧的期间不能更改班次。',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_UNBALANCED:
    '增加的班次无法通过减少变更行之后各行的班次来平衡。',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_MATCH: '找不到能抵消系数差的班次。',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_RESTORE:
    '无法取消：班次分配审批后折旧计划已变化或已计提折旧。',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_BOOK_REQUIRED:
    '该资产有多个折旧账簿：请选择账簿。',
  ACCOUNTING_ASSET_CWIP_ACCOUNT_MISSING:
    '请在资产类别或“默认科目”中设置在建工程科目。',
  ACCOUNTING_ASSET_AUTO_NAMING_SERIES_REQUIRED:
    '自动创建资产的物料需要资产编号规则。',
  ACCOUNTING_ASSET_AUTO_LOCATION_REQUIRED: '自动创建资产的行需要资产位置。',
  ACCOUNTING_ASSET_PURCHASE_CANCEL_LINKED:
    '无法作废发票:已有提交的资产与其关联。请先作废资产。',
  ACCOUNTING_ASSET_PURCHASE_RETURN_LINKED:
    '无法退货:已有提交的资产与原发票关联。请先作废资产。',
  ACCOUNTING_ASSET_PURCHASE_DOCUMENT_DRAFT: '资产的采购发票必须已提交。',
  ACCOUNTING_ASSET_PURCHASE_DOCUMENT_QTY: '资产数量超过采购发票的数量。',
  ACCOUNTING_ASSET_PURCHASE_EXISTING: '现有资产不能关联采购发票。',
  ACCOUNTING_ASSET_SALE_ASSET_REQUIRED: '销售资产物料的行必须选择资产。',
  ACCOUNTING_ASSET_SALE_RETURN_AGAINST_REQUIRED:
    '资产销售的退货必须填写原发票。',
  ACCOUNTING_ASSET_SALE_NOT_APPROVED: '出售的资产必须已提交。',
  ACCOUNTING_ASSET_SALE_STATUS: '资产当前状态不能出售。',
  ACCOUNTING_ASSET_SALE_ALREADY_SOLD: '该资产已出售。',
  ACCOUNTING_ASSET_SALE_BEFORE_DEPRECIATION:
    '出售日期不能早于最近一次折旧分录。',
  ACCOUNTING_ASSET_SALE_QTY: '出售数量超过资产数量。',
  ACCOUNTING_ASSET_SALE_NOT_PREPARED:
    '出售前资产还有未计提的折旧或未拆分的部分:请直接从草稿审批发票,或先计提到出售日的折旧。',
  ACCOUNTING_ASSET_DISPOSAL_ACCOUNTS_MISSING:
    '请在“默认科目”中设置处置收入科目、处置费用科目和折旧成本中心。',
  ACCOUNTING_ASSET_DISPOSAL_DATE_BEFORE_AVAILABLE:
    '处置日期不能早于可使用日期。',
  ACCOUNTING_ASSET_SCRAP_STATUS: '资产必须已提交,且未出售、报废或资本化。',
  ACCOUNTING_ASSET_SCRAP_FUTURE: '不能在未来日期报废资产。',
  ACCOUNTING_ASSET_SCRAP_BEFORE_PURCHASE: '报废日期不能早于购买日期。',
  ACCOUNTING_ASSET_SCRAP_BEFORE_DEPRECIATION:
    '报废日期不能早于最近一次折旧分录。',
  ACCOUNTING_ASSET_RESTORE_NOT_SCRAPPED: '资产未报废,无法恢复。',
  ACCOUNTING_ASSET_SPLIT_STATUS: '资产当前状态不能拆分。',
  ACCOUNTING_ASSET_SPLIT_QTY: '拆分数量必须大于0且小于资产数量。',
  ACCOUNTING_ASSET_NOT_FOUND: '找不到该资产。',
  ACCOUNTING_ASSET_ADJUST_NOT_APPROVED: '资产必须先审批才能重估价值。',
  ACCOUNTING_ASSET_ADJUST_DISPOSED: '资产已出售、报废或资本化,不能重估价值。',
  ACCOUNTING_ASSET_ADJUST_BEFORE_PURCHASE: '重估日期不能早于资产购买日期。',
  ACCOUNTING_ASSET_ADJUST_BEFORE_DEPRECIATION:
    '重估日期不能早于最近一次折旧分录。',
  ACCOUNTING_ASSET_ADJUST_NEGATIVE: '新资产价值不能为负。',
  ACCOUNTING_ASSET_ADJUST_BOOK_NOT_ON_ASSET: '该账簿未设置在资产上。',
  ACCOUNTING_ASSET_ADJUST_BOOK_REQUIRED: '请选择账簿,该资产有命名账簿。',
  ACCOUNTING_ASSET_ADJUST_NO_DIFFERENCE: '新资产价值与当前价值相同。',
  ACCOUNTING_ASSET_ADJUST_ACCOUNT: '差额科目必须是存在的明细科目。',
  ACCOUNTING_ASSET_ADJUST_SPLIT_AFTER:
    '资产在此重估后已被拆分,无法取消。请分别重估各资产。',
  ACCOUNTING_ASSET_STOCK_ITEM: '领用材料必须是在用的库存物料，且不是固定资产。',
  ACCOUNTING_ASSET_STOCK_WAREHOUSE: '请选择领料仓库。',
  ACCOUNTING_ASSET_STOCK_QTY:
    '数量必须大于零；有序列号的行，序列号数必须等于数量。',
  ACCOUNTING_ASSET_STOCK_ACCOUNT: '请选择材料金额入账的科目（末级科目）。',
  ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE:
    '期末盘存的公司在领料时不做分录，其价值不能计入资产原值。',
  ACCOUNTING_ASSET_CAPITALIZATION_NO_SOURCE: '请填写被使用的资产、服务或材料。',
  ACCOUNTING_ASSET_RECEIPT_LOCATION: '自动建卡的资产物料，行上必须有位置。',
  ACCOUNTING_ASSET_RECEIPT_QTY: '资产物料每个单位建一张卡，数量必须是整数。',
  ACCOUNTING_ASSET_RECEIPT_NAMING_SERIES: '该物料自动建卡，但未设置命名序列。',
  ACCOUNTING_ASSET_RECEIPT_RETURN_LINKED:
    '该收货单关联了已审批的资产卡，请先取消资产卡再退货。',
  ACCOUNTING_ASSET_RECEIPT_CANCEL_LINKED:
    '该收货单关联了已审批的资产卡，请先取消资产卡。',
  ACCOUNTING_ASSET_RECEIPT_PRICE_DEPRECIATING:
    '收货单生成的资产卡已开始折旧，发票价格差不能在此调整原值。',
  ACCOUNTING_ASSET_REPAIR_STATUS: '资产已出售、报废或资本化,不能维修。',
  ACCOUNTING_ASSET_REPAIR_COMPLETION_REQUIRED: '已完成的维修必须填写完成日期。',
  ACCOUNTING_ASSET_REPAIR_DATES: '完成日期不能早于故障日期。',
  ACCOUNTING_ASSET_REPAIR_BEFORE_AVAILABLE: '故障日期不能早于资产可使用日期。',
  ACCOUNTING_ASSET_REPAIR_DUPLICATE: '同一采购发票和费用科目出现在多行。',
  ACCOUNTING_ASSET_REPAIR_INVOICE_NOT_APPROVED: '采购发票必须已审批。',
  ACCOUNTING_ASSET_REPAIR_EXPENSE_ACCOUNT:
    '该费用科目不属于采购发票的非库存行。',
  ACCOUNTING_ASSET_REPAIR_EXCEEDS:
    '维修费用超过采购发票未被其他维修占用的金额。',
  ACCOUNTING_ASSET_REPAIR_NOT_COMPLETED: '只有状态为“已完成”的维修单才能审批。',
  ACCOUNTING_ASSET_CAP_TARGET_TYPE: '目标资产必须是组合资产。',
  ACCOUNTING_ASSET_CAP_TARGET_STATE:
    '目标资产必须是未出售、报废或资本化的草稿。',
  ACCOUNTING_ASSET_CAP_CONSUMED_STATE:
    '被使用的资产必须已审批,且未出售、报废或资本化。',
  ACCOUNTING_ASSET_CAP_CONSUMED_TARGET: '被使用的资产不能是目标资产。',
  ACCOUNTING_ASSET_CAP_CONSUMED_DUPLICATE: '被使用的资产重复添加。',
  ACCOUNTING_ASSET_CAP_CONSUMED_BEFORE_DEPRECIATION:
    '被使用的资产不能早于其最近一次折旧分录进行资本化。',
  ACCOUNTING_ASSET_CAP_SERVICE_ITEM:
    '服务行需要既非库存也非固定资产的服务物料。',
  ACCOUNTING_ASSET_CAP_SERVICE_AMOUNT: '服务行的数量和单价必须大于 0。',
  ACCOUNTING_ASSET_CAP_SOURCE_REQUIRED: '资本化至少需要一行被使用资产或服务。',
  ACCOUNTING_ASSET_CAP_TARGET_ACTIVE: '目标资产已有有效的资本化单。',
};

/** 目录类型名称(`catalogs.types`)。 */
export const catalogTypes = {
  location: '位置',
  assetShiftFactor: '班次系数',
  assetCategory: '资产类别',
};

/** 物料和资产目录的列(`catalogs.fields`)。 */
export const catalogFields = {
  isFixedAsset: '是固定资产',
  assetCategory: '资产类别',
  assetNamingSeries: '资产编号系列',
  autoCreateAssets: '采购时自动生成资产卡',
  isGroupedAsset: '合并为一张卡',
  parentLocation: '上级位置',
};

export const assetCategory = {
  fields: {
    enableCwipAccounting: '在建工程核算',
    nonDepreciableCategory: '不折旧类别',
    fixedAssetAccount: '固定资产科目',
    accumulatedDepreciationAccount: '累计折旧科目',
    depreciationExpenseAccount: '折旧费用科目',
    capitalWorkInProgressAccount: '在建工程科目',
  },
  lines: {
    financeBooks: '折旧账簿',
    accounts: '科目',
  },
};

export const assetShiftFactor = {
  fields: {
    shiftFactor: '班次系数',
    isDefault: '默认',
  },
};

export const assetFinanceBook = {
  fields: {
    financeBook: '财务账簿',
    depreciationMethod: '折旧方法',
    totalNumberOfDepreciations: '折旧总次数',
    frequencyOfDepreciation: '两次折旧之间的月数',
    depreciationStartDate: '折旧开始日期',
    expectedValueAfterUsefulLife: '使用寿命结束后的预计价值',
    valueAfterDepreciation: '折旧后价值',
    valueAdjustmentAmount: '重估调整金额',
    rateOfDepreciation: '折旧率',
    isRateOfDepreciationEntered: '折旧率为手工输入',
    salvageValuePercentage: '残值率',
    dailyProrataBased: '按天分摊',
    shiftBased: '按班次',
    totalNumberOfBookedDepreciations: '已记账折旧次数',
    increaseInAssetLife: '延长使用寿命的月数',
  },
  options: {
    depreciationMethod: {
      straightLine: '直线法',
      doubleDecliningBalance: '双倍余额递减法',
      writtenDownValue: '余额递减法',
      manual: '手工',
    },
  },
};

export const asset = {
  actions: {
    scrap: '报废资产',
    restore: '恢复资产',
  },
  title: '固定资产',
  fields: {
    assetName: '资产名称',
    itemCode: '物料',
    itemName: '物料名称',
    assetCategory: '资产类别',
    assetType: '资产类型',
    location: '位置',
    custodian: '保管人',
    costCenter: '成本中心',
    department: '部门',
    purchaseDate: '购入日期',
    purchaseInvoice: '采购发票',
    purchaseInvoiceItem: '采购发票行',
    purchaseReceipt: '采购入库单',
    purchaseReceiptItem: '入库单明细行',
    availableForUseDate: '可使用日期',
    disposalDate: '处置日期',
    journalEntryForScrap: '报废分录',
    calculateDepreciation: '计算折旧',
    isFullyDepreciated: '已提足折旧',
    netPurchaseAmount: '净购入金额',
    purchaseAmount: '购入金额',
    additionalAssetCost: '附加成本',
    totalAssetCost: '资产原值',
    valueAdjustmentAmount: '重估调整金额',
    valueAfterDepreciation: '折旧后价值',
    openingAccumulatedDepreciation: '期初累计折旧',
    openingNumberOfBookedDepreciations: '期初已记账折旧次数',
    depreciationMethod: '折旧方法',
    totalNumberOfDepreciations: '折旧总次数',
    frequencyOfDepreciation: '两次折旧之间的月数',
    nextDepreciationDate: '下次折旧日期',
    defaultFinanceBook: '默认财务账簿',
    deprEntryPostingStatus: '折旧记账结果',
    assetStatus: '资产状态',
    bookedFixedAsset: '已记固定资产增加',
    splitFrom: '拆分自',
    assetQuantity: '数量',
    serialNumber: '序列号',
    manufacturer: '制造商',
    image: '设备照片',
    policyNumber: '保险单号',
    insurer: '保险公司',
    insuredValue: '保险金额',
    insuranceStartDate: '保险起始日期',
    insuranceEndDate: '保险终止日期',
    comprehensiveInsurance: '综合保险',
  },
  lines: {
    financeBooks: '折旧账簿',
  },
  options: {
    assetType: {
      existingAsset: '既有资产',
      compositeAsset: '组合资产',
      compositeComponent: '组合资产的组成部分',
    },
    depreciationMethod: {
      straightLine: '直线法',
      doubleDecliningBalance: '双倍余额递减法',
      writtenDownValue: '余额递减法',
      manual: '手工',
    },
    deprEntryPostingStatus: {
      successful: '成功',
      failed: '失败',
    },
    assetStatus: {
      draft: '草稿',
      submitted: '已审批',
      cancelled: '已取消',
      partiallyDepreciated: '部分折旧',
      fullyDepreciated: '已提足折旧',
      sold: '已出售',
      scrapped: '已报废',
      outOfOrder: '故障中',
      capitalized: '已资本化',
      workInProgress: '在建',
    },
  },
};

export const assetMovement = {
  title: '资产调拨',
  fields: {
    purpose: '目的',
    transactionDate: '调拨日期和时间',
    referenceDoctype: '参考单据类型',
    referenceName: '参考单据',
    asset: '资产',
    assetName: '资产名称',
    sourceLocation: '源位置',
    targetLocation: '目标位置',
    fromEmployee: '交出人',
    toEmployee: '接收人',
  },
  lines: {
    assets: '资产',
  },
  options: {
    purpose: {
      issue: '发放给个人',
      receipt: '接收',
      transfer: '位置调拨',
      transferAndIssue: '调拨并发放',
    },
  },
};

export const assetShiftAllocation = {
  title: '折旧班次分配',
  fields: {
    asset: '资产',
    financeBook: '账簿',
    previousDepreciationSchedule: '上一份计划',
    scheduleDate: '折旧日期',
    depreciationAmount: '折旧金额',
    accumulatedDepreciationAmount: '累计折旧',
    journalEntry: '记账凭证',
    shift: '班次',
  },
  lines: {
    depreciationSchedule: '各期班次',
  },
};

/** B20-4: the value adjustment, the repair and the capitalization of an asset. */
export const assetValueAdjustment = {
  title: '资产重估',
  fields: {
    asset: '资产',
    assetCategory: '资产类别',
    financeBook: '账簿',
    date: '重估日期',
    currentAssetValue: '当前价值',
    newAssetValue: '新价值',
    differenceAmount: '差额',
    costCenter: '成本中心',
    differenceAccount: '差额科目',
    journalEntry: '重估凭证',
  },
};
export const assetRepair = {
  title: '资产维修',
  fields: {
    failureDate: '故障日期',
    completionDate: '完成日期',
    repairStatus: '维修状态',
    description: '故障描述',
    repairedBy: '维修人',
    actionsPerformed: '已执行的措施',
    downtime: '停机时间(小时)',
    repairCost: '维修费用',
    asset: '资产',
    assetName: '资产名称',
    capitalizeRepairCost: '资本化维修费用',
    costCenter: '成本中心',
    project: '项目',
    totalRepairCost: '维修费用合计',
    increaseInAssetLife: '延长使用寿命(月)',
    assetValueUpdated: '已更新资产价值',
    purchaseInvoice: '采购发票',
    expenseAccount: '费用科目',
    invoiceRepairCost: '该行维修费用',
    consumedItemsCost: '所用材料成本',
    stockItemCode: '物料',
    itemName: '物料名称',
    warehouse: '仓库',
    consumedQuantity: '使用数量',
    valuationRate: '计价单价',
    totalValue: '金额',
    batchNo: '批号',
    serialNo: '序列号',
    stockExpenseAccount: '入账科目',
  },
  lines: {
    invoices: '维修的采购发票',
    stockItems: '所用材料（从库存领用）',
  },
  options: {
    repairStatus: {
      pending: '待处理',
      completed: '已完成',
      cancelled: '已取消',
    },
  },
};
export const assetCapitalization = {
  title: '资产资本化',
  fields: {
    title: '标题',
    targetItemCode: '目标物料',
    targetAsset: '目标资产(组合资产)',
    targetAssetName: '目标资产名称',
    postingDate: '记账日期',
    postingTime: '记账时间',
    setPostingTime: '设置记账时间',
    assetItemsTotal: '被使用资产合计',
    financeBook: '账簿',
    serviceItemsTotal: '服务合计',
    totalValue: '总价值',
    targetIncomingRate: '目标入账价',
    costCenter: '成本中心',
    project: '项目',
    targetFixedAssetAccount: '目标固定资产科目',
    asset: '资产',
    assetName: '资产名称',
    itemCode: '物料',
    itemName: '物料名称',
    assetValue: '剩余价值',
    assetGrossValue: '原值',
    fixedAssetAccount: '固定资产科目',
    currentAssetValue: '当前价值',
    serviceItemCode: '服务物料',
    expenseAccount: '费用科目',
    qty: '数量',
    uom: '计量单位',
    rate: '单价',
    amount: '金额',
    stockItemsTotal: '材料合计',
    stockItemCode: '物料',
    warehouse: '仓库',
    stockQty: '数量',
    valuationRate: '计价单价',
    batchNo: '批号',
    serialNo: '序列号',
    purchaseReceiptItem: '收货行',
  },
  lines: {
    assetItems: '被使用的资产',
    serviceItems: '被使用的服务',
    stockItems: '所用材料（从库存领用）',
  },
};

/** The notice of a depreciation job that left rows unbooked; merged into `accounting.notices` by the locale index. */
export const notices = {
  depreciationFailed: {
    name: '折旧入账失败',
    trigger: '折旧后台任务有部分资产行未能入账，或这些行落在已关闭或冻结的期间',
    recipients: '会计设置中指定角色的持有人（无人持有时为公司负责人）',
    rule: '站内收件箱；若该人有邮箱地址则同时发邮件。失败的行下次运行重试；已关闭期间的行在期间重新开放后入账。',
    title: '有 {{count}} 行折旧未能入账',
    body: '{{date}} 的折旧任务有 {{count}} 行未入账，涉及资产 {{assets}}：\n{{errors}}',
  },
  variables: {
    date: '任务日期',
    assets: '失败的资产',
  },
};
