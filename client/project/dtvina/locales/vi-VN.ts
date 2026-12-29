/** The words of DT Vina's own papers (`.agents/rules/project.md`), merged into the language's resource at the paths they name. */
export const dtvinaVi = {
  dtvGoods: {
    // In place of a closed paper no slip stands for (`client/project/dtvina/slip-forward.tsx`).
    forward: {
      title: 'Không có phiếu để mở',
      text: 'Đây là số nợ đầu kỳ, hoặc bạn chưa được xem phiếu này.',
    },
    noPage: {
      title: 'Màn này chưa dùng ở đây',
      text: 'Thu tiền, trả tiền và thẻ công việc sẽ có màn riêng ở đợt sau.',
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
      ACCOUNTING_DTV_SLIP_PAID:
        'Phiếu này đã được trừ tiền trả trước hoặc đã thanh toán, nên chưa hủy được. Nhờ quản trị bật thiết lập "Gỡ liên kết thanh toán khi huỷ hoá đơn", rồi hủy lại phiếu.',
      ACCOUNTING_DTV_ROUND_OFF_ACCOUNT:
        'Công ty chưa khai "Tài khoản làm tròn" nên chưa duyệt được phiếu cuối của đơn. Vào trang Công ty khai tài khoản đó (thường là 811).',
    },
  },
};
