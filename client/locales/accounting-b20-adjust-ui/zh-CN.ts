/** U-B20-3 界面文字：资产重估、维修、资本化及卡片上的按钮；以越南语文件为准。 */

export const assetAdjust = {
  assetTypeNone: '新购资产',
  valueDetails: '价值',
  valueFailed: '无法读取卡片当前价值。',
  dimensions: '核算维度',
};

export const assetAdjustScreen = {
  save: '保存',
  saveApprove: '保存并审批',
};

export const assetValueAdjustmentScreen = {
  new: '新增重估单',
  newTitle: '新建重估单',
  created: '已创建重估单',
  createFailed: '无法创建重估单',
  infoTab: '信息',
  cancelNote: '取消后，卡片的价值和折旧计划恢复到重估之前。',
};

export const assetRepairScreen = {
  new: '新增维修单',
  newTitle: '新建维修单',
  created: '已创建维修单',
  createFailed: '无法创建维修单',
  infoTab: '信息',
  cancelNote: '取消后，已计入原值的费用被扣回，并重新计算折旧计划。',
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
  infoTab: '信息',
  cancelNote: '取消后，已使用的卡片被归还，其价值从组合资产中转出。',
  addAsset: '添加资产',
  addService: '添加服务',
  assetRow: '资产 {{index}}',
  serviceRow: '服务 {{index}}',
  valueFailed: '无法读取该卡片的价值。',
};

/** 卡片的“操作”菜单，以及草稿状态组合资产的提示。 */
export const assetAdjustActions = {
  adjust: '重估',
  repair: '维修',
  capitalize: '资产资本化',
  capitalizeFirst: '审批前请先对该资产资本化。',
};
