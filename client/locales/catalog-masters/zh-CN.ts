/** ERPNext 与 Frappe 提供的通用主数据：语言、国家、细分市场、行业、计量单位类别、信头、打印标题、条款与条件（负责人 2026-12-01 的指示），以及两种发票的打印栏位。 */

export const catalogTypes = {
  language: '语言',
  country: '国家',
  marketSegment: '细分市场',
  industryType: '行业',
  batch: '批次',
  uomCategory: '计量单位类别',
  letterHead: '信头',
  printHeading: '打印标题',
  termsAndConditions: '条款与条件',
  company: '公司',
};

export const catalogScreens = {
  language: {
    title: '打印语言',
    description: '客户、供应商和打印单据可用的语言。',
    new: '添加语言',
    newTitle: '新建语言',
    emptyTitle: '还没有语言',
    emptyText: '添加语言，以便在客户、供应商和发票上选择。',
  },
  country: {
    title: '国家',
    description: '地址、供应商和公司所在的国家。',
    new: '添加国家',
    newTitle: '新建国家',
    emptyTitle: '还没有国家',
    emptyText: '添加国家，以便在供应商和公司上选择。',
  },
  marketSegment: {
    title: '细分市场',
    description: '客户所属的市场部分。',
    new: '添加细分市场',
    newTitle: '新建细分市场',
    emptyTitle: '还没有细分市场',
    emptyText: '添加细分市场来给客户分类。',
  },
  industryType: {
    title: '行业',
    description: '客户的经营行业。',
    new: '添加行业',
    newTitle: '新建行业',
    emptyTitle: '还没有行业',
    emptyText: '添加行业来给客户分类。',
  },
  batch: {
    title: '批次',
    description: '物料的批次，由入库单产生；每个批次一个价格。',
    new: '添加批次',
    newTitle: '新建批次',
    emptyTitle: '还没有批次',
    emptyText: '入库按批次管理的物料时会产生批次。',
  },
  uomCategory: {
    title: '计量单位类别',
    description: '计量单位的分组，例如长度或重量。',
    new: '添加计量单位类别',
    newTitle: '新建计量单位类别',
    emptyTitle: '还没有计量单位类别',
    emptyText: '添加类别来给计量单位分组。',
  },
  letterHead: {
    title: '信头',
    description: '发票上打印的页眉和页脚：图片或 HTML。',
    new: '添加信头',
    newTitle: '新建信头',
    emptyTitle: '还没有信头',
    emptyText: '添加信头，在单据上打印公司标志和地址。',
  },
  printHeading: {
    title: '打印标题',
    description: '单据上打印的标题，代替默认标题。',
    new: '添加打印标题',
    newTitle: '新建打印标题',
    emptyTitle: '还没有打印标题',
    emptyText: '添加打印标题，以便在发票上选择。',
  },
  termsAndConditions: {
    title: '条款与条件',
    description: '标准条款，选择后会填入发票。',
    new: '添加条款',
    newTitle: '新建条款与条件',
    emptyTitle: '还没有条款与条件',
    emptyText: '添加条款，以便在发票上选择。',
  },
};

export const catalogFields = {
  languageName: '语言名称',
  flag: '旗帜',
  basedOn: '基于',
  dateFormat: '日期格式',
  timeFormat: '时间格式',
  firstDayOfTheWeek: '每周第一天',
  countryCode: '国家代码',
  timeZones: '时区',
  letterHeadFor: '信头用于',
  source: '页眉来源',
  footerSource: '页脚来源',
  align: '页眉对齐',
  image: '页眉图片',
  imageWidth: '图片宽度',
  imageHeight: '图片高度',
  content: '页眉 HTML',
  customCss: '页眉 CSS',
  headerScript: '页眉脚本',
  footerAlign: '页脚对齐',
  footerImage: '页脚图片',
  footerImageWidth: '图片宽度',
  footerImageHeight: '图片高度',
  footer: '页脚 HTML',
  footerScript: '页脚脚本',
  selling: '销售',
  buying: '采购',
  terms: '条款内容',
  copyAttachmentsToTransaction: '把附件复制到发票',
  category: '类别',
  language: '语言',
  marketSegment: '细分市场',
  industry: '行业',
  country: '国家',
};

