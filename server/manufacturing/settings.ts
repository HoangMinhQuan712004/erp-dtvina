import type { DatabaseConnection } from '@nocobase/db';

import { isShortEntry } from '../features/short-entry.js';

/**
 * The one row of Thiết lập Sản xuất (manufacturing_settings.json), as the later dots read it. Saved through `PUT /api/settings/manufacturing`
 * (`server/settings/erp-settings.ts`, group `manufacturing`). Defaults are ERPNext's: no allowance, the BOM decides the quantities.
 */
export interface ManufacturingSettings {
  /** How far past its quantity a work order may be made, and an entry take finished goods, in percent. */
  readonly overproductionPercentageForWorkOrder: number;
  /** How far past the need of the order an issue of materials may go, in percent (`transfer_extra_materials_percentage`). */
  readonly transferExtraMaterialsPercentage: number;
  readonly backflushRawMaterialsBasedOn: 'bom' | 'transferred';
  readonly materialConsumption: boolean;
  readonly validateComponentsQuantitiesPerBom: boolean;
  /** `enable_operations_and_job_cards`: while off, a BOM cannot be given operations (bom.py:829-839). Default off, as ERPNext. */
  readonly enableOperationsAndJobCards: boolean;
  readonly defaultWipWarehouseId: string | null;
  readonly defaultFgWarehouseId: string | null;
  /** With Kế toán on only; empty while it is off. */
  readonly defaultOperatingCostAccountId: string | null;
}

const flagOf = (value: unknown): boolean =>
  value === true || value === 1 || value === 't';

export async function readManufacturingSettings(
  connection: DatabaseConnection,
): Promise<ManufacturingSettings> {
  const row = await connection.query
    .selectFrom('manufacturingSettings')
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirst<Record<string, unknown>>();
  if (!row) throw new Error('The manufacturing settings row is missing.');
  const id = (value: unknown): string | null =>
    typeof value === 'string' && value ? value : null;
  return {
    overproductionPercentageForWorkOrder: Number(
      row.overproductionPercentageForWorkOrder ?? 0,
    ),
    transferExtraMaterialsPercentage: Number(
      row.transferExtraMaterialsPercentage ?? 0,
    ),
    backflushRawMaterialsBasedOn:
      row.backflushRawMaterialsBasedOn === 'transferred'
        ? 'transferred'
        : 'bom',
    materialConsumption:
      flagOf(row.materialConsumption) || (await isShortEntry(connection)),
    validateComponentsQuantitiesPerBom: flagOf(
      row.validateComponentsQuantitiesPerBom,
    ),
    enableOperationsAndJobCards: flagOf(row.enableOperationsAndJobCards),
    defaultWipWarehouseId: id(row.defaultWipWarehouseId),
    defaultFgWarehouseId: id(row.defaultFgWarehouseId),
    defaultOperatingCostAccountId: id(row.defaultOperatingCostAccountId),
  };
}

/** A project of short forms (`fullEntry` off) always may give a BOM operations, whatever the setting says. */
export type ShortEntry = (tx: DatabaseConnection) => Promise<boolean>;
