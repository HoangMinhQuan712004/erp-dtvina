/** Hoá đơn bán, phần đợt 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md): tiêu đề trường riêng của Bán hàng, lỗi và cảnh báo. */
export const invoice = {
  docs: {
    salesInvoice: {
      fields: {
        updateStock: '同时出库',
        setWarehouse: '出库仓库',
        businessLocation: '经营地点',
        taxIndustryGroup: '计税行业组',
        salesOrder: '销售订单',
        deliveryNote: '发货单',
        updateOrderInvoiced: '冲减订单',
        costOfGoods: '销货成本',
        soDetail: '订单行',
        dnDetail: '发货单行',
        warehouse: '出库仓库',
        batchNo: '批次',
        serialNo: '序列号',
        incomingRate: '成本单价',
        deliveredQty: '已发货',
        expenseAccount: '成本科目',
        returnReason: '退货原因',
        returnKind: '退回方式',
        einvoiceRefNumber: '被调整发票号',
        einvoiceRefSeries: '被调整发票系列',
        einvoiceRefDate: '被调整发票日期',
        progressReturned: '已退回 (%)',
        returnedQty: '已退回',
      },
      options: {
        returnKind: { goods: '退货', discount: '折让' },
      },
    },
  },
  errors: {
    SALES_RETURN_QTY_EXCEEDS:
      '{{item}}：最多还可退 {{remaining}}（已售或已发 {{delivered}}）。',
    SALES_RETURN_RATE_EXCEEDS: '{{item}}：退货单价不能高于售价 {{rate}}。',
    SALES_RETURN_NEEDS_WAREHOUSE: '{{item}}：请选择收回货物的仓库。',
    SALES_RETURN_AGAINST_CANCELLED: '单据 {{number}} 已取消，不能退货。',
    SALES_RETURN_NEGATIVE_ONLY: '{{item}}：退货数量必须为负数。',
    SALES_RETURN_SOURCE:
      '单据 {{number}} 未确认、已取消或本身是退货单，不能据此退货。',
    SALES_RETURN_REASON: '请填写退货原因。',
    SALES_RETURN_DATE: '退货日期不能早于原单据日期。',
    SALES_RETURN_PAIR:
      '此退货单与退货发票 {{number}} 一起生成：取消发票时本单一并取消。',
    SALES_RETURN_BATCH: '{{item}}：请在已发出的批次中选择退回的批次。',
    SALES_RETURN_FLOW:
      '发货单需走审批流程：请先建立退货单，审批通过后再确认退货发票。',
    SALES_RETURN_SERIALS: '{{item}}：请在已发出的序列号中选择 {{qty}} 个。',
    SALES_RETURN_DISCOUNT_EXCEEDS:
      '{{item}}：折让不能超过该行剩余价值（{{remaining}}）。',
    SALES_RETURN_STOCK_OFF: '原发票未出库：请用退货发货单退回货物。',
    SALES_DELIVERY_REQUIRED:
      '{{item}} 必须有发货单：请从发货单开发票，或随发票出库。',
    SALES_UPDATE_STOCK_WITH_DN:
      '随发票出库的发票不能选择已出库的发货单（{{list}}）。',
    SALES_DELIVERY_NOT_APPROVED:
      '发货单 {{number}} 未确认或已作废，暂不能开发票。',
    SALES_ORDER_CLOSED_UNDELIVERED:
      '订单 {{number}} 已关闭，未发货的货物不能开票。请先重新打开订单。',
    SALES_ORDER_PAUSED_UNDELIVERED:
      '订单 {{number}} 已暂停，未发货的货物不能开票。请先恢复订单。',
    SALES_DELIVERY_CLOSED: '发货单 {{number}} 已关闭，不能开发票。',
    SALES_DELIVERY_BILLED: '发货单 {{number}} 的行已被另一张发票开过。',
    SALES_OVER_INVOICED:
      '{{item}}：开票 {{qty}} 超过剩余数量（{{remaining}}）。',
    SALES_TAX_NOT_ALLOWED: '该发票不分列增值税：请删除增值税行。',
    SALES_INVOICE_LINE_MISMATCH: '发票行与订单或发货单的行不一致。',
  },
  screens: {
    invoice: {
      makeFromOrder: '销售发票',
      makeFromNote: '销售发票',
      sources: {
        stoppedClosed:
          '订单 {{number}} 已关闭，未发货的货物不能开票。请先重新打开订单。',
        stoppedPaused:
          '订单 {{number}} 已暂停，未发货的货物不能开票。请先恢复订单。',
        take: '选取行来自',
        eyebrow: '销售发票',
        add: '添加行',
        hint: '选择仍有货物未开票的发货单或销售订单，每行取剩余数量。',
        deliveryNote: '发货单',
        salesOrder: '销售订单',
        lines: '剩余 {{count}} 行',
      },
      chain: {
        order: '销售订单',
        note: '发货单',
        customer: '客户',
        deliveredOn: '发货日期',
      },
      notices: {
        undelivered:
          '订单 {{order}} 还有 {{list}} 未发货。本发票只开已在 {{notes}} 发出的货物。',
        lateHead: '发票比发货日晚 {{days}} 天。',
        lateBody:
          '发货单 {{number}} 于 {{left}} 发货，发票日期为 {{day}}。第254/2026号议定第9条第1款：销售货物的发票在货物所有权或使用权转移给买方时开具，不论是否已收款。',
        notMovedHead: '货物尚未出库。',
        notMovedBody: '没有发货单：{{items}}。',
        more: '查看',
        less: '收起',
        rateHead: '单价与订单不同。',
        rateBody: '{{items}} 的单价与销售订单不同。',
        onlyWarning: '这只是警告，仍可确认。',
      },
      head: {
        invoiceDate: '发票日期',
        dueDate: '收款期限',
        dueDateHint: '自发票日起 {{days}} 天',
        currency: '币种',
        note: '备注',
        notePlaceholder: '写给客户',
        taxMode: '计税方式',
        taxModeHint: '由公司决定，不能更改',
        businessLocation: '销售地点',
        businessLocationHint: '留空则取总部',
        businessLocationEmpty: '选择地点',
        takesStock: '同时出库',
        warehouse: '出库仓库',
      },
      columns: {
        onHand: '库存',
        deliveryNote: '发货单',
        grandTotal: '合计',
        outstandingAmount: '应收',
      },
      bar: { summary: '{{count}} 行', saveDraft: '保存草稿' },
      totals: { receivable: '应收余额' },
      pay: {
        amount: '收款金额',
        now: '当场收款',
        source: '收款方式',
        cash: '现金',
        whole: '留空则收取全部 {{amount}}',
      },
      journal: {
        posted: '已记账分录',
        title: '确认时的分录',
        debit: '借',
        credit: '贷',
        none: '还没有商品行，无法生成分录。',
        noContra: 'TT133 没有 521 账户，因此直接冲减 {{account}}。',
        unbalanced: '分录尚未平衡：借 {{debit}}，贷 {{credit}}。',
      },
      paymentNotice: {
        paid: '{{day}} 已收齐。',
        early: '比到期日早 {{days}} 天。',
        late: '比到期日晚 {{days}} 天。',
        overdueHead: '已逾期 {{days}} 天。',
        overdueBody: '{{customer}} 有 {{count}} 张逾期发票，共 {{total}}。',
      },
      groups: { payment: '付款', rare: '不常用' },
      taxModePlain: '不单列税额',
      plainNote:
        '公司按直接法缴纳增值税，因此开具销售发票：价格已含税，没有增值税行。',
      einvoice: {
        labels: {
          einvoiceStatus: '状态',
          einvoiceKind: '类型',
          einvoiceTemplateCode: '模板符号',
          einvoiceSeries: '系列',
          einvoiceNumber: '发票号',
          einvoiceTaxCode: '税务机关代码',
          einvoiceIssuedAt: '开具时间',
          einvoiceSignedAt: '签章时间',
        },
        title: '电子发票',
        draftNote: '确认并开具后录入发票号。尚未连接电子发票服务商。',
        viewNote: '手工录入。尚未连接电子发票服务商。',
      },
    },
  },
  warnings: {
    SALES_STOCK_NOT_MOVED: '货物尚未出库：发票不出库，也没有发货单。',
    SALES_LATE_INVOICE: '开票日期晚于发货日期。',
    SALES_RATE_CHANGED: '单价与订单不同。',
  },
} as const;
