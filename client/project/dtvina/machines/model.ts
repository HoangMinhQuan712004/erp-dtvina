export const MACHINE_PATH = '/fixed-assets/assets';
export const REPAIR_PATH = '/fixed-assets/asset-repairs';
export const MAINTENANCE_PATH = '/fixed-assets/asset-maintenances';

export const LINK =
  'font-medium text-primary underline-offset-3 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center';

/** What changes whether a machine is broken or due, or which orders wait for it. */
export const MACHINE_SCOPES = [
  'documents/asset',
  'documents/assetRepair',
  'documents/assetMaintenance',
  'documents/assetMaintenanceLog',
];

export interface RepairShown {
  /** Null for who may not open the repair. */
  readonly id: string | null;
  readonly number: string | null;
  readonly since: string | null;
  readonly what: string | null;
}

/** `GET dtv/machines/:id/state`. */
export interface MachineFacts {
  readonly repairs: readonly RepairShown[];
  readonly orders: readonly {
    readonly id: string;
    readonly number: string;
    readonly itemName: string;
    readonly due: string | null;
    readonly status: string;
    readonly operations: readonly string[];
  }[];
  readonly due: string | null;
  readonly maintenanceId: string | null;
}

/** One line of `GET dtv/workOrders/:id/machineRepairs`. */
export interface OrderWarning {
  readonly machine: string;
  readonly operations: readonly string[];
  readonly repair: RepairShown;
}

/** The states of the core in which a machine is in use: it may break. */
const IN_USE = [
  'submitted',
  'partiallyDepreciated',
  'fullyDepreciated',
  'inMaintenance',
];
export const mayBreak = (assetStatus: string): boolean =>
  IN_USE.includes(assetStatus);

/** The three states of the list; undefined where the core's own word stands (a draft, a machine sold). */
export function machineState(
  assetStatus: string,
  due: boolean,
): 'running' | 'repairing' | 'due' | undefined {
  if (assetStatus === 'outOfOrder') return 'repairing';
  if (!mayBreak(assetStatus)) return undefined;
  return due || assetStatus === 'inMaintenance' ? 'due' : 'running';
}
