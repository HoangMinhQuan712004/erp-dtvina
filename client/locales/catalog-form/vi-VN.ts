/** Words of the catalog form's shared parts (docs/design/accounting-ui.md, "Làm lại 4"): folds, the dense line list, its pager. */
export const messages = {
  groups: {
    contact: 'Liên hệ và địa chỉ',
    notes: 'Ghi chú',
    fixedAsset: 'Tài sản cố định',
    deferred: 'Phân bổ nhiều kỳ',
    hold: 'Tạm giữ giao dịch',
    moreInfo: 'Thông tin thêm',
    international: 'Số quốc tế',
    selling: 'Bán hàng',
    buying: 'Mua hàng',
    stock: 'Kho',
  },
  quickMore: 'Nhập đầy đủ',
  foldNone: 'Chưa có',
  foldRows: '{{count}} dòng',
  foldOthers: '+{{count}}',
  inheritedShort: 'Mặc định công ty',
  inheritedNote: 'Ô để trống thì dùng mặc định của công ty.',
  preview: {
    letterHead: 'Xem trước đầu thư',
    header: 'Phần đầu',
    footer: 'Phần chân',
    letterHeadNote:
      'Trang A4 thu nhỏ: phần đầu ở trên, phần chân ở dưới. Ảnh hiện theo chiều rộng và chiều cao (điểm ảnh) đã nhập; để trống thì theo ảnh.',
    terms: 'Xem trước điều khoản',
    termsNote:
      'Ví dụ trên một hoá đơn mẫu: mỗi tên ô viết trong dấu ngoặc nhọn kép được thay bằng giá trị của hoá đơn.',
    termsUnknown:
      'Ví dụ trên một hoá đơn mẫu. Chưa có giá trị mẫu cho: {{names}} (giữ nguyên chữ viết, hoá đơn thật sẽ điền nếu có ô tên đó).',
  },
  requiredNote: '* là bắt buộc',
  lockedHint: 'Đã khoá, không sửa được ở đây',
  short: {
    creditLimit: 'Hạn mức',
    income: 'Doanh thu',
    expense: 'Chi phí',
  },
  lines: {
    openLineOf: 'Mở dòng {{line}}',
    pagerLabel: 'Trang của bảng',
    pagerRange: '{{from}} đến {{to}} trong {{total}} dòng',
    pagerPrevious: 'Trang trước',
    pagerNext: 'Trang sau',
    pagerPage: 'Trang {{page}}',
  },
  view: {
    defaults_one: '{{count}} ô để trống, dùng mặc định của công ty.',
    defaults_other: '{{count}} ô để trống, dùng mặc định của công ty.',
    edit: 'Sửa',
  },
  edit: {
    discardTitle_one: 'Bỏ {{count}} thay đổi chưa lưu?',
    discardTitle_other: 'Bỏ {{count}} thay đổi chưa lưu?',
    stay: 'Ở lại',
    discard: 'Bỏ thay đổi',
    saved: 'Đã lưu',
  },
  delete: {
    kind: 'Xoá {{noun}} {{code}}',
    checking: 'Đang kiểm tra nơi dùng',
    usedBy: 'Chưa xoá hẳn được vì đang dùng ở:',
    openList: 'Mở danh sách đã lọc',
    deactivateHint:
      'Ngừng dùng thì {{noun}} ẩn khỏi ô chọn mới, chứng từ đã lập vẫn giữ nguyên.',
    cannotDeactivate: 'Còn bản ghi nhắc tới nên chưa xoá được.',
    free: 'Xoá hẳn không khôi phục được.',
    instead: 'Ngừng dùng thay vì xoá',
    remove: 'Xoá',
    close: 'Đóng',
  },
  create: {
    again: 'Tạo và thêm tiếp',
    keep: 'Giữ {{fields}} cho lần sau',
    codeAuto: 'Tự cấp khi lưu',
  },
  quick: {
    create: 'Tạo “{{name}}”',
  },
  inherited: {
    fromCompany: 'Công ty: {{value}}',
    fromGroup: {
      item: 'Nhóm hàng {{name}}: {{value}}',
      customer: 'Nhóm khách {{name}}: {{value}}',
      customerGroup: 'Nhóm cha {{name}}: {{value}}',
      supplier: 'Nhóm nhà cung cấp {{name}}: {{value}}',
      supplierGroup: 'Nhóm cha {{name}}: {{value}}',
      itemGroup: 'Nhóm hàng {{name}}: {{value}}',
    },
  },
};
