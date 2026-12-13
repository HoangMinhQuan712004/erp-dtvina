import { EMPTY_ACCESS, type DataScope } from '../model.js';
import {
  isRisk,
  LEVELS,
  levelOf,
  type Draft,
  type Level,
  type VisibleSection,
} from './modules.js';

export interface RoleTableRow {
  readonly key: string;
  readonly title: string;
  /** Modules of the section that hold any action, out of the modules shown. */
  readonly objects: number;
  readonly total: number;
  readonly level: Level;
  /** Plain actions, in the order the standard columns run. */
  readonly chips: readonly { key: string; label: string }[];
  /** The high-risk actions held, shown apart in the risk tone. */
  readonly risky: readonly { key: string; label: string }[];
  readonly scopes: readonly DataScope[];
  readonly section: VisibleSection;
}

/** The standard action names in the order a person reads them; anything else follows by title. */
const ORDER = [
  'view',
  'print',
  'create',
  'update',
  'submit',
  'duplicate',
  'changeOwner',
  'delete',
  'cancel',
  'export',
  'import',
];

/**
 * One row per subsystem: what its modules hold together. The row is a reading of the draft, never an editor; editing
 * stays in the cards and the grid. A module's own line is under the row (`Overview`, one card), so a name still opens
 * its drawer.
 */
export function rowsOf(
  sections: readonly VisibleSection[],
  draft: Draft,
  columnLabel: (column: string) => string,
): RoleTableRow[] {
  return sections.map((section) => {
    const plain = new Map<string, string>();
    const risky = new Map<string, string>();
    const scopes = new Set<DataScope>();
    let level: Level = 'none';
    let objects = 0;
    for (const module of section.visible) {
      const access = draft[module.key] ?? EMPTY_ACCESS;
      if (!access.actions.length) continue;
      objects += 1;
      const own = levelOf(module, access);
      if (LEVELS.indexOf(own) > LEVELS.indexOf(level)) level = own;
      if (access.scope && module.scopes.length) scopes.add(access.scope);
      for (const name of access.actions) {
        const action = module.actions.find((item) => item.name === name);
        const key = action?.column ?? `own:${name}`;
        const label = action?.column
          ? columnLabel(action.column)
          : (action?.title ?? name);
        (isRisk(module, name) ? risky : plain).set(key, label);
      }
    }
    const rank = (key: string) => {
      const index = ORDER.indexOf(key);
      return index < 0 ? ORDER.length : index;
    };
    const list = (map: Map<string, string>) =>
      [...map]
        .map(([key, label]) => ({ key, label }))
        .sort((a, b) => rank(a.key) - rank(b.key));
    return {
      key: section.key,
      title: section.title,
      objects,
      total: section.visible.length,
      level,
      chips: list(plain),
      risky: list(risky),
      scopes: [...scopes],
      section,
    };
  });
}
