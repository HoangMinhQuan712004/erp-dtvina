/** U-B20-1 界面文字：资产类别、位置、班次系数、资产卡片与调拨；以越南语文件为准。 */

export const catalogWords = {
  assetCategory: {
    title: '资产类别',
    description: '每个类别设有科目，以及新资产卡片采用的折旧账簿。',
    new: '添加资产类别',
    newTitle: '新资产类别',
    emptyTitle: '还没有资产类别',
    emptyText: '添加类别，固定资产商品才有科目和折旧方法。',
  },
  location: {
    title: '位置',
    description: '资产存放的地方，按树形排列：楼、层、房间。',
    new: '添加位置',
    newTitle: '新位置',
    emptyTitle: '还没有位置',
    emptyText: '添加位置，才能知道每项资产在哪里。',
  },
  assetShiftFactor: {
    title: '班次系数',
    description: '每个班次的系数，按班次折旧时使用。',
    new: '添加班次系数',
    newTitle: '新班次系数',
    emptyTitle: '还没有班次系数',
    emptyText: '按机器运行班次折旧时，请添加班次系数。',
  },
};

export const catalogGroups = { accountingAssets: '固定资产' };

export const assetUi = {
  defaultBook: '默认账簿',
  existingAsset: '已有资产，此前已在使用',
  purchase: '购置与启用',
  depreciation: '折旧',
  more: '更多信息',
  insurance: '保险',
  person: '用户',
  pickPerson: '选择用户',
  clearPerson: '移除所选用户',
  cols: {
    count: '次数',
    frequency: '每期',
    start: '起始日',
  },
  bookSummary: '{{count}} 次，每 {{months}} 个月',
};

export const assetScreen = {
  new: '添加资产卡片',
  newTitle: '新资产卡片',
  created: '已创建资产卡片',
  createFailed: '无法创建资产卡片',
  infoTab: '信息',
  movementsTab: '调拨',
  cancelNote: '作废卡片时，其已审批的调拨单一并作废。总账不变。',
  save: '保存草稿',
  saveApprove: '保存并审批',
  receiptMissing: {
    title: '卡片没有已审批的调拨单',
    text: '审批卡片时本应生成收入单，但未能生成。位置和保管人目前取自卡片本身。请创建调拨单以记录历史。',
    action: '创建调拨单',
  },
};

export const assetMovementScreen = {
  new: '添加调拨',
  newTitle: '新资产调拨',
  created: '已创建调拨单',
  createFailed: '无法创建调拨单',
  infoTab: '信息',
  cancelNote: '作废调拨单后，卡片的位置和保管人恢复为此前已审批调拨单的内容。',
  save: '保存草稿',
  saveApprove: '保存并审批',
  col: { number: '单号', status: '状态' },
  draft: '草稿调拨单',
  tabEmptyTitle: '卡片还没有调拨单',
  tabEmptyText: '调拨单记录卡片每次更换位置或保管人。',
  pickAsset: '选择资产卡片',
  searchAsset: '按编号或名称搜索',
  noAsset: '没有匹配的资产卡片',
  time: '时间',
  addAsset: '添加资产',
  row: '资产 {{index}}',
  pickPurposeFirst: '请先选择用途，再添加资产。',
};
