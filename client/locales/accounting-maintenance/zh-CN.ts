/** Asset maintenance (F100): the team, the maintenance of a card and its log; the Vietnamese file is the reference. */

export const catalogTypes = {
  maintenanceTeam: '维护团队',
  assetMaintenance: '资产维护',
};

export const catalogWords = {
  maintenanceTeam: {
    title: '维护团队',
    description: '负责资产维护的人员及其角色，以及团队负责人。',
    new: '添加维护团队',
    newTitle: '新建维护团队',
    emptyTitle: '暂无维护团队',
    emptyText: '在安排资产维护之前，请先添加团队。',
  },
  assetMaintenance: {
    title: '资产维护',
    description: '保持资产正常运转的任务，由谁负责以及频率。',
    new: '添加维护',
    newTitle: '新建资产维护',
    emptyTitle: '暂无维护',
    emptyText: '打开需要维护的资产，选择操作，然后选择维护资产。',
  },
};

export const maintenanceTeam = {
  fields: {
    maintenanceManager: '维护负责人',
    teamMember: '团队成员',
    maintenanceRole: '维护角色',
  },
  lines: {
    members: '团队成员',
  },
};

export const assetMaintenance = {
  fields: {
    referenceDoctype: '维护对象类型',
    asset: '资产',
    assetCategory: '资产类别',
    itemCode: '物料编码',
    itemName: '物料名称',
    maintenanceTeam: '维护团队',
    maintenanceManager: '维护负责人',
    taskKey: '任务键',
    maintenanceTask: '维护任务',
    maintenanceType: '维护类型',
    maintenanceStatus: '状态',
    startDate: '开始日期',
    periodicity: '周期',
    endDate: '结束日期',
    certificateRequired: '需要证书',
    assignTo: '分配给',
    nextDueDate: '下次到期日',
    lastCompletionDate: '上次完成日期',
    description: '说明',
  },
  lines: {
    tasks: '维护任务',
  },
  options: {
    referenceDoctype: {
      asset: '资产',
    },
    maintenanceType: {
      preventiveMaintenance: '预防性维护',
      calibration: '校准',
    },
    maintenanceStatus: {
      planned: '已计划',
      overdue: '已逾期',
      cancelled: '已取消',
    },
    periodicity: {
      daily: '每天',
      weekly: '每周',
      monthly: '每月',
      quarterly: '每季度',
      halfYearly: '每半年',
      yearly: '每年',
      twoYearly: '每2年',
      threeYearly: '每3年',
    },
  },
};

export const assetMaintenanceLog = {
  title: '维护日志',
  fields: {
    assetMaintenance: '资产维护',
    asset: '资产',
    itemCode: '物料编码',
    itemName: '物料名称',
    task: '任务',
    taskName: '任务名称',
    maintenanceType: '维护类型',
    periodicity: '周期',
    assignee: '负责人',
    dueDate: '到期日',
    completionDate: '完成日期',
    maintenanceStatus: '维护状态',
    hasCertificate: '有证书',
    description: '说明',
    actionsPerformed: '已执行的操作',
  },
  options: {
    maintenanceType: {
      preventiveMaintenance: '预防性维护',
      calibration: '校准',
    },
    periodicity: {
      daily: '每天',
      weekly: '每周',
      monthly: '每月',
      quarterly: '每季度',
      halfYearly: '每半年',
      yearly: '每年',
      twoYearly: '每2年',
      threeYearly: '每3年',
    },
    maintenanceStatus: {
      planned: '已计划',
      completed: '已完成',
      cancelled: '已取消',
      overdue: '已逾期',
    },
  },
};

export const assetMaintenanceLogScreen = {
  new: '添加维护日志',
  newTitle: '新建维护日志',
  created: '已添加维护日志',
  createFailed: '无法添加维护日志。',
  infoTab: '信息',
  save: '保存',
};

export const maintenanceCommon = {
  afterApprovalSaved: '已保存',
  afterApprovalFailed: '无法保存更改。',
  update: '更新',
};

export const assetActions = {
  maintain: '维护资产',
};

export const assetFields = {
  maintenanceRequired: '需要维护',
};

export const assetStatus = {
  inMaintenance: '维护中',
};

export const errors = {
  ACCOUNTING_MAINTENANCE_TEAM_DUPLICATE_MEMBER: '同一人在团队中出现多次。',
  ACCOUNTING_MAINTENANCE_TEAM_MANAGER_NOT_MEMBER: '维护负责人必须是团队成员。',
  ACCOUNTING_MAINTENANCE_TEAM_MEMBER_HAS_TASKS:
    '在将 {{members}} 移出团队之前，请先重新分配其任务。',
  ACCOUNTING_MAINTENANCE_ASSET_NOT_APPROVED: '资产卡片必须先审批才能维护。',
  ACCOUNTING_MAINTENANCE_ASSET_FIXED:
    '不能更改维护记录的资产：记录以该资产命名。',
  ACCOUNTING_MAINTENANCE_TASK_DATES: '任务的开始日期必须早于结束日期。',
  ACCOUNTING_MAINTENANCE_TASK_NEXT_BEFORE_START: '下次到期日不能早于开始日期。',
  ACCOUNTING_MAINTENANCE_TASK_ASSIGN_REQUIRED: '请将任务分配给团队成员。',
  ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_NOT_MEMBER:
    '被分配任务的人不是维护团队成员。',
  ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_CANNOT_VIEW:
    '被分配任务的人无权查看此维护记录，请为其分配有权限的角色。',
  ACCOUNTING_MAINTENANCE_LOG_TASK_REQUIRED: '请选择任务。',
  ACCOUNTING_MAINTENANCE_LOG_TASK_MISMATCH: '该任务不属于所选维护。',
  ACCOUNTING_MAINTENANCE_LOG_COMPLETION_REQUIRED:
    '已完成的日志必须填写完成日期。',
  ACCOUNTING_MAINTENANCE_LOG_COMPLETION_FUTURE: '完成日期不能晚于今天。',
  ACCOUNTING_MAINTENANCE_LOG_COMPLETION_STATUS:
    '请将状态设为已完成，或清除完成日期。',
  ACCOUNTING_MAINTENANCE_LOG_SUBMIT_STATUS:
    '审批日志前，状态必须是已完成或已取消。',
};
