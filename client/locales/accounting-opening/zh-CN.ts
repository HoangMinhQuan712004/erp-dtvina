/** 期初往来余额页面（U8）以及单据上的两条提示：结账日期、信用额度。 */

export const messages = {
  title: '期初往来余额',
  description:
    '录入截至开始使用软件当天，客户欠你的款项或你欠供应商的款项。每一行生成一张已审核的发票。',
  createFailed: '发票没有生成。请检查后再试。',
  noAccount: {
    title: '公司还没有期初过渡科目',
    text: '过渡科目用来记录期初欠款的对方科目，使账在期初余额未录完时仍然平衡。请管理员在科目表中新增一个“过渡”类科目，或在每一行选择科目。',
  },
  existing: {
    sales:
      '已有 {{count}} 张期初销售发票，客户欠 {{amount}}。现在生成的会累加进来。',
    purchase:
      '已有 {{count}} 张期初采购发票，你欠供应商 {{amount}}。现在生成的会累加进来。',
  },
  fields: {
    customer: '客户',
    supplier: '供应商',
    partyName: '往来单位名称',
    invoiceNumber: '发票号',
    postingDate: '记账日期',
    dueDate: '到期日',
    outstandingAmount: '欠款金额',
    outstandingAmountHeading: '欠款金额（VND）',
    supplierInvoiceDate: '供应商发票日期',
    temporaryOpeningAccount: '期初过渡科目',
    itemName: '品名',
    qty: '数量',
    costCenter: '成本中心',
  },
  head: {
    type: '发票类型',
    sales: '销售',
    salesText: '客户欠你的钱，记入应收账款',
    purchase: '采购',
    purchaseText: '你欠供应商的钱，记入应付账款',
    createMissingCustomer: '客户不存在时自动创建',
    createMissingSupplier: '供应商不存在时自动创建',
    customerNoun: '客户',
    supplierNoun: '供应商',
    costCenter: '成本中心',
    costCenterNoun: '成本中心',
    supplierGroup: '新供应商所属分组',
    supplierGroupNoun: '供应商分组',
  },
  table: {
    title: '期初欠款',
  },
  addRow: '添加一行',
  rowLabel: '第 {{number}} 行',
  row: {
    accountDefault: '留空则取公司的：{{account}}',
    accountNone: '公司尚无过渡科目，请选择一个',
    accountNoun: '过渡科目',
    costCenterDefault: '留空则取公司默认值',
    newCustomer: '新客户名称',
    newSupplier: '新供应商名称',
  },
  foot: {
    make: '生成 {{count}} 张发票',
    makeNone: '生成发票',
    making: '正在生成…',
  },
  bar: {
    complete: '{{count}} 行完整，合计',
    start: '选择客户并填写欠款金额即可开始',
    startPurchase: '选择供应商并填写欠款金额即可开始',
    rowLacks: '第 {{row}} 行缺少{{what}}',
    others: '（另有 {{count}} 行）',
    customer: '客户',
    supplier: '供应商',
    customerName: '客户名称',
    supplierName: '供应商名称',
    amount: '金额',
    and: '和',
    lacks: '缺少{{what}}',
  },
  help: {
    label: '本页用语的含义',
    invoice: {
      term: '期初发票',
      meaning:
        '用发票重建开始使用软件之前就已存在的欠款。生成后立即审核并记账。',
    },
    sales: {
      term: '销售',
      meaning: '客户欠你的钱，记入应收账款。',
    },
    purchase: {
      term: '采购',
      meaning: '你欠供应商的钱，记入应付账款。',
    },
    temporary: {
      term: '期初过渡科目',
      meaning:
        '用来记录期初欠款的对方科目，使账在期初余额未录完时仍然平衡。留空的行取公司的过渡科目。',
    },
    createMissing: {
      term: '往来单位不存在时自动创建',
      meaning: '开启后，每行只需填名称；列表中还没有的会新建。',
    },
  },
  paste: {
    open: '从 Excel 粘贴',
    title: '从 Excel 粘贴多行',
    intro:
      '在 Excel 中选中行并复制（Ctrl+C），再粘贴到下方（Ctrl+V）。Excel 的每一行生成一张发票。',
    columns: '列的顺序（从左到右）',
    copyHeader: '复制标题行',
    copied: '已复制',
    templateWhy:
      '把这一行粘贴到 Excel 的 A1 单元格即可得到列模板。本页暂无单独的模板文件。',
    label: '已复制的内容',
    hint: '日期写成 31/12/2025，金额写成 1.200.000。如有标题行会被跳过。',
    placeholder: '粘贴到这里',
    read: '读到 {{count}} 行。',
    headerSkipped: '标题行已跳过。',
    unreadable:
      '有 {{count}} 行的日期或金额读不出来；该单元格留空，请在表格中补填。',
    add: '把 {{count}} 行加入表格',
    addNone: '加入表格',
    unmatched: '有 {{count}} 行没找到往来单位，请在表格中重新选择。',
    note: '粘贴后各行在表格里，生成发票前可以先检查。',
  },
  progress: {
    label: '正在生成 {{count}} 张期初发票',
    text: '任务在后台运行，页面保持打开即可。完成后发票会列在下方。',
  },
  change: {
    eyebrow: '更改发票类型',
    toPurchase: '改为采购发票？',
    toSales: '改为销售发票？',
    text: '表格里有 {{count}} 行。更改类型会清空这些行，因为客户和供应商是两份不同的名单。',
    confirm: '清空表格并更改',
    keep: '保持不变',
  },
  results: {
    title: '结果',
    failed: '有 {{count}} 行没能生成',
    failedHint:
      '这些行仍留在表中，原因写在该行上。点一行即可直达问题处。修改后再次生成；已生成的行不会重复生成。',
    row: '表格第 {{row}} 行',
    go: '跳到第 {{row}} 行出错的单元格',
    created: '已生成 {{count}} 张发票',
    announce: '已生成 {{count}} 张发票。',
  },
};

export const guards = {
  frozen: {
    blocked:
      '账期已结账至 {{date}}。可以保存草稿，但这个日期不能审核（过账）。请选择结账日之后的日期。',
    allowed:
      '账期已结账至 {{date}}。你的角色仍可在此记账，仅在必要时修改已结账的数字。',
  },
  credit: {
    eyebrow: '审核 {{number}}',
    titleLimit: '{{customer}} 将超出信用额度',
    titleOverdue: '{{customer}} 的逾期欠款超出允许范围',
    explain:
      '信用额度是客户同一时间最多可以欠的金额。欠款是账上客户尚未付清的合计。',
    limit: '信用额度',
    current: '当前欠款（不含本发票）',
    after: '本发票之后的欠款',
    excess: '超出额度',
    overdue:
      '客户逾期欠款 {{overdue}}，超过允许的 {{threshold}}。逾期指已过到期日仍未付。',
    blockedNote:
      '你不能审核这张发票。请信用管理员审核，或查看账龄并向客户收回部分欠款。',
    allowedNote:
      '你是信用管理员，可以审核。已审核的发票不能修改，只能作废后重做。',
    openAgeing: '打开该客户的账龄',
    approve: '仍然审核',
    close: '关闭',
  },
};
