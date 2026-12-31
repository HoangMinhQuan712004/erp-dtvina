import { mergeLocale } from '../../../locales/manufacturing/merge.js';
import { activityZh } from '../activity/locales/zh-CN.js';
import { cashZh } from '../cash/locales/zh-CN.js';
import { contractZh } from '../contract/locales/zh-CN.js';
import { costingZh } from '../costing/locales/zh-CN.js';
import { customerZh } from '../customer/locales/zh-CN.js';
import { filesZh } from '../files-words.js';
import { itemSpecsZh } from '../item-specs/locales/zh-CN.js';
import { orderZh } from '../order/locales/zh-CN.js';
import { outputZh } from '../output/locales/zh-CN.js';
import { machinesZh } from '../machines/locales/zh-CN.js';
import { overviewZh } from '../overview/locales/zh-CN.js';
import { planZh } from '../plan/locales/zh-CN.js';
import { stockZh } from '../stock/locales/zh-CN.js';
import { qualityZh } from '../quality/locales/zh-CN.js';

/** The words no part of the CRM has to itself. */
const own = {
  appearance: { themes: { dtvina: 'DT Vina' } },
  // The menu (`client/project/dtvina/shell/menu.ts`).
  dtvMenu: {
    waiting: '{{name}}，{{total}} 项待处理',
    groups: {
      overview: '总览',
      crm: '客户关系',
      production: '生产',
      machines: '设备',
      quality: '质量',
      stock: '库存',
      buying: '采购',
      finance: '财务',
      system: '系统',
    },
    rows: {
      home: '首页',
      work: '待办事项',
      inbox: '收件箱',
      businessOverview: '销售概览',
      sales: '销售看板',
      customers: '客户',
      activities: '工作日历',
      products: '产品',
      costings: '成本核算',
      quotations: '报价单',
      contracts: '合同',
      orders: '订单',
      customerGroups: '客户组',
      manufacturing: '生产看板',
      plan: '生产计划',
      workOrders: '生产工单',
      shopPapers: '车间单据',
      methods: '物料清单与工艺',
      productionReports: '生产报表',
      machines: '设备清单',
      upkeep: '保养与维修',
      inspections: '质检单',
      defects: '生产缺陷',
      defectReport: '缺陷报告',
      stock: '仓库看板',
      onHand: '现有库存',
      slips: '出入库单',
      materials: '原材料',
      counts: '盘点',
      warehouses: '仓库清单',
      itemGroups: '物料组',
      itemAttributes: '物料属性',
      uoms: '计量单位',
      stockReports: '库存报表',
      purchasing: '采购看板',
      requests: '采购申请',
      purchaseOrders: '采购订单',
      suppliers: '供应商',
      receivables: '应收账款',
      payables: '应付账款',
      moneyIn: '收款单',
      moneyOut: '付款单',
      cashBook: '资金账',
      settings: '系统设置',
      users: '用户',
      roles: '角色',
      numbering: '编号',
      printTemplates: '打印模板',
      auditLog: '日志',
      sellingSettings: '销售设置',
      buyingSettings: '采购设置',
      stockSettings: '仓库设置',
      manufacturingSettings: '生产设置',
    },
    // The pages under one row, as tabs over each (`shell/tabs.ts`).
    tabs: {
      repairs: '维修',
      maintenances: '保养计划',
      maintenanceLogs: '保养记录',
      receipts: '入库单',
      issues: '出库单',
      otherEntries: '调拨及其他',
      transfers: '领料',
      entries: '成品入库',
      boms: '物料清单',
      routings: '工艺路线',
      operations: '工序',
      workstations: '工作站',
    },
  },
  // The first page (`client/project/dtvina/home/`).
  dtvHome: {
    shortcuts: '常用操作',
    work: '待办事项',
    all: '查看全部',
    actions: {
      salesOrder: '新建销售订单',
      purchaseOrder: '新建采购订单',
      receipt: '入库',
      issue: '出库',
      workOrders: '生产工单',
    },
  },
  dtvGoods: {
    // In place of a closed paper no slip stands for (`client/project/dtvina/slip-forward.tsx`).
    forward: {
      title: '没有可打开的单据',
      text: '这是期初欠款，或者您无权查看该单据。',
    },
    receipt: {
      make: '入库',
      newTitle: '新建入库单',
      new: '新建入库单',
      done: '已入库',
      empty: '还没有入库单',
      emptyHint: '打开采购订单后点击“入库”，或为无订单的货物新建入库单。',
    },
    issue: {
      make: '出库',
      newTitle: '新建出库单',
      new: '新建出库单',
      done: '已出库',
      empty: '还没有出库单',
      emptyHint: '打开销售订单后点击“出库”，或为无订单的货物新建出库单。',
    },
    list: { search: '单号、备注' },
    form: {
      saveDraft: '保存草稿',
      saved: '已保存 {{number}}',
      saveFailed: '未能保存，请重试。',
      saveFirstFailed: '草稿未保存，因此未确认。',
      orderFailed: '无法读取该订单的货物。',
      takenAlready:
        '这些货物刚被其他单据出完。请重新打开订单查看还有什么待交。',
      nothingLeft: '该订单没有待处理的货物：已确认的单据已覆盖全部数量。',
      pickItem: '选择物料',
      pickWarehouse: '选择仓库',
      pickCustomer: '选择客户',
      noSupplier: '无供应商',
      openOrder: '打开订单',
      followHead: '同单据仓库',
      addLine: '添加行',
      rowLabel: '第 {{number}} 行',
      lineError: '第 {{row}} 行，{{field}}：{{message}}',
      overOrder: '超过订单的剩余数量。',
      mayIssue: '此行最多可出库 {{left}}。',
      mayReceive: '此行最多可入库 {{left}}。',
      goods: '货款',
      vat: '增值税',
      estimate: '估算，未扣订单折扣',
      total: '合计',
      empty: {
        address: '按客户地址',
        remarks: '添加备注',
      },
      columns: {
        item: '物料',
        left: '待处理',
        qty: '数量',
        uom: '单位',
        stock: '库存',
        rate: '单价',
        vatPercent: '税率 %',
        amount: '金额',
        warehouse: '单独仓库',
      },
    },
    noPage: {
      title: '此页面暂未启用',
      text: '系统会自动记录这一部分，或在后续提供单独的页面。',
    },
    opening: {
      title: '期初欠款，没有单据',
      text: '该款项是启用系统之前录入的，金额和到期日请查看期初欠款表。',
    },
    dtvGoodsReceipt: {
      title: '入库单',
      lines: { items: '入库货物' },
      fields: {
        postingDate: '入库日期',
        supplierId: '供应商',
        purchaseOrderId: '采购订单',
        warehouseId: '入库仓库',
        remarks: '备注',
        totalAmount: '总金额',
        itemId: '货物',
        qty: '数量',
        rate: '单价',
        vatPercent: '增值税 (%)',
        purchaseOrderItemId: '订单行',
      },
    },
    dtvGoodsIssue: {
      title: '出库单',
      lines: { items: '出库货物' },
      fields: {
        postingDate: '出库日期',
        customerId: '客户',
        salesOrderId: '销售订单',
        warehouseId: '出库仓库',
        address: '送货地址',
        remarks: '备注',
        totalAmount: '总金额',
        itemId: '货物',
        qty: '数量',
        rate: '单价',
        vatPercent: '增值税 (%)',
        salesOrderItemId: '订单行',
      },
    },
  },
  docs: {
    errors: {
      ACCOUNTING_DTV_HIDDEN_VOUCHER:
        '此凭证由单据 {{number}} 生成。请取消单据 {{number}},此凭证会随之取消。',
      ACCOUNTING_DTV_NOT_ROUNDING:
        '确认此单后,欠款与订单总额相差 {{difference}},且并非四舍五入所致。订单的税或总额在之前的单据之后有变动:请取消并重做该订单之前的单据。',
      ACCOUNTING_DTV_NO_VAT_TEMPLATE:
        '此行物料有自己的税率模板,且没有 {{rate}}% 的模板。请选择已有的税率,或请管理员添加 {{rate}}% 的模板。',
      ACCOUNTING_DTV_HIDDEN_COPY:
        '此单据属于入库单 {{number}}，不能复制或修订。请新建入库单。',
      ACCOUNTING_DTV_REFERENCE_RESERVED:
        '此参考号由系统保留，请填写其他参考号。',
      ACCOUNTING_DTV_SLIP_PAID:
        '此单据已抵扣预付款或已付款,因此不能取消。请管理员开启“取消发票时解除付款关联”的设置,然后再次取消此单据。',
      ACCOUNTING_DTV_ROUND_OFF_ACCOUNT:
        '公司尚未设置“舍入科目”,无法确认订单的最后一张单据。请在公司页面设置该科目(通常为 811)。',
    },
  },
};

/**
 * The words of DT Vina's own papers (`.agents/rules/project.md`), merged into the language's resource at the paths they name. Each
 * part of the CRM keeps its own in its folder.
 */
export const dtvinaZh = [
  itemSpecsZh,
  costingZh,
  customerZh,
  activityZh,
  contractZh,
  overviewZh,
  orderZh,
  outputZh,
  machinesZh,
  qualityZh,
  planZh,
  stockZh,
  filesZh,
  cashZh,
].reduce<Record<string, unknown>>((all, words) => mergeLocale(all, words), own);
