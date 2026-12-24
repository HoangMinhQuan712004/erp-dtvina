/** Words of the short sales invoice (a project with `fullEntry` off). */
export const messages = {
  headWarehouse: 'Kho xuất chung',
  onHand: 'Tồn ở kho',
  shortBy: 'thiếu {{qty}}',
  lot: 'Lô',
  lotAuto: 'Tự lấy lô hết hạn trước',
  lotUntil: 'hạn {{date}}',
  take: 'Lấy từ phiếu giao, đơn bán',
  takeCount: 'Lấy {{count}} chứng từ',
  takeHint: 'Chỉ thêm phần chưa lập hoá đơn',
  number: 'Số chứng từ',
  kind: 'Loại',
  date: 'Ngày',
  left: 'Dòng còn lại',
  all: 'Chọn tất cả',
  orders: '{{count}} đơn bán',
  notes: '{{count}} phiếu giao',
  and: '{{first}} và {{last}}',
  owed: 'Còn phải thu',
  total: 'Tổng cộng',
  goods: 'Tiền hàng',
  advance: 'Trừ tiền khách trả trước',
  debt: 'Khách nợ, gồm hoá đơn này',
  discount: 'Chiết khấu',
  overTitle:
    'Vượt hạn mức nợ {{amount}} đ. Chưa xác nhận được, vẫn lưu nháp được.',
  overController_manager:
    'Vượt hạn mức nợ {{amount}}. Bạn có mức Quản lý ở Bán hàng, có thể vẫn xác nhận.',
  overController:
    'Vượt hạn mức nợ {{amount}} đ. Bạn vẫn xác nhận được vì giữ quyền duyệt vượt hạn mức.',
  overBody:
    'Khách đang nợ {{owes}}, cộng hoá đơn này {{adds}} là {{sum}}, trên hạn mức {{limit}}.',
  collect: 'Thu tiền khách này',
  collectShort: 'Thu tiền',
  askController_manager:
    'Cần người có mức Quản lý ở Bán hàng xác nhận.',
  askController: 'Nhờ người kiểm soát hạn mức nợ xác nhận.',
  scanOutside: 'Mã này không có trong chứng từ đang lập hoá đơn.',
  scanFull: 'Dòng {{line}} đã đủ số còn lại ({{qty}}).',
};
