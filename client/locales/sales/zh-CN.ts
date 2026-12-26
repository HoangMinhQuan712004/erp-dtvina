import { delivery, deliveryShort } from './delivery-zh-CN.js';
import { invoice } from './invoice-zh-CN.js';
import { returns } from './returns-zh-CN.js';
import { salesCollectErrors } from './collect-zh-CN.js';
import { selling } from './selling-zh-CN.js';

export const sales = {
  deliveryShort,
  customerShort: {
    noLimit: '不限额',
    keep: '保留类型和客户组',
    changed_one: '已修改 {{count}} 项',
    changed_other: '已修改 {{count}} 项',
  },
  report: {
    customer: '客户',
    sliceCountSummary: '此区间内有 {{count}} 位客户',
    backToSummary: '返回全部客户汇总',
    groupByTitle: '按客户分组',
    groupBy: '把发票归到各客户名下',
    parties: '已选客户',
    groupParty: '按客户分组',
    emptyText: '没有符合筛选条件的客户。',
    pageOf: '第 {{page}} 页，共 {{count}} 页，{{total}} 位客户',
    hideZeroHint: '隐藏没有余额也没有发生额的客户。',
  },
  payment: {
    listTitle: '收款',
    newTitle: '新建收款单',
    searchPlaceholder: '搜索单号、客户、参考号',
    party: '客户',
    partyBank: '客户银行账户',
    takeNeedsParty: '请先选择客户，再获取未结发票。',
    new: '新建收款单',
    emptyTitle: '暂无收款单',
    emptyText: '客户付款时新建收款单。',
    noCreate: '你无权新建收款单。',
    sourceReceive: '收款至',
    sourcePay: '付款自',
    groupMoney: '资金来源',
    cash: '现金',
  },
  returns,
  docs: {
    ...selling.docs,
    ...delivery.docs,
    ...invoice.docs,
  },
  errors: {
    ...selling.errors,
    ...invoice.errors,
    ...salesCollectErrors,
    SALES_CREDIT_LIMIT_EXCEEDED_manager:
      '客户 {{customerName}} 超出信用额度（{{outstanding}}/{{limit}}）。需要销售模块“管理”级别的人员确认。',
    SALES_CREDIT_LIMIT_BLOCKED_manager:
      '客户 {{customerName}} 超出信用额度。需要销售模块“管理”级别的人员确认。',
    SALES_CREDIT_LIMIT_EXCEEDED_approval:
      '客户将欠款 {{outstanding}}，信用额度 {{limit}}。可超额批准的人员：{{names}}。',
    SALES_CREDIT_LIMIT_EXCEEDED:
      '客户 {{customerName}} 超出信用额度（{{outstanding}}/{{limit}}）。需信用控制人确认。',
    SALES_CREDIT_LIMIT_BLOCKED:
      '客户 {{customerName}} 超出信用额度。需信用控制人确认。',
    EINVOICE_NUMBER_TAKEN: '该电子发票号码已用于相同的模板和符号。',
    SALES_SETUP_INCOMPLETE: '销售尚未设置完成。请管理员检查公司设置。',
  },
  screens: {
    ...selling.screens,
    ...delivery.screens,
    ...invoice.screens,
    delivery: delivery.screens.delivery,
    groups: { ...selling.screens.groups, ...delivery.screens.groups },
  },
  warnings: invoice.warnings,
  home: selling.home,
  permissions: {
    section: '销售',
    settings: '销售设置',
    reports: '销售报表和应收账款',
    actions: {
      view: '查看',
      read: '查看',
      update: '编辑',
    },
  },
};

/** Electronic-invoice columns of the sales invoice (docs/design/ban-hang-fields/dot-0-nen.md 4). */
export const invoiceFields = {
  einvoiceStatus: '电子发票状态',
  einvoiceKind: '电子发票类型',
  einvoiceTemplateCode: '发票模板符号',
  einvoiceSeries: '发票符号',
  einvoiceNumber: '发票号码',
  einvoiceTaxCode: '税务机关代码',
  einvoiceIssuedAt: '开具时间',
  einvoiceSignedAt: '签章时间',
  einvoiceProvider: '电子发票服务商',
  taxMode: '税额记录方式',
};

export const invoiceOptions = {
  einvoiceStatus: {
    none: '无',
    draft: '草稿',
    issued: '已开具',
    cancelled: '已作废',
    adjusted: '已调整',
    replaced: '已替换',
  },
  einvoiceKind: {
    original: '原始',
    adjustment: '调整',
    replacement: '替换',
  },
  taxMode: {
    vat: '单独列示增值税',
    plain: '不单独列税',
  },
};
