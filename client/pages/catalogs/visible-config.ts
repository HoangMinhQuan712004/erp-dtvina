/**
 * Application change (.agents/rules/features.md, "Phần client"): a catalog's screen settings without what is switched
 * off. The same hidden fields as the description's (`#lib/visible-type`), for what `config.ts` names by itself.
 */
import { useMemo } from 'react';

import { useFeatureOff, useHiddenFields, type HiddenOf } from '#lib/features';

import {
  CATALOG_CONFIGS,
  type CatalogConfig,
  type CatalogKey,
} from './config.js';
import { withTerritoryColumn } from '../../project/dtvina/customer/list-columns.js';

export function visibleCatalogConfig(
  config: CatalogConfig,
  hidden: HiddenOf,
  noAccounting: boolean,
): CatalogConfig {
  const shown = (name: string) => {
    const [first, second] = name.split('.');
    return second === undefined
      ? !hidden.field(first)
      : !hidden.line(first, second);
  };
  const names = (list: readonly string[] | undefined) => list?.filter(shown);
  const inherits = noAccounting ? undefined : config.inherits;
  const columns = config.columns.filter((column) => shown(column.field));
  const form = config.form.flatMap((group) => {
    const rows = group.rows.filter((row) =>
      typeof row === 'string' ? shown(row) : true,
    );
    if (rows.length === group.rows.length) return [group];
    return rows.length ? [{ ...group, rows }] : [];
  });
  const unchanged =
    inherits === config.inherits &&
    columns.length === config.columns.length &&
    form.length === config.form.length &&
    form.every((group, index) => group === config.form[index]) &&
    [config.hidden, config.filters, config.card, config.keepOnCreateMore].every(
      (list) => !list || list.every(shown),
    );
  if (unchanged) return config;
  return {
    ...config,
    inherits,
    columns,
    form,
    ...(config.hidden ? { hidden: names(config.hidden) } : {}),
    ...(config.filters ? { filters: names(config.filters) } : {}),
    ...(config.card ? { card: names(config.card) } : {}),
    ...(config.keepOnCreateMore
      ? { keepOnCreateMore: names(config.keepOnCreateMore) }
      : {}),
  };
}

export function useCatalogConfig(key: CatalogKey): CatalogConfig {
  const hidden = useHiddenFields(key);
  const noAccounting = useFeatureOff('accounting');
  return useMemo(
    // Project edition: dtvina, the territory is a column of the customers.
    () => visibleCatalogConfig(withTerritoryColumn(CATALOG_CONFIGS[key]!), hidden, noAccounting),
    [key, hidden, noAccounting],
  );
}
