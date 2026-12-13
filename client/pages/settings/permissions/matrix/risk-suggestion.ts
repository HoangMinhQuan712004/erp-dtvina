import type { Draft, MatrixModel, MatrixModule } from './modules.js';

/** What `GET /api/erp/settingsFigures/roleUsage` returns (M5), the parts the suggestion reads. */
export interface RoleUsageData {
  readonly role: string;
  readonly days: number;
  /** People holding the role; with nobody holding it, nothing is "unused by them". */
  readonly holders: number;
  readonly rows: readonly {
    readonly module: string;
    readonly action: string;
    readonly count: number;
  }[];
  /** More (module, action) pairs were used than the route lists: an absent pair proves nothing. */
  readonly truncated: boolean;
}

export interface UnusedRisk {
  readonly moduleKey: string;
  readonly moduleTitle: string;
  /** The stored action name, such as `delete`. */
  readonly action: string;
  readonly actionTitle: string;
}

/**
 * The permission actions whose use the trail records one to one: a document type's own `record.delete` and
 * `record.cancel` (rows of `doc.<type key>`). The other risk columns (export, import) leave other traces, so a missing
 * row proves nothing and they are never suggested.
 */
const TRAIL_ACTION: Readonly<Record<string, string>> = {
  delete: 'record.delete',
  cancel: 'record.cancel',
};

/**
 * Risk permissions the role holds that none of its holders used in the window (04-vai-tro, "Việc nên làm trước"). Only
 * what the saved role holds, in the matrix's order. Nothing at all when nobody holds the role or the usage was cut
 * short, so the page never claims a permission is unused on partial evidence.
 */
export function unusedRiskGrants(
  model: MatrixModel,
  saved: Draft,
  usage: RoleUsageData | undefined,
): readonly UnusedRisk[] {
  // A reply that is not the usage shape (an error body, an older server) gives no hint rather than a wrong one.
  if (
    !usage ||
    !Array.isArray(usage.rows) ||
    !(usage.holders > 0) ||
    usage.truncated
  )
    return [];
  const rows: RoleUsageData['rows'] = usage.rows;
  const used = new Set(rows.map((row) => `${row.module}\u0000${row.action}`));
  const found: UnusedRisk[] = [];
  for (const module of model.modules) {
    if (module.kind !== 'document' || !module.type) continue;
    const held = saved[module.key]?.actions ?? [];
    for (const action of module.actions) {
      const trail = TRAIL_ACTION[action.name];
      if (!trail || !action.highRisk || !held.includes(action.name)) continue;
      if (used.has(`doc.${module.type.key}\u0000${trail}`)) continue;
      found.push({
        moduleKey: module.key,
        moduleTitle: module.title,
        action: action.name,
        actionTitle: action.title,
      });
    }
  }
  return found;
}

export interface ModuleUse {
  readonly action: string;
  readonly actionTitle: string;
  /** Times the role's holders used it in the window; 0 only when the usage is complete, so "never" is proven. */
  readonly count: number;
}

/**
 * "Ai dùng gần đây" of a module's drawer: for each traced risk action (`delete`, `cancel`) the role holds on a document
 * type, how many times its holders used it in the window. A count of zero is only said when the usage is complete and
 * someone holds the role; a use that was seen is always said.
 */
export function moduleUse(
  module: MatrixModule,
  held: readonly string[],
  usage: RoleUsageData | undefined,
): readonly ModuleUse[] {
  if (
    !usage ||
    !Array.isArray(usage.rows) ||
    module.kind !== 'document' ||
    !module.type
  )
    return [];
  const rows: RoleUsageData['rows'] = usage.rows;
  const complete = usage.holders > 0 && !usage.truncated;
  const found: ModuleUse[] = [];
  for (const action of module.actions) {
    const trail = TRAIL_ACTION[action.name];
    if (!trail || !held.includes(action.name)) continue;
    const count = rows
      .filter(
        (row) =>
          row.module === `doc.${module.type!.key}` && row.action === trail,
      )
      .reduce((sum, row) => sum + row.count, 0);
    if (count > 0 || complete)
      found.push({ action: action.name, actionTitle: action.title, count });
  }
  return found;
}
