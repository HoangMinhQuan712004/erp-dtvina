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
  footerIndex: '在“汇率”列表中手工录入的汇率始终保留。',
  on: '开',
  off: '关',
  keySet: '已设置',
  source: {
    short: '汇率来源',
    title: '汇率来源',
    description: '当天没有已保存汇率时从哪里取。手工录入的汇率始终保留。',
  },
  labels: {
    enabled: '使用外部汇率来源',
    serviceProvider: '提供方',
    apiEndpoint: '地址',
    accessKey: '访问密钥',
    reqParams: '发送的参数',
    resultKey: '结果路径',
  },
  hints: {
    enabled: '关闭时缺少汇率会报错，由开单人手工输入。',
    serviceProvider: '选择内置提供方或自定义。',
    apiEndpoint: '由提供方决定。',
    apiEndpointCustom:
      '返回汇率的 https 地址。用 {transaction_date}、{from_currency}、{to_currency} 表示日期和货币对。',
    accessKey: '该提供方需要访问密钥。',
    accessKeySet: '已有密钥；输入新密钥可更换。',
    reqParams: '由提供方决定。',
    reqParamsCustom:
      '每行一个参数，格式 键 = 值。可用 {from_currency}、{to_currency}、{transaction_date}。',
    resultKey: '由提供方决定。',
    resultKeyCustom: '每行一个键，由外到内，指向返回结果中的汇率。',
  },
  vcb: {
    hint: '从 08:30 起每小时自动获取。汇率为电汇买入价与卖出价的平均值。',
    lastFetch: '最近一次获取',
    never: '尚未获取。从 08:30 起每小时获取一次。',
    rates: '单据当前使用的汇率',
    rateLine: '{{currency}} {{rate}}（{{date}}）',
    noRate: '{{currency}} 暂无汇率',
    noCurrency: '尚未启用任何外币',
    using: '单据正在使用 {{date}} 的汇率。',
    usingNone: '尚无汇率，请在单据上手工输入。',
    errors: {
      timeout: 'Vietcombank 响应超时。',
      network: '无法连接 Vietcombank。',
      http: 'Vietcombank 网站返回错误。',
      format: '无法读取 Vietcombank 返回的汇率。',
    },
  },
  providers: {
    'frankfurter.dev': 'frankfurter.dev',
    'exchangerate.host': 'exchangerate.host',
    'frankfurter.dev - v2': 'frankfurter.dev v2',
    Custom: '自定义',
    Vietcombank: 'Vietcombank',
  },
};

/** Ô tiền tệ và tỷ giá của chứng từ. */
export const invoiceFx = {
  rateOfDay: '{{date}} 的汇率',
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
};

/** 汇率重估页面（`accounting.revaluation`）。 */
export const revaluation = {
  new: '添加重估单',
  newTitle: '新建汇率重估单',
  created: '已创建重估单',
  createFailed: '无法创建重估单',
  infoTab: '外币余额',
  getEntries: '获取明细',
  makeJournals: '生成凭证',
  reverse: '冲回',
  journals: '凭证',
  failed: '操作未完成，请稍后再试。',
  save: '保存草稿',
  advance: '预付款',
  includeAdvances: '包括需退回的预付款项',
  col: {
    provisioned: '已计提坏账',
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
  bank: '银行',
  margin: '保证金与费用',
  save: '保存草稿',
};
