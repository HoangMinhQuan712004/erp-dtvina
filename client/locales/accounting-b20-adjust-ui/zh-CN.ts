/** U-B20-3 界面文字：资产重估、维修、资本化及卡片上的按钮；以越南语文件为准。 */

export const assetAdjust = {
  assetTypeNone: '新购资产',
  valueDetails: '价值',
  valueFailed: '无法读取卡片当前价值。',
  dimensions: '核算维度',
};

export const assetAdjustScreen = {
  save: '保存',
};

export const assetValueAdjustmentScreen = {
  new: '新增重估单',
  newTitle: '新建重估单',
  created: '已创建重估单',
  createFailed: '无法创建重估单',
  infoTab: '信息',
};

export const assetRepairScreen = {
  new: '新增维修单',
  newTitle: '新建维修单',
  created: '已创建维修单',
  createFailed: '无法创建维修单',
  infoTab: '维修发票',
  time: '时间',
  hours: '{{hours}} 小时',
  what: '故障与已做的工作',
  capitalize: '计入原值',
  addInvoice: '添加采购发票',
  row: '发票 {{index}}',
  pickInvoice: '选择采购发票',
  searchInvoice: '搜索采购发票',
  noInvoice: '没有已审批的采购发票',
};

export const assetCapitalizationScreen = {
  new: '新增资本化单',
  newTitle: '新建资本化单',
  created: '已创建资本化单',
  createFailed: '无法创建资本化单',
  infoTab: '资产和服务',
  addAsset: '添加资产',
  addService: '添加服务',
  assetRow: '资产 {{index}}',
  serviceRow: '服务 {{index}}',
  valueFailed: '无法读取该卡片的价值。',
};

/** 维修单和资本化单上的库存物料表 (K57d). */
export const assetStockLines = {
  repairTitle: '已用物料（取自仓库）',
  capitalizationTitle: '取自仓库的物料',
  item: '物料',
  warehouse: '仓库',
  qty: '数量',
  uom: '单位',
  rate: '出库单价',
  amount: '金额',
  total: '合计',
  add: '添加物料',
  row: '物料 {{index}}',
  pickItem: '选择物料',
  rateHint: '按标准单价估算，实际单价在审核时由库存账计算。',
  stockTotal: '物料价值',
  invoiceTotal: '发票费用',
  repairTotal: '维修总费用',
  account: '费用科目',
  costCenter: '成本中心',
  batch: '批号',
  serial: '序列号',
  group: '核算与追溯',
  times: '×',
  receiptCards: '已生成 {{count}} 张草稿卡片：',
  assetChip: '固定资产',
  notStocked: '不入库',
  assetGroup: '资产',
};

/** 卡片的“操作”菜单，以及草稿状态组合资产的提示。 */
export const assetAdjustActions = {
  adjust: '重估',
  repair: '维修',
  capitalize: '资产资本化',
  capitalizeFirst: '审批前请先对该资产资本化。',
};
