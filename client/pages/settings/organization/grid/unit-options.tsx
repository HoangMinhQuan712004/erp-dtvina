import { useMemo } from 'react';

import { IconTile } from '#components/icon-tile';

import type { GridUnit } from './data.js';
import { toneOfUnit, unitIcon, useOrgScreen } from './model.js';
import type { PickOption } from './pick.js';

/** The units as choices, each with its picture. */
export function useUnitOptions(): (
  units: readonly GridUnit[],
  disabled?: (unit: GridUnit) => boolean,
) => PickOption[] {
  const { grid } = useOrgScreen();
  return useMemo(
    () => (units, disabled) =>
      units.map((unit) => ({
        value: unit.id,
        label: unit.title,
        icon: (
          <IconTile
            icon={unitIcon(unit.title)}
            tone={toneOfUnit(grid.units, unit.id)}
            size={32}
            className='size-6 [&>svg]:size-3.5'
          />
        ),
        disabled: disabled?.(unit),
      })),
    [grid.units],
  );
}
