/** Asset maintenance (F100): the team, the maintenance of a card and its log; the Vietnamese file is the reference. */

export const catalogTypes = {
  maintenanceTeam: 'Đội bảo trì',
  assetMaintenance: 'Bảo trì tài sản',
};

export const catalogWords = {
  maintenanceTeam: {
    title: 'Đội bảo trì',
    description:
      'Những người bảo trì tài sản, mỗi người một vai trò, và người quản lý đội.',
    new: 'Thêm đội bảo trì',
    newTitle: 'Đội bảo trì mới',
    emptyTitle: 'Chưa có đội bảo trì',
    emptyText: 'Thêm đội bảo trì trước khi lên kế hoạch bảo trì tài sản.',
  },
  assetMaintenance: {
    title: 'Bảo trì tài sản',
    description:
      'Các công việc giữ cho tài sản hoạt động tốt, ai làm và bao lâu một lần.',
    new: 'Thêm bảo trì',
    newTitle: 'Bảo trì tài sản mới',
    emptyTitle: 'Chưa có bảo trì nào',
    emptyText:
      'Mở thẻ tài sản cần bảo trì rồi chọn Thao tác, sau đó Bảo trì tài sản.',
  },
};

export const maintenanceTeam = {
  fields: {
    maintenanceManager: 'Người quản lý bảo trì',
    teamMember: 'Thành viên',
    maintenanceRole: 'Vai trò bảo trì',
  },
  lines: {
    members: 'Thành viên của đội',
  },
};

export const assetMaintenance = {
  fields: {
    referenceDoctype: 'Loại thẻ được bảo trì',
    asset: 'Tài sản',
    assetCategory: 'Nhóm tài sản',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    maintenanceTeam: 'Đội bảo trì',
    maintenanceManager: 'Người quản lý bảo trì',
    taskKey: 'Khoá công việc',
    maintenanceTask: 'Công việc bảo trì',
    maintenanceType: 'Loại bảo trì',
    maintenanceStatus: 'Trạng thái',
    startDate: 'Ngày bắt đầu',
    periodicity: 'Chu kỳ',
    endDate: 'Ngày kết thúc',
    certificateRequired: 'Cần chứng nhận',
    assignTo: 'Giao cho',
    nextDueDate: 'Ngày đến hạn kế tiếp',
    lastCompletionDate: 'Ngày hoàn thành gần nhất',
    description: 'Mô tả',
  },
  lines: {
    tasks: 'Công việc bảo trì',
  },
  options: {
    referenceDoctype: {
      asset: 'Tài sản',
    },
    maintenanceType: {
      preventiveMaintenance: 'Bảo trì phòng ngừa',
      calibration: 'Hiệu chuẩn',
    },
    maintenanceStatus: {
      planned: 'Đã lên kế hoạch',
      overdue: 'Quá hạn',
      cancelled: 'Đã huỷ',
    },
    periodicity: {
      daily: 'Hằng ngày',
      weekly: 'Hằng tuần',
      monthly: 'Hằng tháng',
      quarterly: 'Hằng quý',
      halfYearly: 'Nửa năm một lần',
      yearly: 'Hằng năm',
      twoYearly: '2 năm một lần',
      threeYearly: '3 năm một lần',
    },
  },
};

export const assetMaintenanceLog = {
  title: 'Nhật ký bảo trì',
  fields: {
    assetMaintenance: 'Bảo trì tài sản',
    asset: 'Tài sản',
    itemCode: 'Mã mặt hàng',
    itemName: 'Tên mặt hàng',
    task: 'Công việc',
    taskName: 'Tên công việc',
    maintenanceType: 'Loại bảo trì',
    periodicity: 'Chu kỳ',
    assignee: 'Người phụ trách',
    dueDate: 'Ngày đến hạn',
    completionDate: 'Ngày hoàn thành',
    maintenanceStatus: 'Trạng thái bảo trì',
    hasCertificate: 'Có chứng nhận',
    description: 'Mô tả',
    actionsPerformed: 'Việc đã làm',
  },
  options: {
    maintenanceType: {
      preventiveMaintenance: 'Bảo trì phòng ngừa',
      calibration: 'Hiệu chuẩn',
    },
    periodicity: {
      daily: 'Hằng ngày',
      weekly: 'Hằng tuần',
      monthly: 'Hằng tháng',
      quarterly: 'Hằng quý',
      halfYearly: 'Nửa năm một lần',
      yearly: 'Hằng năm',
      twoYearly: '2 năm một lần',
      threeYearly: '3 năm một lần',
    },
    maintenanceStatus: {
      planned: 'Đã lên kế hoạch',
      completed: 'Đã hoàn thành',
      cancelled: 'Đã huỷ',
      overdue: 'Quá hạn',
    },
  },
};

