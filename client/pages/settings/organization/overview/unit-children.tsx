import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';

import type { OrgUnitRow } from '../model.js';

export interface UnitChildrenProps {
  readonly unit: OrgUnitRow;
  readonly units: readonly OrgUnitRow[];
  readonly canEdit: boolean;
  /** `all` (every level) and `f` (the chip filters). */
  readonly params: URLSearchParams;
  readonly go: (patch: Record<string, string | null>) => void;
  readonly onSelect: (unitId: string) => void;
  /** T-C1's "Chuyển cấp trên…" dialog. */
  readonly onMove: (unitIds: readonly string[]) => void;
  /** T-C1's "Lưu trữ…" dialog. */
  readonly onArchive: (unitIds: readonly string[]) => void;
  readonly onCreate: (parentId: string) => void;
}

/** Interim until the Đơn vị con table lands: the direct children as links. */
export function UnitChildren({
  unit,
  units,
  onSelect,
}: UnitChildrenProps): ReactElement {
  const children = units.filter((row) => row.parentId === unit.id);
  return (
    <ul className='flex flex-col'>
      {children.map((child) => (
        <li key={child.id}>
          <Button variant='link' onClick={() => onSelect(child.id)}>
            {child.title}
          </Button>
        </li>
      ))}
    </ul>
  );
}
