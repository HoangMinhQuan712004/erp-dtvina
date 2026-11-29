/** Chữ tiếng Việt của B10: kỳ kế toán, phiếu kết chuyển cuối kỳ, số dư đóng sổ, sổ bất biến; bản tiếng Anh ở `en-US.ts`. */

export const errors = {
  ACCOUNTING_PERIOD_DATES: 'Ngày bắt đầu không được sau ngày kết thúc.',
  ACCOUNTING_PERIOD_FUTURE:
    'Kỳ kế toán không được kết thúc ở tương lai. Chọn ngày kết thúc đến hôm nay.',
  ACCOUNTING_PERIOD_OVERLAP:
    'Kỳ này trùng với một kỳ kế toán khác. Đổi lại ngày.',
  ACCOUNTING_PERIOD_DOCUMENT_TYPE:
    'Đây không phải loại chứng từ mà kỳ kế toán đóng được.',
  ACCOUNTING_PERIOD_CLOSED_DOCUMENT:
    'Ngày này nằm trong kỳ kế toán đã đóng nên không lưu được chứng từ. Nhờ người giữ vai được miễn của kỳ.',
  ACCOUNTING_PERIOD_CLOSED:
    'Ngày này nằm trong kỳ kế toán đã đóng. Không được tạo hay huỷ bút toán trong kỳ.',
  ACCOUNTING_PCV_DATES: 'Ngày bắt đầu của kỳ sau ngày kết thúc.',
  ACCOUNTING_PCV_START_DATE:
    'Kỳ phải bắt đầu vào ngày sau kỳ đã kết chuyển gần nhất, hoặc ngày đầu năm tài chính.',
  ACCOUNTING_PCV_PREVIOUS_NOT_COMPLETED:
    'Phiếu kết chuyển trước còn đang xử lý. Đợi nó xong.',
  ACCOUNTING_PCV_PREVIOUS_NOT_CLOSED:
    'Năm tài chính trước chưa kết chuyển. Kết chuyển năm đó trước.',
  ACCOUNTING_PCV_LATER_EXISTS:
    'Đã có phiếu kết chuyển sau phiếu này. Huỷ phiếu đó trước.',
  ACCOUNTING_PCV_CLOSING_ACCOUNT:
    'Tài khoản kết chuyển phải là tài khoản nợ phải trả hoặc vốn chủ sở hữu, không phải nhóm, và không bị đóng băng.',
  ACCOUNTING_PCV_CLOSING_ACCOUNT_CURRENCY:
    'Tài khoản kết chuyển phải theo tiền tệ của công ty.',
  ACCOUNTING_PCV_NOT_PROCESSABLE:
    'Phiếu kết chuyển ở trạng thái này không xử lý được.',
  ACCOUNTING_PERIOD_CLOSING_BOOKS:
    'Sổ đã được phiếu kết chuyển đóng đến ngày này. Không được thêm hay sửa bút toán có ngày từ đó trở về trước.',
  ACCOUNTING_PERIOD_CLOSING_OPENING:
    'Đã kết chuyển một kỳ thì không thêm được bút toán số dư đầu kỳ.',
  ACCOUNTING_IMMUTABLE_DELETE:
    'Khi bật sổ bất biến, không xoá được bút toán của chứng từ đã huỷ.',
  ACCOUNTING_IMMUTABLE_REPOST_DELETE:
    'Khi bật sổ bất biến, ghi sổ lại không được xoá các bút toán đã huỷ.',
};

export const catalogType = 'Kỳ kế toán';
export const catalogFields = {
  startDate: 'Ngày bắt đầu',
  endDate: 'Ngày kết thúc',
  exemptedRole: 'Vai được miễn',
  documentType: 'Loại chứng từ',
  closed: 'Đã đóng',
};
export const catalogLines = { closedDocuments: 'Chứng từ bị đóng' };

export const periodClosingVoucher = {
  title: 'Phiếu kết chuyển cuối kỳ',
  fields: {
    transactionDate: 'Ngày ghi sổ',
    fiscalYear: 'Năm tài chính',
    closingAccountHead: 'Tài khoản kết chuyển',
    stockValueDifference: 'Chênh lệch giá trị kho',
    remarks: 'Ghi chú',
    gleProcessingStatus: 'Tình trạng xử lý',
    errorMessage: 'Lỗi',
    periodEndDate: 'Ngày kết thúc kỳ',
    periodStartDate: 'Ngày bắt đầu kỳ',
  },
  options: {
    gleProcessingStatus: {
      inProgress: 'Đang xử lý',
      completed: 'Đã xong',
      failed: 'Lỗi',
    },
  },
  followUps: {
    runClosing: 'Ghi bút toán kết chuyển',
    finishCancel: 'Hoàn tất việc huỷ',
  },
};
