import { useTranslation } from '@nocobase/i18n/client';
import { useMemo } from 'react';

import { useDimensions } from '../dimensions/use-dimensions.js';

/** What a report of the dimensions can be cut by: the cost centre, the project, and each dimension the company switched on. */
export interface DimensionChoice {
  readonly value: string;
  readonly label: string;
  /** The options endpoint of the values. */
  readonly source: string;
}

export function useDimensionChoices(): readonly DimensionChoice[] {
  const { t } = useTranslation();
  const { active } = useDimensions();
  return useMemo(
    () => [
      {
        value: 'costCenter',
        label: t('analysis.dimension.costCenter'),
        source: 'accounting/options/costCenter',
      },
      {
        value: 'project',
        label: t('analysis.dimension.project'),
        source: 'accounting/reports/dimensionOptions/project',
      },
      ...active.map((item) => ({
        value: `dimension${item.slot}`,
        label: item.label,
        source: `accounting/reports/dimensionOptions/dimension${item.slot}`,
      })),
    ],
    [t, active],
  );
}

/** The ledger's filter that holds one value of a dimension: the name the general ledger reads it under. */
export function ledgerFilterOf(
  dimension: string,
  value: string,
): Readonly<Record<string, readonly string[]>> {
  if (dimension === 'costCenter') return { costCenters: [value] };
  if (dimension === 'project') return { projects: [value] };
  return { [dimension]: [value] };
}

/** `?name=a,b&...` for the filters of a ledger link, left out when empty. */
export function withFilters(
  base: string,
  filters: Readonly<Record<string, readonly string[]>>,
): string {
  const params = new URLSearchParams(base);
  for (const [name, ids] of Object.entries(filters))
    if (ids.length) params.set(name, ids.join(','));
  return params.toString();
}
