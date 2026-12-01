/** Asset maintenance (ERPNext asset_maintenance_log): the keys and paths the screens share. */
export const LOG_KEY = 'assetMaintenanceLog';
export const LOG_PATH = '/maintenance-logs';
export const MAINTENANCE_KEY = 'assetMaintenance';
export const MAINTENANCE_TASKS = 'tasks';
/** The cells a person writes on a log; the rest (card, task name, due date, assignee) the server fetches from the maintenance. */
export const LOG_WRITTEN = [
  'assetMaintenance',
  'task',
  'maintenanceStatus',
  'completionDate',
  'actionsPerformed',
] as const;
export const LOG_COLUMNS = [
  'number',
  'asset',
  'taskName',
  'dueDate',
  'maintenanceStatus',
  'status',
] as const;
export const LOG_COMMON = ['maintenanceStatus', 'assignee', 'ownerId'] as const;
