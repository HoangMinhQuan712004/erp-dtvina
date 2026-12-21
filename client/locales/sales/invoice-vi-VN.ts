/** Hoá đơn bán, phần đợt 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md): tiêu đề trường riêng của Bán hàng, lỗi và cảnh báo. */
export const invoice = {
  docs: {
    salesInvoice: {
      fields: {
        updateStock: 'Xuất kho luôn',
        setWarehouse: 'Kho xuất',
        salesOrder: 'Đơn bán',
        deliveryNote: 'Phiếu giao hàng',
        updateOrderInvoiced: 'Trừ vào đơn bán',
        costOfGoods: 'Giá vốn hàng bán',
        soDetail: 'Dòng đơn bán',
        dnDetail: 'Dòng phiếu giao',
        warehouse: 'Kho xuất',
        batchNo: 'Lô',
        serialNo: 'Sê-ri',
        incomingRate: 'Giá vốn',
        deliveredQty: 'Đã giao',
        expenseAccount: 'Tài khoản giá vốn',
      },
    },
  },
  errors: {
    SALES_DELIVERY_REQUIRED:
      'Cần có phiếu giao hàng cho {{item}}: lập hoá đơn từ phiếu giao, hoặc chọn xuất kho luôn.',
    SALES_UPDATE_STOCK_WITH_DN:
      'Hoá đơn đã xuất kho luôn thì không chọn phiếu giao hàng đã xuất kho ({{list}}).',
    SALES_DELIVERY_NOT_APPROVED:
      'Phiếu giao hàng {{number}} chưa xác nhận hoặc đã huỷ, chưa lập hoá đơn được.',
    SALES_DELIVERY_CLOSED:
      'Phiếu giao hàng {{number}} đã đóng, không lập hoá đơn được.',
    SALES_DELIVERY_BILLED:
      'Dòng của phiếu giao hàng {{number}} đã có hoá đơn khác.',
    SALES_OVER_INVOICED:
      '{{item}}: lập hoá đơn {{qty}} vượt số còn lại ({{remaining}}).',
    SALES_TAX_NOT_ALLOWED:
      'Hoá đơn này không tách thuế GTGT: bỏ dòng thuế GTGT.',
    SALES_INVOICE_LINE_MISMATCH:
      'Dòng hoá đơn không khớp với dòng của đơn bán hoặc phiếu giao hàng.',
  },
  screens: {
    invoice: {
      makeFromOrder: 'Hoá đơn bán hàng',
      makeFromNote: 'Hoá đơn bán hàng',
      sources: {
        take: 'Lấy dòng từ',
        eyebrow: 'Hoá đơn bán hàng',
        add: 'Thêm dòng',
        hint: 'Chọn phiếu giao hàng hoặc đơn bán còn hàng chưa lập hoá đơn. Mỗi dòng lấy số còn lại.',
        deliveryNote: 'Phiếu giao hàng',
        salesOrder: 'Đơn bán',
        lines: '{{count}} dòng còn lại',
      },
      chain: {
        order: 'Đơn bán',
        note: 'Phiếu giao',
        customer: 'Khách hàng',
        deliveredOn: 'Ngày giao',
      },
      notices: {
        undelivered:
          'Đơn {{order}} còn {{list}} chưa giao. Hoá đơn này chỉ lập cho hàng đã giao ở {{notes}}.',
        lateHead: 'Hoá đơn lập sau ngày giao {{days}} ngày.',
        lateBody:
          'Phiếu giao {{number}} giao hàng ngày {{left}}, hoá đơn ngày {{day}}. Nghị định 254/2026 Điều 9 khoản 1: thời điểm lập hoá đơn bán hàng hoá là thời điểm chuyển giao quyền sở hữu hoặc quyền sử dụng hàng hoá cho người mua, không phân biệt đã thu tiền hay chưa.',
        notMovedHead: 'Hàng chưa rời kho.',
        notMovedBody:
          'Hoá đơn không xuất kho và chưa có phiếu giao hàng cho: {{items}}.',
        rateHead: 'Đơn giá khác đơn bán.',
        rateBody: 'Đơn giá của {{items}} khác đơn giá trên đơn bán.',
        onlyWarning: 'Đây chỉ là cảnh báo, vẫn xác nhận được.',
      },
      head: {
        invoiceDate: 'Ngày hoá đơn',
        dueDate: 'Hạn thu',
        dueDateHint: '{{days}} ngày từ ngày hoá đơn',
        currency: 'Loại tiền',
        note: 'Ghi chú',
        notePlaceholder: 'Gõ cho khách',
        taxMode: 'Cách ghi thuế',
        taxModeHint: 'Theo công ty, không đổi được',
        takesStock: 'Kiêm xuất kho',
        warehouse: 'Kho xuất',
      },
      columns: {
        onHand: 'Tồn ở kho',
        deliveryNote: 'Phiếu giao',
        grandTotal: 'Tổng cộng',
        outstandingAmount: 'Còn phải thu',
      },
      bar: { summary: '{{count}} dòng hàng', saveDraft: 'Lưu nháp' },
      totals: { receivable: 'Còn phải thu' },
      pay: {
        amount: 'Số tiền thu',
        now: 'Thu tiền luôn',
        source: 'Nguồn tiền',
        cash: 'Tiền mặt',
        whole: 'Để trống là thu đủ {{amount}}',
      },
      journal: {
        posted: 'Bút toán đã ghi',
        title: 'Bút toán khi xác nhận',
        debit: 'Nợ',
        credit: 'Có',
        none: 'Chưa có dòng hàng để lập bút toán.',
        unbalanced: 'Bút toán chưa cân: Nợ {{debit}}, Có {{credit}}.',
      },
      paymentNotice: {
        paid: 'Thu đủ ngày {{day}}.',
        early: 'Sớm {{days}} ngày so với hạn.',
        late: 'Trễ {{days}} ngày so với hạn.',
        overdueHead: 'Quá hạn thu {{days}} ngày.',
        overdueBody: '{{customer}} còn {{count}} hoá đơn quá hạn, cộng {{total}} đ.',
      },
      groups: { payment: 'Thanh toán' },
      taxModePlain: 'Không tách thuế',
      plainNote:
        'Công ty nộp thuế giá trị gia tăng theo phương pháp trực tiếp nên lập hoá đơn bán hàng: giá đã gồm thuế, không có dòng thuế giá trị gia tăng.',
      einvoice: {
        labels: {
          einvoiceStatus: 'Trạng thái',
          einvoiceKind: 'Loại',
          einvoiceTemplateCode: 'Ký hiệu mẫu số',
          einvoiceSeries: 'Ký hiệu',
          einvoiceNumber: 'Số hoá đơn',
          einvoiceTaxCode: 'Mã của cơ quan thuế',
          einvoiceIssuedAt: 'Thời điểm lập',
          einvoiceSignedAt: 'Thời điểm ký số',
        },
        title: 'Hoá đơn điện tử',
        draftNote:
          'Ghi số sau khi xác nhận và phát hành. Chưa nối nhà cung cấp hoá đơn điện tử.',
        viewNote: 'Ghi tay. Chưa nối nhà cung cấp hoá đơn điện tử.',
      },
    },
  },
  warnings: {
    SALES_STOCK_NOT_MOVED:
      'Hàng chưa rời kho: hoá đơn không xuất kho và chưa có phiếu giao hàng.',
    SALES_LATE_INVOICE: 'Hoá đơn lập chậm so với ngày giao hàng.',
    SALES_RATE_CHANGED: 'Đơn giá khác đơn giá trên đơn bán.',
  },
} as const;
