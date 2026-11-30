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
  pager: { previous: '上一页', next: '下一页', page: '第 {{page}} 页' },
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
  scheduleTab: '折旧计划',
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

export const assetActions = {
  menu: '操作',
  split: '拆分资产',
  move: '调拨资产',
  scrap: '报废资产',
  sell: '出售资产',
  restore: '恢复资产',
  scrapText:
    '资产先计提折旧至报废日，再把剩余价值全部转入处置费用。之后可以恢复。',
  scrapDate: '报废日期',
  scrapDateRequired: '请选择报废日期。',
  scrapNote: '生成折旧凭证和报废凭证。',
  scrapConfirm: '报废资产',
  scrapped: '资产已报废',
  scrapFailed: '无法报废该资产。',
  restoreText: '恢复已报废的资产？报废凭证将被作废，折旧计划恢复为之前的样子。',
  restoreConfirm: '恢复',
  restored: '资产已恢复',
  restoreFailed: '无法恢复该资产。',
  splitText:
    '此卡片共有 {{total}} 个单位。下面填写的数量会转到一张新卡片，此卡片保留其余部分。',
  splitQuantity: '拆出的数量',
  splitRange: '请输入 1 到 {{total}} 减 1 之间的整数。',
  splitConfirm: '拆分',
  splitDone: '已生成新卡片 {{number}}',
  splitFailed: '无法拆分该卡片。',
  sellQuantity: '出售数量',
  sellRange: '请输入 1 到 {{total}} 之间的整数。',
  sellConfirm: '出售',
  sellSplitNote:
    '出售数量少于卡片数量。批准发票时，其余 {{rest}} 个单位会拆分到一张新卡片，且无法撤销。',
};

export const assetSchedule = {
  notCalculated: '该资产不计提折旧，因此没有折旧计划。',
  failed: '无法读取折旧计划，请重新打开卡片。',
  emptyTitle: '还没有折旧计划',
  emptyText: '卡片有可使用日期和有效的折旧账簿行后，才会生成折旧计划。',
  state: {
    booked: '已入账',
    due: '已到期',
    coming: '未到期',
  },
  booked: '已计提 {{date}} 的折旧',
  nothingBooked: '该期已入账，或正由其他进程入账。',
  bookFailed: '无法计提折旧。',
  book: '计提折旧',
  no: '期数',
  date: '日期',
  amount: '折旧额',
  accumulated: '累计折旧',
  accumulatedShort: '累计 {{value}}',
  left: '剩余价值',
  leftShort: '剩余 {{value}}',
  shift: '班次',
  stateHeader: '状态',
  journal: '折旧凭证',
  edit: '编辑各期',
  preview: '这是按卡片现有信息试算的计划，保存卡片时才会保存。',
  total: '应计提',
  bookedTotal: '已入账',
  remaining: '待入账',
  pages: '折旧计划页码',
  addRow: '添加一期',
  cancelEdit: '放弃修改',
  save: '保存计划',
  saveFailed: '无法保存折旧计划。',
  removeRow: '删除第 {{row}} 期',
};

export const assetRuns = {
  title: '折旧运行记录',
  description: '每日任务和“计提折旧”按钮处理过的折旧期，最新的在前。',
  sweep: '立即运行',
  sweepConfirm: '立即运行',
  sweepWhich:
    '为今天及以前所有到期且没有凭证的折旧期计提折旧，每期一张凭证。出错或落在已关账期间的期次会记录在这里，其余继续。',
  sweepTwice: '连续运行两次不会重复计提。',
  sweepFailed: '无法运行，请稍后再试。',
  swept_one: '已计提 {{count}} 张折旧凭证',
  swept_other: '已计提 {{count}} 张折旧凭证',
  sweptOthers: '{{failed}} 期出错，{{skipped}} 期因期间已关账而跳过。',
  nothingDue: '没有到期且未计提的折旧期。',
  filter: '按状态筛选',
  all: '全部',
  errorGeneric: '无法记账此期间。请打开卡片检查后重新记账。',
  loadFailed: '无法读取列表，请刷新页面。',
  status: {
    pending: '等待',
    running: '运行中',
    done: '完成',
    failed: '出错',
    skipped: '已跳过',
  },
  source: {
    auto: '自动',
    manual: '手动',
  },
  scheduleDate: '期次日期',
  asset: '资产',
  statusHeader: '状态',
  sourceHeader: '运行方式',
  attempts: '尝试',
  entry: '折旧凭证',
  error: '原因',
  createdAt: '领取时间',
  tries_one: '{{count}} 次尝试',
  tries_other: '{{count}} 次尝试',
  pages: '列表页码',
  emptyTitle: '还没有运行记录',
  emptyText: '每日任务或卡片上的“计提折旧”按钮会在这里留下记录。',
};

export const assetShiftScreen = {
  new: '新增班次分配',
  newTitle: '新班次分配',
  created: '已创建班次分配',
  createFailed: '无法创建班次分配',
  infoTab: '信息',
  cancelNote: '作废后恢复之前的折旧计划，前提是之后没有变化。',
  firstSave:
    '选择资产和账簿后保存草稿，未入账期次的计划会显示出来，供你为每期选择班次。',
  save: '保存草稿',
  saveApprove: '保存并批准',
};

/** 发票行上的固定资产单元格（`accounting.invoice.fields`）。 */
export const invoiceFields = {
  isFixedAsset: '固定资产',
  assetLocation: '资产位置',
  assetCategory: '资产类别',
  asset: '资产卡片',
  assetGrossValue: '卡片原值',
  assetValueAfterDepreciation: '卡片折旧后价值',
};

/** 已审批的采购发票对它生成的卡片的说明（“生成卡片”操作）。 */
export const assetInvoice = {
  makeCards: '生成资产卡片',
  cardsMade_one: '已生成 {{count}} 张资产卡片',
  cardsMade_other: '已生成 {{count}} 张资产卡片',
  cardsNone: '每一行都已有资产卡片。',
  cardsOf: '本发票生成的资产卡片：',
  cardsFailed: '无法生成资产卡片。',
};
