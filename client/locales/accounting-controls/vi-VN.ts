/** Lời Việt của các kiểm soát B8: ngày khoá sổ, hạn mức công nợ và quá hạn, công cụ hoá đơn đầu kỳ. */

export const errors = {
  ACCOUNTING_FROZEN_POSTING:
    'Sổ đã khoá đến ngày này. Bạn không được thêm hay sửa bút toán có ngày từ ngày đó trở về trước.',
  ACCOUNTING_FROZEN_CANCEL:
    'Sổ đã khoá đến ngày này. Bạn không được huỷ bút toán có ngày từ ngày đó trở về trước.',
  ACCOUNTING_FROZEN_UNRECONCILE:
    'Sổ đã khoá đến ngày của chứng từ này nên không bỏ đối chiếu được.',
  ACCOUNTING_CREDIT_LIMIT_EXCEEDED:
    'Khách này sẽ nợ vượt hạn mức công nợ. Nhờ người kiểm soát công nợ duyệt, hoặc nâng hạn mức.',
  ACCOUNTING_CREDIT_LIMIT_BELOW_OUTSTANDING:
    'Hạn mức công nợ không được thấp hơn số khách đang nợ.',
  ACCOUNTING_OVERDUE_LIMIT_EXCEEDED:
    'Khách này đang có hoá đơn quá hạn vượt mức cho phép. Thu các khoản đó trước, hoặc nhờ duyệt.',
  ACCOUNTING_RECON_NOTE_FORBIDDEN:
    'Bạn không có quyền tạo và duyệt bút toán mà giấy báo này cần, nên chưa đối chiếu gì cả.',
  ACCOUNTING_OPENING_NO_ROWS: 'Thêm ít nhất một hoá đơn.',
  ACCOUNTING_OPENING_TOO_MANY_ROWS: 'Một lần gửi có quá nhiều dòng. Hãy chia nhỏ danh sách.',
  ACCOUNTING_OPENING_KEY_SCOPE: 'Khoá yêu cầu này đã dùng cho một yêu cầu khác.',
  ACCOUNTING_OPENING_TYPE_INVALID: 'Loại hoá đơn phải là bán hàng hoặc mua hàng.',
  ACCOUNTING_OPENING_ROW_QTY: 'Số lượng phải lớn hơn 0.',
  ACCOUNTING_OPENING_ROW_PARTY_REQUIRED: 'Chọn khách hàng hoặc nhà cung cấp.',
  ACCOUNTING_OPENING_ROW_PARTY_NOT_FOUND: 'Không tìm thấy khách hàng hoặc nhà cung cấp.',
  ACCOUNTING_OPENING_ROW_PARTY_AMBIGUOUS:
    'Có nhiều khách hàng hoặc nhà cung cấp trùng tên. Hãy chọn theo mã.',
  ACCOUNTING_OPENING_ROW_AMOUNT_REQUIRED: 'Nhập số tiền còn nợ.',
  ACCOUNTING_OPENING_ROW_ACCOUNT_REQUIRED:
    'Chưa có tài khoản tạm để ghi số dư đầu kỳ. Hãy tạo trước.',
  ACCOUNTING_OPENING_ROW_ACCOUNT_NOT_TEMPORARY: 'Tài khoản đầu kỳ phải thuộc loại Tạm thời (Temporary).',
  ACCOUNTING_OPENING_ROW_COST_CENTER_REQUIRED: 'Chọn trung tâm chi phí.',
  ACCOUNTING_OPENING_SUPPLIER_GROUP_REQUIRED:
    'Muốn tạo nhà cung cấp còn thiếu, hãy chọn nhóm nhà cung cấp cho họ.',
  ACCOUNTING_OPENING_RUN_NOT_FOUND: 'Không tìm thấy lượt chạy này.',
  ACCOUNTING_OPENING_ROW_FAILED: 'Không tạo được dòng này.',
};

export const permissions = {
  openingInvoices: 'Công cụ hoá đơn đầu kỳ',
};
