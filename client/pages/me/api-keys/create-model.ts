import type { PermissionGrant } from './shared.js';

/**
 * What the new-key drawer works out from the two things the server already answers (ca-nhan-v4, `04-tao-khoa`):
 * `GET /api/apiKeys/grantable` (what the person may give a key, the company's day limit, the templates) and
 * `GET /api/me/access` (the document types the person holds, grouped by module). Pure functions; no rule of the server
 * is guessed here, so a thing the server does not say is simply not offered.
 */

export interface GrantableAction {
  readonly action: string;
  readonly humanOnly: unknown;
  readonly risk?: string | null;
}
export interface GrantableEntry {
  readonly resource: { readonly type: string; readonly id: string };
  readonly title?: unknown;
  readonly actions: readonly GrantableAction[];
}
/** A module of `GET /api/me/access`. */
export interface AccessModule {
  readonly subsystem: string;
  readonly types: readonly {
    readonly type: string;
    readonly title: string;
    readonly actions: readonly string[];
  }[];
}

/** The days a key may last, in the order they are drawn; `null` is "never". */
export const EXPIRY_DAYS: readonly (number | null)[] = [30, 90, 180, 365, null];

export interface ExpiryChoice {
  readonly days: number | null;
  /** Over the company's limit (or Never where it is not allowed): drawn dimmed and cannot be picked. */
  readonly disabled: boolean;
}

/** Every choice, the ones beyond the limit marked rather than left out (the person sees why they are missing). */
export function expiryChoices(
  max: number | null,
  neverAllowed: boolean,
): readonly ExpiryChoice[] {
  return EXPIRY_DAYS.map((days) => ({
    days,
    disabled: days === null ? !neverAllowed : max !== null && days > max,
  }));
}

/** The longest life the company allows, which a new key starts on; the server's default when there is no limit. */
export function defaultExpiry(
  max: number | null,
  serverDefault: number,
): number {
  if (max === null) return serverDefault;
  const fits = EXPIRY_DAYS.filter(
    (days): days is number => days !== null && days <= max,
  );
  return fits.length ? Math.max(...fits) : Math.min(serverDefault, max);
}

/** Whether the grantable entry for `doc.<type>` lets a key only look: the `view` action, not human-only, not high risk. */
function viewAction(entry: GrantableEntry | undefined): boolean {
  return (
    entry?.actions.some(
      (action) =>
        action.action === 'view' &&
        action.humanOnly === null &&
        action.risk !== 'high',
    ) ?? false
  );
}

const docId = (type: string): string => `doc.${type}`;

/** The document types of a module that a key may be given to look at. */
export function viewableTypes(
  module: AccessModule,
  grantable: readonly GrantableEntry[],
): AccessModule['types'] {
  const byId = new Map(grantable.map((entry) => [entry.resource.id, entry]));
  return module.types.filter((type) => viewAction(byId.get(docId(type.type))));
}

/** The grants of "Chỉ xem": the view action on every viewable type of the chosen modules, nothing else. */
export function viewGrants(
  modules: readonly AccessModule[],
  chosen: ReadonlySet<string>,
  grantable: readonly GrantableEntry[],
): PermissionGrant[] {
  return modules
    .filter((module) => chosen.has(module.subsystem))
    .flatMap((module) =>
      viewableTypes(module, grantable).map((type): PermissionGrant => ({
        resource: { type: 'composite', id: docId(type.type) },
        actions: [{ action: 'view' }],
      })),
    );
}

export type ActionClass = 'view' | 'write' | 'delete' | 'other';

export function classOf(action: string): ActionClass {
  if (action === 'view' || action === 'read') return 'view';
  if (action === 'delete' || action === 'cancel') return 'delete';
  if (
    [
      'create',
      'update',
      'duplicate',
      'submit',
      'changeOwner',
      'import',
    ].includes(action)
  )
    return 'write';
  return 'other';
}

export interface GrantSummary {
  /** Objects with at least one action of the class. */
  readonly objects: Readonly<Record<ActionClass, number>>;
  readonly total: number;
  readonly held: number;
}

/** How many objects each kind of action reaches: the result column's counts. */
export function summarize(
  grants: readonly PermissionGrant[],
  held: number,
): GrantSummary {
  const objects: Record<ActionClass, number> = {
    view: 0,
    write: 0,
    delete: 0,
    other: 0,
  };
  for (const grant of grants) {
    const classes = new Set(
      grant.actions.map((entry) => classOf(entry.action)),
    );
    for (const name of classes) objects[name] += 1;
  }
  return { objects, total: grants.length, held };
}

/** The date a key made now with `days` ends, or null for never. */
export function endsOn(days: number | null, now = new Date()): Date | null {
  if (days === null) return null;
  const end = new Date(now);
  end.setDate(end.getDate() + days);
  return end;
}

/** The try-out command; the key itself is never printed, only the place the person puts it. */
export function trialCommand(origin: string, base: string): string {
  return `curl -H "x-api-key: <API_KEY>" \\\n  ${origin}${base}/swagger`;
}

/** The most a key can do per module, as the kinds of action the person holds on its document types: "Kế toán (Xem, Lập)". */
export function ceilingParts(modules: readonly AccessModule[]): readonly {
  module: string;
  classes: readonly ('view' | 'write' | 'delete')[];
}[] {
  return modules.flatMap((module) => {
    const held = new Set(
      module.types.flatMap((type) => type.actions.map(classOf)),
    );
    const classes = (['view', 'write', 'delete'] as const).filter((name) =>
      held.has(name),
    );
    return classes.length ? [{ module: module.subsystem, classes }] : [];
  });
}
