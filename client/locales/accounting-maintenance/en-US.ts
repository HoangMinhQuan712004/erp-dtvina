/** Asset maintenance (F100): the team, the maintenance of a card and its log; the Vietnamese file is the reference. */

export const catalogTypes = {
  maintenanceTeam: 'Maintenance team',
  assetMaintenance: 'Asset maintenance',
};

export const catalogWords = {
  maintenanceTeam: {
    title: 'Maintenance teams',
    description:
      'The people who maintain assets, each with a role, and the manager of the team.',
    new: 'Add maintenance team',
    newTitle: 'New maintenance team',
    emptyTitle: 'No maintenance teams yet',
    emptyText: 'Add a team before you plan the maintenance of an asset.',
  },
  assetMaintenance: {
    title: 'Asset maintenance',
    description:
      'The tasks that keep an asset in working order, who does them and how often.',
    new: 'Add maintenance',
    newTitle: 'New asset maintenance',
    emptyTitle: 'No maintenance yet',
    emptyText:
      'Open an asset that needs maintenance and choose Actions, then Maintain asset.',
  },
};

export const maintenanceTeam = {
  fields: {
    maintenanceManager: 'Maintenance manager',
    teamMember: 'Team member',
    maintenanceRole: 'Maintenance role',
  },
  lines: {
    members: 'Team members',
  },
};

export const assetMaintenance = {
  fields: {
    referenceDoctype: 'Kept asset type',
    asset: 'Asset',
    assetCategory: 'Asset category',
    itemCode: 'Item code',
    itemName: 'Item name',
    maintenanceTeam: 'Maintenance team',
    maintenanceManager: 'Maintenance manager',
    taskKey: 'Task key',
    maintenanceTask: 'Maintenance task',
    maintenanceType: 'Maintenance type',
    maintenanceStatus: 'Status',
    startDate: 'Start date',
    periodicity: 'Periodicity',
    endDate: 'End date',
    certificateRequired: 'Certificate required',
    assignTo: 'Assign to',
    nextDueDate: 'Next due date',
    lastCompletionDate: 'Last completion date',
    description: 'Description',
  },
  lines: {
    tasks: 'Maintenance tasks',
  },
  options: {
    referenceDoctype: {
      asset: 'Asset',
    },
    maintenanceType: {
      preventiveMaintenance: 'Preventive maintenance',
      calibration: 'Calibration',
    },
    maintenanceStatus: {
      planned: 'Planned',
      overdue: 'Overdue',
      cancelled: 'Cancelled',
    },
    periodicity: {
      daily: 'Daily',
      weekly: 'Weekly',
      monthly: 'Monthly',
      quarterly: 'Quarterly',
      halfYearly: 'Half-yearly',
      yearly: 'Yearly',
      twoYearly: 'Every 2 years',
      threeYearly: 'Every 3 years',
    },
  },
};

export const assetMaintenanceLog = {
  title: 'Maintenance log',
  fields: {
    assetMaintenance: 'Asset maintenance',
    asset: 'Asset',
    itemCode: 'Item code',
    itemName: 'Item name',
    task: 'Task',
    taskName: 'Task name',
    maintenanceType: 'Maintenance type',
    periodicity: 'Periodicity',
    assignee: 'Assigned to',
    dueDate: 'Due date',
    completionDate: 'Completion date',
    maintenanceStatus: 'Maintenance status',
    hasCertificate: 'Has certificate',
    description: 'Description',
    actionsPerformed: 'Actions performed',
  },
  options: {
    maintenanceType: {
      preventiveMaintenance: 'Preventive maintenance',
      calibration: 'Calibration',
    },
    periodicity: {
      daily: 'Daily',
      weekly: 'Weekly',
      monthly: 'Monthly',
      quarterly: 'Quarterly',
      halfYearly: 'Half-yearly',
      yearly: 'Yearly',
      twoYearly: 'Every 2 years',
      threeYearly: 'Every 3 years',
    },
    maintenanceStatus: {
      planned: 'Planned',
      completed: 'Completed',
      cancelled: 'Cancelled',
      overdue: 'Overdue',
    },
  },
};

export const assetMaintenanceLogScreen = {
  new: 'Add maintenance log',
  newTitle: 'New maintenance log',
  created: 'Maintenance log added',
  createFailed: 'The maintenance log could not be added.',
  infoTab: 'Information',
  save: 'Save',
};

export const maintenanceCommon = {
  afterApprovalSaved: 'Saved',
  afterApprovalFailed: 'Could not save the change.',
  update: 'Update',
};

export const assetActions = {
  maintain: 'Maintain asset',
};

export const assetFields = {
  maintenanceRequired: 'Maintenance required',
};

export const assetStatus = {
  inMaintenance: 'In maintenance',
};

export const errors = {
  ACCOUNTING_MAINTENANCE_TEAM_DUPLICATE_MEMBER:
    'A person is listed more than once in the team.',
  ACCOUNTING_MAINTENANCE_TEAM_MANAGER_NOT_MEMBER:
    'The maintenance manager must be one of the team members.',
  ACCOUNTING_MAINTENANCE_TEAM_MEMBER_HAS_TASKS:
    'Give the tasks of {{members}} to someone else before taking them out of the team.',
  ACCOUNTING_MAINTENANCE_ASSET_NOT_APPROVED:
    'The asset card must be approved before it can be maintained.',
  ACCOUNTING_MAINTENANCE_ASSET_FIXED:
    'The asset of a maintenance cannot be changed: the record is named after it.',
  ACCOUNTING_MAINTENANCE_TASK_DATES:
    'The start date of a task must be before its end date.',
  ACCOUNTING_MAINTENANCE_TASK_NEXT_BEFORE_START:
    'The next due date cannot be before the start date.',
  ACCOUNTING_MAINTENANCE_TASK_ASSIGN_REQUIRED:
    'Assign the task to a member of the team.',
  ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_NOT_MEMBER:
    'The person the task is given to is not a member of the maintenance team.',
  ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_CANNOT_VIEW:
    'The person the task is given to may not view this maintenance. Give them a role that can.',
  ACCOUNTING_MAINTENANCE_LOG_TASK_REQUIRED: 'Pick a task.',
  ACCOUNTING_MAINTENANCE_LOG_TASK_MISMATCH:
    'The task is not one of this maintenance.',
  ACCOUNTING_MAINTENANCE_LOG_COMPLETION_REQUIRED:
    'Enter the completion date of a completed log.',
  ACCOUNTING_MAINTENANCE_LOG_COMPLETION_FUTURE:
    'The completion date cannot be in the future.',
  ACCOUNTING_MAINTENANCE_LOG_COMPLETION_STATUS:
    'Set the status to Completed, or remove the completion date.',
  ACCOUNTING_MAINTENANCE_LOG_SUBMIT_STATUS:
    'The status must be Completed or Cancelled before the log is approved.',
};