export const assetMaintenanceLogScreen = {
  new: 'Thêm nhật ký bảo trì',
  newTitle: 'Nhật ký bảo trì mới',
  created: 'Đã thêm nhật ký bảo trì',
  createFailed: 'Không thêm được nhật ký bảo trì.',
  infoTab: 'Thông tin',
  save: 'Lưu',
};

export const maintenanceCommon = {
  afterApprovalSaved: 'Đã lưu',
  afterApprovalFailed: 'Không lưu được thay đổi.',
  update: 'Cập nhật',
};

export const assetActions = {
  maintain: 'Bảo trì tài sản',
};

export const assetFields = {
  maintenanceRequired: 'Cần bảo trì',
};

export const assetStatus = {
  inMaintenance: 'Đang bảo trì',
};

export const errors = {
  ACCOUNTING_MAINTENANCE_TEAM_DUPLICATE_MEMBER:
    'Một người được ghi nhiều lần trong đội.',
  ACCOUNTING_MAINTENANCE_TEAM_MANAGER_NOT_MEMBER:
    'Người quản lý bảo trì phải là một thành viên của đội.',
  ACCOUNTING_MAINTENANCE_TEAM_MEMBER_HAS_TASKS:
    'Hãy giao lại công việc của {{members}} cho người khác trước khi bỏ khỏi đội.',
  ACCOUNTING_MAINTENANCE_ASSET_NOT_APPROVED:
    'Thẻ tài sản phải được duyệt trước khi bảo trì.',
  ACCOUNTING_MAINTENANCE_ASSET_FIXED:
    'Không đổi được tài sản của bản bảo trì: bản ghi lấy tên theo thẻ đó.',
  ACCOUNTING_MAINTENANCE_TASK_DATES:
    'Ngày bắt đầu của công việc phải trước ngày kết thúc.',
  ACCOUNTING_MAINTENANCE_TASK_NEXT_BEFORE_START:
    'Ngày đến hạn kế tiếp không được trước ngày bắt đầu.',
  ACCOUNTING_MAINTENANCE_TASK_ASSIGN_REQUIRED:
    'Hãy giao công việc cho một thành viên của đội.',
  ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_NOT_MEMBER:
    'Người được giao công việc không phải thành viên của đội bảo trì.',
  ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_CANNOT_VIEW:
    'Người được giao việc chưa có quyền xem bản bảo trì này. Hãy gán cho họ một vai trò có quyền xem.',
  ACCOUNTING_MAINTENANCE_LOG_TASK_REQUIRED: 'Hãy chọn một công việc.',
  ACCOUNTING_MAINTENANCE_LOG_TASK_MISMATCH:
    'Công việc này không thuộc bản bảo trì đã chọn.',
  ACCOUNTING_MAINTENANCE_LOG_COMPLETION_REQUIRED:
    'Nhật ký đã hoàn thành phải có ngày hoàn thành.',
  ACCOUNTING_MAINTENANCE_LOG_COMPLETION_FUTURE:
    'Ngày hoàn thành không được ở tương lai.',
  ACCOUNTING_MAINTENANCE_LOG_COMPLETION_STATUS:
    'Hãy đặt trạng thái là Đã hoàn thành, hoặc bỏ ngày hoàn thành.',
  ACCOUNTING_MAINTENANCE_LOG_SUBMIT_STATUS:
    'Trạng thái phải là Đã hoàn thành hoặc Đã huỷ trước khi duyệt nhật ký.',
};
