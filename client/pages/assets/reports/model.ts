/** What `POST /api/assets/reports/*` answers (server/assets/reports.ts). */

export interface ByLocationRow {
  readonly id: string;
  readonly number: string;
  readonly assetName: string;
  readonly location: string;
  readonly locationName: string | null;
  readonly assetCategory: string | null;
  readonly assetCategoryName: string | null;
  readonly custodian: string | null;
  readonly custodianName: string | null;
  readonly serialNumber: string | null;
  readonly manufacturer: string | null;
  readonly availableForUseDate: string | null;
  readonly assetStatus: string;
}

export interface ByLocationResult {
  readonly rows: readonly ByLocationRow[];
  readonly total: number;
  readonly groups: readonly { location: string; name: string; count: number }[];
  readonly page: number;
  readonly limit: number;
}

export interface MaintenanceDueRow {
  readonly asset: string;
  readonly assetNumber: string;
  readonly assetName: string;
  readonly maintenance: string;
  readonly task: string;
  readonly maintenanceType: string | null;
  readonly periodicity: string | null;
  readonly assignee: string | null;
  readonly assigneeName: string | null;
  readonly maintenanceStatus: string;
  readonly nextDueDate: string;
  readonly lastCompletionDate: string | null;
  readonly daysLeft: number;
  readonly overdue: boolean;
}

export interface MaintenanceDueResult {
  readonly rows: readonly MaintenanceDueRow[];
  readonly total: number;
  readonly overdue: number;
  readonly page: number;
  readonly limit: number;
}

/** The statuses a card can have with Kế toán off; the list of the filter shows them all when it is on. */
export const ASSET_STATUS_FILTERS = [
  'submitted',
  'inMaintenance',
  'outOfOrder',
  'partiallyDepreciated',
  'fullyDepreciated',
  'sold',
  'scrapped',
  'capitalized',
] as const;

/** With Kế toán off a card is only in use, in maintenance or out of order. */
export const ASSET_STATUS_OFF = ['submitted', 'inMaintenance', 'outOfOrder'] as const;
