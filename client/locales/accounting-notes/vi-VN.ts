/** Lời tiếng Việt của Thuyết minh Báo cáo tài chính (B09): danh mục, màn lập và xem; xem `en-US.ts`. */

export const catalogTypes = { financialNote: 'Thuyết minh báo cáo tài chính' };

export const catalogFields = {
  fiscalYear: 'Năm tài chính',
  noteForm: 'Mẫu thuyết minh',
  noteState: 'Tình trạng',
  finalizedAt: 'Chốt lúc',
  finalizedById: 'Người chốt',
  noteVersion: 'Lần sửa',
};

export const catalogOptions = {
  noteForm: {
    b09dnn: 'B09-DNN',
    b09dnnklt: 'B09-DNNKLT',
    b09dnsn: 'B09-DNSN',
    b09dn: 'B09-DN',
    b09dnklt: 'B09-DNKLT',
    b09aq1: 'B09a-DN giữa niên độ, quý I',
    b09aq2: 'B09a-DN giữa niên độ, quý II',
    b09aq3: 'B09a-DN giữa niên độ, quý III',
    b09aq4: 'B09a-DN giữa niên độ, quý IV',
  },
  noteState: { draft: 'Đang lập', final: 'Đã chốt' },
};

export const catalogScreens = {
  financialNote: {
    title: 'Thuyết minh báo cáo tài chính',
    description:
      'Bản thuyết minh (B09) của từng năm tài chính, theo mẫu của tình trạng báo cáo năm đó. Số liệu lấy từ sổ cái; phần chữ và các số sổ cái không có thì người lập nhập.',
    new: 'Lập thuyết minh',
    newTitle: 'Lập thuyết minh',
    emptyTitle: 'Chưa có bản thuyết minh',
    emptyText: 'Chọn năm tài chính để lập bản thuyết minh đầu tiên.',
  },
};

export const screen = {
  hints: {
    noLender:
      'Nhập tay vì có bút toán trên TK vay chưa ghi bên cho vay. Đặt loại tài khoản vay là "Phải trả" rồi chọn bên cho vay trên từng bút toán thì số tự lấy từ sổ.',
  },
  exportExcel: 'Xuất Excel',
  tab: 'Thuyết minh',
  state: { draft: 'Đang lập', final: 'Đã chốt' },
  finalize: 'Chốt thuyết minh',
  reopen: 'Mở lại',
  finalizeAsk: 'Chốt bản thuyết minh này?',
  finalizeText:
    'Số liệu được giữ nguyên và không sửa được nữa. Bản đã chốt của năm này là cột "Đầu năm" và "Năm trước" của thuyết minh năm sau.',
  reopenAsk: 'Mở lại bản thuyết minh này?',
  reopenText:
    'Bản thuyết minh trở lại "Đang lập" và sửa được. Thuyết minh năm sau đã dùng bản này thì cần xem lại.',
  eyebrow: 'Thuyết minh',
  keep: 'Giữ nguyên',
  cancel: 'Đóng',
  unit: 'Đơn vị tính: đồng',
  fromLedger: 'Cột "Đầu năm" và "Năm trước" lấy từ sổ cái.',
  fromPriorNote:
    'Cột "Đầu năm" và "Năm trước" lấy từ bản thuyết minh đã chốt của năm trước.',
  typed: 'Nhập',
  typedName: 'Tên khoản mục',
  textPlaceholder: 'Nhập nội dung',
  amountPlaceholder: 'Nhập số',
  saving: 'Đang lưu',
  saved: 'Đã lưu',
  finalized: 'Đã chốt thuyết minh.',
  reopened: 'Đã mở lại thuyết minh.',
  checkTitle: 'Số thuyết minh chưa khớp báo cáo',
  checkLine:
    '{{label}} ({{column}}): thuyết minh {{note}}, báo cáo {{statement}}',
  loadFailed: 'Không tải được bản thuyết minh.',
  failed: 'Không lưu được. Thử lại.',
  stale:
    'Bản thuyết minh vừa được người khác sửa. Đã tải lại, hãy nhập lại chỗ vừa sửa.',
  empty: 'Mẫu này chưa có nội dung.',
  noName: '(chưa đặt tên)',
};
