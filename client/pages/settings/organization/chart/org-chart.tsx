import { lazy, Suspense, useMemo, type ReactElement } from 'react';

import { Skeleton } from '#components/ui/skeleton';

import { buildTree, type OrgUnitRow } from '../model.js';

export interface OrgChartProps {
  /** `GET /api/org/units`, as the page loaded it. */
  readonly units: readonly OrgUnitRow[];
  readonly selectedId: string | null;
  /** `q` (search) and `hl` (`noHead` | `empty`, the highlight). */
  readonly params: URLSearchParams;
  /** Changes URL parameters; `null` removes one. */
  readonly go: (patch: Record<string, string | null>) => void;
  /** The tree filter's "show archived units". */
  readonly showArchived: boolean;
  /** True while the tree shows beside the chart. */
  readonly listShown: boolean;
  /** The ▥ button: show or hide the tree. */
  readonly onToggleList: () => void;
  /** A box was picked: select the unit, staying on the chart. */
  readonly onSelect: (unitId: string) => void;
  /** Open the unit's detail on a tab, leaving the chart. */
  readonly onOpen: (
    unitId: string,
    tab: 'overview' | 'members' | 'children',
  ) => void;
  /** "‹ Về đơn vị". */
  readonly onClose: () => void;
}

// Interim (organization-ui.md, "Đường nối giữa T-C1 và T-C2"): the previous chart until the new one lands here.
const PreviousChart = lazy(() => import('../org-chart.js'));

export function OrgChart(props: OrgChartProps): ReactElement {
  const { units, selectedId, onSelect, showArchived } = props;
  const tree = useMemo(() => buildTree(units), [units]);
  return (
    <Suspense fallback={<Skeleton className='h-96 w-full' />}>
      <PreviousChart
        tree={tree}
        selected={selectedId ?? undefined}
        onSelect={onSelect}
        showArchived={showArchived}
      />
    </Suspense>
  );
}