export const catalogOptions = {
  dateFormat: {
    yearMonthDayDash: 'yyyy-mm-dd',
    dayMonthYearDash: 'dd-mm-yyyy',
    dayMonthYearSlash: 'dd/mm/yyyy',
    dayMonthYearDot: 'dd.mm.yyyy',
    monthDayYearSlash: 'mm/dd/yyyy',
    monthDayYearDash: 'mm-dd-yyyy',
  },
  timeFormat: {
    hoursMinutesSeconds: 'HH:mm:ss',
    hoursMinutes: 'HH:mm',
  },
  firstDayOfTheWeek: {
    sunday: '星期日',
    monday: '星期一',
    tuesday: '星期二',
    wednesday: '星期三',
    thursday: '星期四',
    friday: '星期五',
    saturday: '星期六',
  },
  letterHeadFor: { docType: '单据', report: '报表' },
  source: { image: '图片', html: 'HTML' },
  footerSource: { image: '图片', html: 'HTML' },
  align: { left: '左', right: '右', center: '居中' },
  footerAlign: { left: '左', right: '右', center: '居中' },
};

export const catalogGroups = {
  accountingLocale: '打印与语言',
};

export const catalogHints = {
  itemFixedAssetLocked:
    '固定资产不按库存管理。要使用，请把类型改为服务并选择资产类别。',
  financialNoteForm:
    '留空则编制年度附注。编制某一季度的中期附注时，请选择 B09a-DN。',
  fiscalYearBasis:
    '微型企业编制专用报表。认定标准：第80/2021/ND-CP号议定第5条。',
  accountOriginalTerm:
    '从投资日或费用发生日到到期日的月数。仅现金等价物（3 个月以内）和待摊费用需要填写。',
  accountProvisionFor:
    '本准备所对应的资产科目编号，例如 2281。准备金随该资产归入短期或长期行。',
  accountCashFlowRole:
    '选择通过此科目支付的款项在现金流量表中的项目：利息支出、投资或筹资。',
  accountRestricted:
    '公司不能自由使用的现金或存款。余额从货币资金转入其他流动资产。',
  accountLiability: '发行方必须回购的优先股：属于负债，而非权益。',
  languageCode: '语言代码，例如 vi 或 en-US。它就是这条记录的名称。',
  termsTitle: '条款的标题，选择时显示。',
};

export const formGroups = {
  formats: '格式',
  letterHeader: '页眉',
  letterFooter: '页脚',
};

export const formImage = {
  none: '没有图片',
  pick: '选择图片',
  change: '更换图片',
  remove: '移除',
  notImage: '文件必须是 PNG、JPEG、WebP 或 GIF 图片。',
  tooBig: '图片超过 300 KB。',
};

export const errors = {
  ACCOUNTING_LANGUAGE_CODE:
    '语言代码由字母组成，可含连字符或下划线，例如 vi 或 en-US。',
  ACCOUNTING_COUNTRY_CODE: '国家代码必须是某个国家的两位 ISO 3166 代码。',
  ACCOUNTING_LETTER_HEAD_DISABLED_DEFAULT: '已停用的信头不能作为默认信头。',
  ACCOUNTING_TERMS_NO_MODULE: '使用中的条款必须适用于销售、采购或两者。',
  ACCOUNTING_TERMS_TEMPLATE:
    '条款中含有应用无法填写的内容：只支持双大括号之间的栏位名称。',
  ACCOUNTING_TERMS_DISABLED: '条款 {{name}} 已停用。',
  ACCOUNTING_TERMS_NOT_APPLICABLE: '条款 {{name}} 不适用于此类单据。',
};

export const invoiceFields = {
  tcName: '条款与条件',
  terms: '条款内容',
  letterHead: '信头',
  groupSameItems: '打印时合并相同商品',
  selectPrintHeading: '打印标题',
  language: '打印语言',
};

export const invoiceMessages = {
  printTitle: '打印与条款',
};
