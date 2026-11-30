/** U-B17 界面文字：外币、汇率、重估、财务账簿、银行保函；见 `en-US.ts`。 */

/** 三个目录的列表和新增框（`catalogs.<key>`）。 */
export const catalogWords = {
  currency: {
    title: '货币',
    description: '账簿使用的货币。启用某种货币后才能用它开单据。',
    new: '新增货币',
    newTitle: '新货币',
    emptyTitle: '暂无货币',
    emptyText: '新增货币以开具外币单据。',
  },
  currencyExchange: {
    title: '汇率',
    description: '某一货币对在某日的汇率。外币单据取不晚于单据日期的最近一条。',
    new: '新增汇率',
    newTitle: '新汇率',
    emptyTitle: '暂无汇率',
    emptyText: '为货币对和日期新增汇率，外币单据会自动填入。',
  },
  financeBook: {
    title: '财务账簿',
    description: '单独记录分录的账簿名称，报表可按账簿筛选。',
    new: '新增财务账簿',
    newTitle: '新财务账簿',
    emptyTitle: '暂无财务账簿',
    emptyText: '需要单独记录一组分录时新增账簿。',
  },
};

/** Tab Tỷ giá của Cài đặt hệ thống › Kế toán (`accounting.fx`). */
export const fx = {
  tab: '汇率',
  footerIndex: '外部来源默认关闭：请在“汇率”目录中手工录入。',
  on: '开',
  off: '关',
  keySet: '已设置',
  source: { short: '汇率来源', title: '汇率来源', description: '当天没有已保存汇率时从哪里取。手工录入的汇率始终保留。' },
  labels: {enabled: '使用外部汇率来源', serviceProvider: '提供方', apiEndpoint: '地址', accessKey: '访问密钥', reqParams: '发送的参数', resultKey: '结果路径'},
  hints: {
    enabled: '关闭时缺少汇率会报错，由开单人手工输入。',
    serviceProvider: '选择内置提供方或自定义。',
    apiEndpoint: '由提供方决定。',
    apiEndpointCustom: '返回汇率的 https 地址。用 {transaction_date}、{from_currency}、{to_currency} 表示日期和货币对。',
    accessKey: '该提供方需要访问密钥。',
    accessKeySet: '已有密钥；输入新密钥可更换。',
    reqParams: '由提供方决定。',
    reqParamsCustom: '每行一个参数，格式 键 = 值。可用 {from_currency}、{to_currency}、{transaction_date}。',
    resultKey: '由提供方决定。',
    resultKeyCustom: '每行一个键，由外到内，指向返回结果中的汇率。',
  },
  providers: {'frankfurter.dev': 'frankfurter.dev', 'exchangerate.host': 'exchangerate.host', 'frankfurter.dev - v2': 'frankfurter.dev v2', 'Custom': '自定义'},
  fetch: {
    label: '按需获取',
    hint: '为每个启用的货币获取今天的汇率，手工录入的汇率保留。',
    hintOff: '请先开启外部来源并保存，再获取。',
    button: '立即获取汇率',
    result: '已写入 {{written}} 条汇率，保留 {{skipped}} 条已有汇率，{{failed}} 次获取失败。',
    resultOff: '来源已关闭，未获取任何汇率。请先开启并保存。',
    failed: '无法获取汇率，请稍后再试。',
  },
  runs: {
    short: '最近获取',
    title: '最近获取',
    description: '系统按日期和货币对获取汇率的记录，最新在前。',
    day: '日期',
    pair: '货币对',
    status: '结果',
    reason: '原因',
    empty: '尚未获取。',
    states: {pending: '等待', done: '完成', failed: '失败'},
  },
};

/** Ô tiền tệ và tỷ giá của chứng từ. */
export const invoiceFx = {
  rateSub: '1 {{from}} 折合 {{to}}',
  baseTotal: '折合本位币',
};

/** 外币收付款：汇兑损益凭证与重试按钮。 */
export const payFx = {
  baseAmount: {
    receive: '收款金额（公司本位币）',
    pay: '付款金额（公司本位币）',
    internalTransfer: '转账金额（公司本位币）',
  },
  journals: '汇兑损益',
  notBooked: '此单据的汇兑损益凭证尚未生成。',
  retry: '重新运行',
  retryFailed: '无法生成汇兑损益凭证。请检查公司设置中的损益科目后重试。',
};

/** 汇率重估页面（`accounting.revaluation`）。 */
export const revaluation = {
  new: '添加重估单',
  newTitle: '新建汇率重估单',
  created: '已创建重估单',
  createFailed: '无法创建重估单',
  infoTab: '信息',
  cancelNote: '作废重估单不会作废由它生成的凭证。',
  getEntries: '获取明细',
  noRows: '点击“获取明细”，取得截至该日有汇兑差额的外币科目。',
  allowanceHint: '可接受的最大舍入损失，0 到小于 1。',
  makeJournals: '生成凭证',
  reverse: '冲回',
  journals: '凭证',
  failed: '操作未完成，请稍后再试。',
  save: '保存草稿',
  saveApprove: '保存并审核',
  col: {
    balance: '余额',
    currentRate: '原汇率',
    newRate: '新汇率',
    gainLoss: '损益',
  },
};

/** 银行保函页面（`accounting.guaranteeScreen`）。 */
export const guaranteeScreen = {
  new: '添加保函',
  newTitle: '新建银行保函',
  created: '已创建保函',
  createFailed: '无法创建保函',
  infoTab: '信息',
  cancelNote: '作废保函不影响账簿，因为保函不记账。',
  bank: '银行',
  margin: '保证金与费用',
  save: '保存草稿',
  saveApprove: '保存并审核',
};
