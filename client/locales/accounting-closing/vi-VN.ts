/** Lời Việt của phiếu kết chuyển cuối kỳ trên khung chứng từ chung (U11-B10, docs/design/accounting-ui.md); bản Anh ở `en-US.ts`. */

export const messages = {
  title: 'Kết chuyển cuối kỳ',
  new: 'Lập phiếu kết chuyển',
  newTitle: 'Phiếu kết chuyển mới',
  created: 'Đã lập phiếu {{number}}',
  createFailed: 'Chưa lập được phiếu kết chuyển.',
  infoTab: 'Thông tin',
  save: 'Lưu nháp',
  saveApprove: 'Lưu và duyệt',
  period: 'Kỳ kết chuyển',
  periodRange: 'Từ {{from}} đến {{to}}',
  pickYearFirst: 'Chọn năm tài chính trước',
  defaultsFailed:
    'Chưa lấy được ngày đầu và ngày cuối của kỳ. Nhập hai ngày này.',
  entriesDraft:
    'Chưa có bút toán. Sau khi xác nhận, phiếu ghi bút toán kết chuyển của từng ngày trong kỳ; tiến độ hiện ở tab Thông tin.',
  cancelNote:
    'Huỷ phiếu ghi bút toán đảo các dòng kết chuyển và xoá số dư đóng sổ của kỳ. Phiếu sau của cùng năm phải huỷ trước.',
  progress: {
    title: 'Tiến độ ghi sổ',
    count: '{{done}} trên {{total}} ngày',
    barLabel: 'Đã tính {{done}} trên {{total}} ngày',
    running: 'Đang chạy',
    completed: 'Đã xong',
    failed: 'Có ngày bị lỗi',
    waiting: 'Chờ chạy',
    noJob: 'Phiếu chưa có việc kết chuyển nào.',
    loadFailed: 'Chưa đọc được tiến độ.',
    retry: 'Đọc lại',
    resume: 'Chạy tiếp',
    resumed: 'Đã xếp lại các ngày bị lỗi để chạy tiếp.',
    nothingToResume: 'Không có ngày nào cần chạy tiếp.',
    resumeFailed: 'Chưa chạy tiếp được.',
    days: 'Từng ngày',
    showDays: 'Xem {{count}} ngày',
    hideDays: 'Ẩn danh sách ngày',
    onlyProblems: 'Chỉ các ngày chưa xong',
    attempts: 'đã thử {{count}} lần',
    reportType: {
      profitAndLoss: 'Lãi lỗ',
      balanceSheet: 'Bảng cân đối',
    },
    dayStatus: {
      queued: 'Chờ',
      running: 'Đang chạy',
      paused: 'Tạm dừng',
      completed: 'Xong',
      cancelled: 'Đã huỷ',
    },
    opening: 'Số dư đầu kỳ',
    normal: 'Trong kỳ',
    errorTitle: 'Việc kết chuyển bị lỗi',
    errorHelp:
      'Các ngày đã tính xong được giữ lại. Bấm "Chạy tiếp" để chạy lại các ngày lỗi, hoặc huỷ phiếu và lập lại.',
  },
};
