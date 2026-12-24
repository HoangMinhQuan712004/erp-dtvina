import { useTranslation } from '@nocobase/i18n/client';
import {
  BadgeCheckIcon,
  BriefcaseBusinessIcon,
  Building2Icon,
  CalculatorIcon,
  CompassIcon,
  FactoryIcon,
  FlaskConicalIcon,
  HeadsetIcon,
  IdCardIcon,
  MegaphoneIcon,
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
  unitsUnder,
  type Draft,
  type Grid,
  type GridUnit,
  type GridUser,
  type Op,
} from './data.js';

/** What a department's name says it does: its picture and its colour (units store neither unless a colour is set). */
const KINDS: ReadonlyArray<readonly [RegExp, LucideIcon, Tone]> = [
  [/giam doc|director|board/u, BriefcaseBusinessIcon, 'violet'],
  [/kinh doanh|ban hang|sales/u, ShoppingCartIcon, 'orange'],
  [/mua|purchas/u, ShoppingBasketIcon, 'blue'],
  [/kho|giao nhan|warehouse/u, WarehouseIcon, 'teal'],
  [/san xuat|xuong|production/u, FactoryIcon, 'amber'],
  [/ke toan|accounting/u, CalculatorIcon, 'green'],
  [/marketing/u, MegaphoneIcon, 'magenta'],
  [/dieu hanh|operations/u, CompassIcon, 'blue'],
  [/khach hang|customer/u, HeadsetIcon, 'rose'],
  [/nhan su|human|hr\b/u, IdCardIcon, 'magenta'],
  [/chat luong|quality/u, BadgeCheckIcon, 'cyan'],
  [/nghien cuu|phat trien|research/u, FlaskConicalIcon, 'lime'],
];

const kindOf = (title: string) => {
  const name = fold(title);
  return KINDS.find(([pattern]) => pattern.test(name));
};

/** A unit's picture, from the word in its name (units store no icon). */
export function unitIcon(title: string): LucideIcon {
  return kindOf(title)?.[1] ?? Building2Icon;
}

/** The module a department works in, by the word in its name; `null` for one that names none. */
function moduleTone(title: string): Tone | null {
  return kindOf(title)?.[2] ?? null;
}

/** The department a unit belongs to: itself, or the unit under the company's top that it hangs from. */
function departmentOf(units: readonly GridUnit[], unitId: string): GridUnit | undefined {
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
  return byId.get(root);
}

/** A team takes its department's picture, as it takes its colour. */
export function iconOfUnit(units: readonly GridUnit[], unitId: string): LucideIcon {
  return unitIcon(departmentOf(units, unitId)?.title ?? '');
}

/** A team takes its department's colour; a department takes its own, else its module's, else the neutral one. */
export function toneOfUnit(
  units: readonly GridUnit[],
  unitId: string,
): Tone {
  const unit = departmentOf(units, unitId);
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

/** Everyone in a unit and under it, in the order a reader walks the branch: the unit's own people, then each team's. */
export function branchPeople(
  units: readonly GridUnit[],
  rootId: string,
  members: (unitId: string) => string[],
): { readonly userId: string; readonly unitId: string }[] {
  const seen = new Set<string>();
  const out: { userId: string; unitId: string }[] = [];
  const walk = (unitId: string) => {
    for (const userId of members(unitId))
      if (!seen.has(userId)) {
        seen.add(userId);
        out.push({ userId, unitId });
      }
    for (const child of unitsUnder(units, unitId)) walk(child.id);
  };
  walk(rootId);
  return out;
}

/** The people of a branch, each once. */
export function useBranchCount(unitId: string): number {
  const { grid, draft } = useOrgScreen();
  return branchPeople(grid.units, unitId, (id) => [
    ...(draft.units.get(id)?.members ?? []),
  ]).length;
}
