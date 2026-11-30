/** Chữ giao diện của U-B19: phân bổ doanh thu và chi phí nhiều kỳ; chữ của máy chủ (ô, lỗi, thông báo) ở `accounting-b19`. */

/** `accounting.deferred`. */
export const deferred = {
  schedule: {
    period: 'Kỳ',
    amount: 'Số tiền',
    journal: 'Phiếu kế toán',
  },
  process: {
    new: 'Thêm lần chạy phân bổ',
    newTitle: 'Lần chạy phân bổ mới',
    created: 'Đã tạo lần chạy phân bổ',
    createFailed: 'Chưa tạo được lần chạy phân bổ',
    infoTab: 'Thông tin',
    save: 'Lưu nháp',
  },
  run: {
    failed: 'Chưa đọc được kết quả của lần chạy. Thử mở lại.',
    invoice: 'Hoá đơn',
    item: 'Mặt hàng',
    bookingsTitle: 'Các kỳ đã ghi',
    emptyTitle: 'Chưa ghi kỳ nào',
    emptyText: 'Lần chạy này chưa ghi kỳ phân bổ nào.',
  },
};
