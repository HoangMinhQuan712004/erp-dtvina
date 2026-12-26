import { delivery, deliveryShort } from './delivery-vi-VN.js';
import { invoice } from './invoice-vi-VN.js';
import { returns } from './returns-vi-VN.js';
import { salesCollectErrors } from './collect-vi-VN.js';
import { selling } from './selling-vi-VN.js';

/** Từ của riêng Bán hàng (server/sales/access.ts). */
export const sales = {
  deliveryShort,
  customerShort: {
    noLimit: 'Không giới hạn',
    keep: 'Giữ loại và nhóm khách hàng',
    changed_one: 'Đã sửa {{count}} ô',
    changed_other: 'Đã sửa {{count}} ô',
  },
  report: {
    customer: 'Khách hàng',
    sliceCountSummary: '{{count}} khách hàng trong khoảng này',
    backToSummary: 'Về tổng hợp mọi khách hàng',
    groupByTitle: 'Nhóm theo khách hàng',
    groupBy: 'Gộp các hoá đơn dưới từng khách hàng',
    parties: 'Khách hàng đã chọn',
    groupParty: 'Gộp theo khách hàng',
    emptyText: 'Không có khách hàng nào khớp bộ lọc.',
    pageOf: 'Trang {{page}} trên {{count}}, {{total}} khách hàng',
    hideZeroHint: 'Bỏ khách hàng không có số dư và không phát sinh.',
  },
  payment: {
    listTitle: 'Thu tiền',
    newTitle: 'Phiếu thu mới',
    searchPlaceholder: 'Tìm số phiếu, khách hàng, số tham chiếu',
    party: 'Khách hàng',
    partyBank: 'Tài khoản ngân hàng của khách',
    takeNeedsParty: 'Chọn khách hàng trước để lấy các hoá đơn còn nợ.',
    new: 'Lập phiếu thu',
    emptyTitle: 'Chưa có phiếu thu',
    emptyText: 'Lập phiếu thu khi khách trả tiền.',
    noCreate: 'Bạn chưa có quyền lập phiếu thu.',
    sourceReceive: 'Nhận vào',
    sourcePay: 'Chi từ',
    groupMoney: 'Nguồn tiền',
    cash: 'Tiền mặt',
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
      'Khách hàng {{customerName}} vượt hạn mức nợ ({{outstanding}}/{{limit}}). Cần người có mức Quản lý ở Bán hàng xác nhận.',
    SALES_CREDIT_LIMIT_BLOCKED_manager:
      'Khách hàng {{customerName}} vượt hạn mức nợ. Cần người có mức Quản lý ở Bán hàng xác nhận.',
    SALES_CREDIT_LIMIT_EXCEEDED_approval:
      'Khách sẽ nợ {{outstanding}} đ, hạn mức {{limit}} đ. Người được cho vượt: {{names}}.',
    SALES_CREDIT_LIMIT_EXCEEDED:
      'Khách hàng {{customerName}} vượt hạn mức nợ ({{outstanding}}/{{limit}}). Nhờ người kiểm soát hạn mức nợ xác nhận.',
    SALES_CREDIT_LIMIT_BLOCKED:
      'Khách hàng {{customerName}} vượt hạn mức nợ. Nhờ người kiểm soát hạn mức nợ xác nhận.',
    EINVOICE_NUMBER_TAKEN:
      'Số hoá đơn điện tử này đã dùng cho cùng mẫu số và ký hiệu.',
    SALES_SETUP_INCOMPLETE:
      'Chưa thiết lập xong cho Bán hàng. Nhờ quản trị viên kiểm tra phần Công ty.',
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
    section: 'Bán hàng',
    settings: 'Thiết lập bán hàng',
    reports: 'Báo cáo bán hàng và công nợ phải thu',
    actions: {
      view: 'Xem',
      read: 'Xem',
      update: 'Sửa',
    },
  },
};

/** Electronic-invoice columns of the sales invoice (docs/design/ban-hang-fields/dot-0-nen.md 4). */
export const invoiceFields = {
  einvoiceStatus: 'Trạng thái hoá đơn điện tử',
  einvoiceKind: 'Loại hoá đơn điện tử',
  einvoiceTemplateCode: 'Ký hiệu mẫu số',
  einvoiceSeries: 'Ký hiệu hoá đơn',
  einvoiceNumber: 'Số hoá đơn',
  einvoiceTaxCode: 'Mã của cơ quan thuế',
  einvoiceIssuedAt: 'Thời điểm lập',
  einvoiceSignedAt: 'Thời điểm ký số',
  einvoiceProvider: 'Nhà cung cấp hoá đơn điện tử',
  taxMode: 'Cách ghi thuế',
};

export const invoiceOptions = {
  einvoiceStatus: {
    none: 'Chưa có',
    draft: 'Nháp',
    issued: 'Đã phát hành',
    cancelled: 'Đã huỷ',
    adjusted: 'Đã điều chỉnh',
    replaced: 'Đã thay thế',
  },
  einvoiceKind: {
    original: 'Hoá đơn gốc',
    adjustment: 'Hoá đơn điều chỉnh',
    replacement: 'Hoá đơn thay thế',
  },
  taxMode: {
    vat: 'Tách thuế GTGT',
    plain: 'Không tách thuế',
  },
};
