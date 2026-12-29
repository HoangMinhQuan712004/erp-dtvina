/** The words of DT Vina's own papers (`.agents/rules/project.md`), merged into the language's resource at the paths they name. */
export const dtvinaVi = {
  appearance: { themes: { dtvina: 'DT Vina' } },
  dtvGoods: {
    // In place of a closed paper no slip stands for (`client/project/dtvina/slip-forward.tsx`).
    forward: {
      title: 'Không có phiếu để mở',
      text: 'Đây là số nợ đầu kỳ, hoặc bạn chưa được xem phiếu này.',
    },
    receipt: {
      make: 'Nhập kho',
      newTitle: 'Phiếu nhập kho mới',
      new: 'Lập phiếu nhập',
      done: 'Đã nhập kho',
      empty: 'Chưa có phiếu nhập kho nào',
      emptyHint:
        'Mở đơn mua rồi bấm Nhập kho, hoặc lập phiếu cho hàng không theo đơn.',
    },
    issue: {
      make: 'Xuất kho',
      newTitle: 'Phiếu xuất kho mới',
      new: 'Lập phiếu xuất',
      done: 'Đã xuất kho',
      empty: 'Chưa có phiếu xuất kho nào',
      emptyHint:
        'Mở đơn bán rồi bấm Xuất kho, hoặc lập phiếu cho hàng không theo đơn.',
    },
    list: { search: 'Số phiếu, ghi chú' },
    form: {
      saveDraft: 'Lưu nháp',
      saved: 'Đã lưu {{number}}',
      saveFailed: 'Chưa lưu được phiếu. Thử lại.',
      saveFirstFailed: 'Chưa lưu được nháp nên chưa xác nhận.',
      orderFailed: 'Chưa lấy được hàng của đơn này.',
      nothingLeft:
        'Đơn này không còn hàng chờ: các phiếu đã xác nhận đủ số đặt.',
      pickItem: 'Chọn hàng',
      pickWarehouse: 'Chọn kho',
      pickCustomer: 'Chọn khách hàng',
      noSupplier: 'Không có nhà cung cấp',
      openOrder: 'Mở đơn',
      followHead: 'Theo kho của phiếu',
      addLine: 'Thêm dòng',
      rowLabel: 'Dòng {{number}}',
      lineError: 'Dòng {{row}}, {{field}}: {{message}}',
      goods: 'Tiền hàng',
      vat: 'Thuế GTGT',
      estimate: 'Tạm tính, chưa trừ chiết khấu của đơn',
      total: 'Tổng tiền',
      empty: {
        address: 'Theo địa chỉ của khách',
        remarks: 'Thêm ghi chú',
      },
      columns: {
        item: 'Hàng',
        left: 'Còn chờ',
        qty: 'Số lượng',
        uom: 'ĐVT',
        stock: 'Tồn kho',
        rate: 'Đơn giá',
        vatPercent: 'Thuế %',
        amount: 'Thành tiền',
        warehouse: 'Kho riêng',
      },
    },
    noPage: {
      title: 'Màn này chưa dùng ở đây',
      text: 'Phần mềm tự ghi phần này, hoặc sẽ có màn riêng ở đợt sau.',
    },
    opening: {
      title: 'Nợ đầu kỳ, không có phiếu',
      text: 'Khoản này nhập từ trước khi dùng phần mềm. Số nợ và hạn trả xem ở bảng nợ đầu kỳ.',
    },
    dtvGoodsReceipt: {
      title: 'Phiếu nhập kho',
      lines: { items: 'Hàng nhập' },
      fields: {
        postingDate: 'Ngày nhập',
        supplierId: 'Nhà cung cấp',
        purchaseOrderId: 'Đơn mua',
        warehouseId: 'Kho nhập',
        remarks: 'Ghi chú',
        totalAmount: 'Tổng tiền',
        itemId: 'Hàng',
        qty: 'Số lượng',
        rate: 'Đơn giá',
        vatPercent: 'Thuế GTGT (%)',
        purchaseOrderItemId: 'Dòng đơn mua',
      },
    },
    dtvGoodsIssue: {
      title: 'Phiếu xuất kho',
      lines: { items: 'Hàng xuất' },
      fields: {
        postingDate: 'Ngày xuất',
        customerId: 'Khách hàng',
        salesOrderId: 'Đơn hàng',
        warehouseId: 'Kho xuất',
        address: 'Địa chỉ giao',
        remarks: 'Ghi chú',
        totalAmount: 'Tổng tiền',
        itemId: 'Hàng',
        qty: 'Số lượng',
        rate: 'Đơn giá',
        vatPercent: 'Thuế GTGT (%)',
        salesOrderItemId: 'Dòng đơn hàng',
      },
    },
  },
  docs: {
    errors: {
      ACCOUNTING_DTV_HIDDEN_VOUCHER:
        'Phiếu {{number}} đã tạo chứng từ này. Hãy hủy phiếu {{number}}, chứng từ này sẽ hủy theo.',
      ACCOUNTING_DTV_NOT_ROUNDING:
        'Nhập hoặc xuất phiếu này thì nợ lệch {{difference}} đồng so với tổng đơn, không phải do làm tròn. Đơn đã đổi thuế hoặc tổng tiền sau lần trước: hủy và lập lại các phiếu trước của đơn này.',
      ACCOUNTING_DTV_NO_VAT_TEMPLATE:
        'Vật tư ở dòng này có mẫu thuế riêng, và chưa có mẫu thuế nào ghi {{rate}}%. Chọn mức thuế đã có, hoặc nhờ quản trị thêm mẫu thuế {{rate}}%.',
      ACCOUNTING_DTV_HIDDEN_COPY:
        'Phiếu này thuộc phiếu nhập kho {{number}} nên không sao chép hay sửa đổi được. Hãy lập phiếu nhập kho mới.',
      ACCOUNTING_DTV_REFERENCE_RESERVED:
        'Số tham chiếu này dành riêng cho phần mềm. Hãy ghi số khác.',
      ACCOUNTING_DTV_SLIP_PAID:
        'Phiếu này đã được trừ tiền trả trước hoặc đã thanh toán, nên chưa hủy được. Nhờ quản trị bật thiết lập "Gỡ liên kết thanh toán khi huỷ hoá đơn", rồi hủy lại phiếu.',
      ACCOUNTING_DTV_ROUND_OFF_ACCOUNT:
        'Công ty chưa khai "Tài khoản làm tròn" nên chưa duyệt được phiếu cuối của đơn. Vào trang Công ty khai tài khoản đó (thường là 811).',
    },
  },
};
