import { useTranslation } from '@nocobase/i18n/client';
import {
  Building2Icon,
  FactoryIcon,
  ShoppingBasketIcon,
  ShoppingCartIcon,
  WarehouseIcon,
  type LucideIcon,
} from 'lucide-react';
import { createContext, useContext } from 'react';

import { IDENTITY_TONES, type Tone } from '#components/tone';

import {
  companyTop,
  fold,
  type Draft,
  type Grid,
  type GridUnit,
  type GridUser,
  type Op,
} from './data.js';

/** A unit's picture, from the word in its name (units store no icon). */
export function unitIcon(title: string): LucideIcon {
  const name = fold(title);
  if (/kinh doanh|ban hang|sales/u.test(name)) return ShoppingCartIcon;
  if (/mua|purchas/u.test(name)) return ShoppingBasketIcon;
  if (/kho|warehouse/u.test(name)) return WarehouseIcon;
  if (/san xuat|xuong|production/u.test(name)) return FactoryIcon;
  return Building2Icon;
}

/** The module a department works in, by the word in its name; `null` for one that names none. */
function moduleTone(title: string): Tone | null {
  const name = fold(title);
  if (/giam doc|director|board/u.test(name)) return 'violet';
  if (/kinh doanh|ban hang|sales/u.test(name)) return 'orange';
  if (/mua|purchas/u.test(name)) return 'blue';
  if (/kho|warehouse/u.test(name)) return 'teal';
  if (/san xuat|xuong|production/u.test(name)) return 'amber';
  return null;
}

/** A team takes its department's colour; a department takes its own, else its module's, else the neutral one. */
export function toneOfUnit(
  units: readonly GridUnit[],
  unitId: string,
): Tone {
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  // The departments of a company keep colours of their own; only teams take their department's.
  const top = companyTop(units)?.id;
  const seen = new Set<string>([unitId]);
  let root = unitId;
  for (
    let parent = byId.get(root)?.parentId;
    parent && parent !== top && !seen.has(parent);
    parent = byId.get(root)?.parentId
  ) {
    root = parent;
    seen.add(parent);
  }
  const unit = byId.get(root);
  return (
    (IDENTITY_TONES.find((tone) => tone === unit?.tone) as Tone | undefined) ??
    moduleTone(unit?.title ?? '') ??
    'slate'
  );
}

/** What every card, row and panel of the screen reads and writes. */
export interface OrgScreen {
  readonly grid: Grid;
  readonly draft: Draft;
  readonly users: ReadonlyMap<string, GridUser>;
  readonly ops: readonly Op[];
  readonly push: (...ops: Op[]) => void;
  readonly roleTitle: (key: string) => string;
  readonly unitTitle: (id: string) => string;
  readonly search: string;
}

export const OrgScreenContext = createContext<OrgScreen | null>(null);

export function useOrgScreen(): OrgScreen {
  const screen = useContext(OrgScreenContext);
  if (!screen) throw new Error('Outside the organisation screen.');
  return screen;
}

/** A team: it sits under a unit that is not the whole company's top. */
export const isSubUnit = (grid: Grid, unitId: string): boolean => {
  const parent = grid.units.find((unit) => unit.id === unitId)?.parentId;
  return Boolean(
    parent &&
      grid.units.some((unit) => unit.id === parent) &&
      companyTop(grid.units)?.id !== parent,
  );
};

/** "Trưởng phòng" for a top unit, "Tổ trưởng" for one under another. */
export function useSeatWords() {
  const { t } = useTranslation();
  return (seat: 'head' | 'deputy' | 'member', sub: boolean) =>
    t(`orgGrid.seat.${sub ? 'sub' : 'top'}.${seat}`);
}
