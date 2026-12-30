/** The words of `client/project/dtvina/machines/`. */
export const machinesVi = {
  dtvMachines: {
    states: {
      running: 'Đang chạy',
      repairing: 'Đang sửa',
      due: 'Tới hạn bảo trì',
    },
    broken: 'Máy đang hỏng: {{machine}}',
    heldSteps: 'Công đoạn bị ảnh hưởng: {{steps}}',
    repair: 'Phiếu sửa {{number}}',
    since: 'Hỏng từ {{at}}',
    held: 'Lệnh sản xuất bị ảnh hưởng: {{count}}',
    heldNone: 'Không có lệnh sản xuất nào bị ảnh hưởng.',
    orderDue: 'Cần xong ngày {{day}}',
    orders: {
      active: 'Đang làm',
      approved: 'Chưa bắt đầu',
      paused: 'Tạm dừng',
    },
    dueSince: 'Tới hạn bảo trì từ ngày {{day}}.',
    schedule: 'Lịch bảo trì',
    openRepair: 'Mở phiếu sửa',
    report: {
      button: 'Báo hỏng',
      title: 'Báo máy hỏng',
      what: 'Máy bị gì?',
      whatMissing: 'Ghi máy bị gì để người sửa biết.',
      since: 'Hỏng từ lúc nào?',
      ahead: 'Lúc hỏng không thể ở sau bây giờ.',
      save: 'Lập phiếu sửa',
      saved: 'Đã báo hỏng, phiếu sửa {{number}}',
      failed: 'Chưa báo hỏng được. Thử lại.',
    },
  },
};
