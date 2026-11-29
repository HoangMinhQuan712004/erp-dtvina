/** Lời Việt của khung chứng từ kế toán dùng chung (docs/design/accounting-ui.md, "Làm lại 2"). */

import type { DocMessages } from './en-US.js';

export const messages: DocMessages = {
  required: 'Bắt buộc',
  shortcuts: {
    title: 'Phím tắt',
    tab: 'Tab sang ô kế, Shift Tab về ô trước',
    addRow: 'Tab ở ô cuối thêm dòng',
    enter: 'Enter ở ô số sang ô kế',
    expand: 'Ctrl Enter mở hoặc thu gọn dòng',
    duplicate: 'Ctrl D nhân dòng',
    remove: 'Alt Delete xoá dòng',
    save: 'Ctrl S lưu',
  },
  leave: {
    title: 'Còn {{count}} ô chưa lưu ở chứng từ này',
    saveAndClose: 'Lưu nháp rồi đóng',
    discard: 'Bỏ thay đổi',
    stay: 'Ở lại',
  },
  lines: {
    add: 'Thêm dòng',
    addHint: 'Tab ở ô cuối cũng thêm dòng',
    expand: 'Mở chi tiết dòng',
    collapse: 'Thu gọn',
    duplicate: 'Nhân dòng',
    remove: 'Xoá dòng',
    removed: 'Đã xoá dòng',
    undo: 'Hoàn tác',
    index: '#',
    count: '{{count}} dòng',
  },
  balance: {
    debit: 'Tổng Nợ',
    credit: 'Tổng Có',
    difference: 'Chênh lệch',
    balanced: 'Cân',
    both: 'Nợ và Có',
    debitOver: 'Nợ nhiều hơn Có.',
    creditOver: 'Có nhiều hơn Nợ.',
    mustBalance: 'Cân bằng thì mới ghi sổ được.',
    add: 'Thêm dòng cân {{amount}}',
  },
  totals: {
    discount: 'Chiết khấu thêm',
    words: 'Bằng chữ: {{words}}',
  },
  bar: {
    edited_one: 'Đã sửa {{count}} ô, chưa lưu',
    edited_other: 'Đã sửa {{count}} ô, chưa lưu',
    errors_one: '{{count}} chỗ cần sửa trước khi lưu',
    errors_other: '{{count}} chỗ cần sửa trước khi lưu',
    discard: 'Bỏ thay đổi',
    saving: 'Đang lưu…',
    more: 'Cách lưu khác',
    goToTotal: 'Tới khối tổng',
  },
  errors: {
    title_one: 'Chưa lưu được, {{count}} chỗ cần sửa',
    title_other: 'Chưa lưu được, {{count}} chỗ cần sửa',
  },
  fold: {
    open: 'Mở {{title}}',
    close: 'Thu gọn {{title}}',
  },
  view: {
    cancelledTitle: 'Đã huỷ',
  },
  lock: {
    edit: 'Sửa ngày giờ hạch toán',
    relock: 'Về hôm nay',
    time: 'Giờ hạch toán',
  },
  dialog: {
    cancel: 'Huỷ',
    close: 'Đóng',
  },
};
