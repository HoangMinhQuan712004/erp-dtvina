import type { ReactElement } from 'react';

import { Skeleton } from '#components/ui/skeleton';

/** Where a line of Tổng quan leads (organization-ui.md, mục 5 "Tab Tổng quan", the table "Bấm vào thì tới"). */
export type OverviewGo =
  | {
      readonly tab: 'children';
      readonly filter: 'noHead' | 'empty' | 'noDisp' | 'noRecv' | 'archSteps';
    }
  | {
      readonly tab: 'members';
      readonly position: 'lead' | 'disabled';
      readonly subtree: boolean;
    }
  | { readonly noUnit: true }
  | { readonly chart: 'noHead' | 'empty' };

export interface UnitOverviewProps {
  readonly unitId: string;
  readonly canEdit: boolean;
  readonly onGo: (go: OverviewGo) => void;
  readonly onSelect: (unitId: string) => void;
  /** Opens a person's profile sheet (T-C1). */
  readonly onPerson: (userId: string) => void;
}

/** Interim until the branch overview over `GET /api/org/units/:unitId/overview` lands. */
export function UnitOverview(_props: UnitOverviewProps): ReactElement {
  return <Skeleton className='h-40 w-full' />;
}
