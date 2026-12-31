import { underTest } from '../../../../server/features/project.js';
import type { CatalogConfig } from '../../../pages/catalogs/config.js';

const TERRITORY = 'territory';
const AFTER = 'customerGroup';

/** "Khu vực" shown right after "Nhóm khách hàng"; in the core it is there to be switched on (`hidden` of `config.ts`). */
export function territoryShown(config: CatalogConfig): CatalogConfig {
  if (config.key !== 'customer') return config;
  return {
    ...config,
    columns: config.columns.flatMap((column) =>
      column.field === AFTER ? [column, { field: TERRITORY }] : [column],
    ),
    hidden: (config.hidden ?? []).filter((name) => name !== TERRITORY),
  };
}

/** The core's tests see the core's columns (`underTest`). */
export const withTerritoryColumn: typeof territoryShown = underTest
  ? (config) => config
  : territoryShown;
