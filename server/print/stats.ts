import type { DatabaseConnection } from '@nocobase/db';

/**
 * How much each template and target is printed, counted from the rows `PrintService` already leaves in the audit
 * trail (`print.render`): the same rows the Nhật ký tab of In ấn lists, so the two never disagree. A try on a record
 * ("In thử") is recorded with `preview: true` and is not counted. The window is `days` days; the read is capped, and
 * the answer says when the cap cut it short.
 */
export const STATS_DAYS = 30;
export const STATS_CAP = 20_000;
const RECENT = 5;
const TOP = 5;

export interface PrintRunRow {
  readonly occurredAt: unknown;
  readonly actorId: string | null;
  readonly actorName: string | null;
  readonly objectType: string | null;
  readonly objectId: string | null;
  readonly objectLabel: string | null;
  readonly changes: unknown;
}

export interface Counted {
  readonly runs: number;
  readonly people: number;
  /** ISO time of the latest print, null when there is none. */
  readonly lastAt: string | null;
  readonly lastBy: string | null;
}
export interface RecentRun {
  readonly at: string;
  readonly by: string | null;
  /** The record's number, or the report's name. */
  readonly label: string | null;
  readonly templateId: string | null;
  readonly template: string | null;
}
export interface PrintStats {
  readonly days: number;
  /** True when more rows matched than the read keeps, so the counts are a lower bound. */
  readonly truncated: boolean;
  readonly total: Counted;
  /** By target: `document:<typeKey>` or `report:<reportKey>`. */
  readonly targets: Record<string, Counted>;
  /** By template id. */
  readonly templates: Record<string, Counted>;
  readonly topPeople: { name: string; runs: number }[];
  readonly topTemplates: { id: string; name: string; runs: number }[];
}

const asDate = (value: unknown): Date =>
  value instanceof Date ? value : new Date(String(value));

const detailsOf = (changes: unknown): Record<string, unknown> => {
  let value = changes;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  const details = (value as { details?: unknown } | null)?.details;
  return details && typeof details === 'object'
    ? (details as Record<string, unknown>)
    : {};
};

const str = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

/** The target a row belongs to; reports are filed under `print.report` with the report's key as the object id. */
export const targetOf = (row: PrintRunRow): string | null => {
  if (!row.objectType) return null;
  if (row.objectType === 'print.report')
    return row.objectId ? `report:${row.objectId}` : null;
  return `document:${row.objectType}`;
};

interface Tally {
  runs: number;
  people: Set<string>;
  lastAt: number;
  lastBy: string | null;
}
const tally = (): Tally => ({
  runs: 0,
  people: new Set(),
  lastAt: 0,
  lastBy: null,
});
const bump = (t: Tally, at: number, who: string, name: string | null) => {
  t.runs += 1;
  t.people.add(who);
  if (at >= t.lastAt) {
    t.lastAt = at;
    t.lastBy = name;
  }
};
const done = (t: Tally): Counted => ({
  runs: t.runs,
  people: t.people.size,
  lastAt: t.lastAt ? new Date(t.lastAt).toISOString() : null,
  lastBy: t.lastBy,
});

/** Pure: the counts of a set of `print.render` rows. */
export function summarise(
  rows: readonly PrintRunRow[],
  days = STATS_DAYS,
  truncated = false,
): PrintStats {
  const total = tally();
  const targets = new Map<string, Tally>();
  const templates = new Map<string, Tally>();
  const people = new Map<string, number>();
  const names = new Map<string, string>();
  for (const row of rows) {
    const details = detailsOf(row.changes);
    if (details.preview === true) continue;
    const at = asDate(row.occurredAt).getTime();
    if (Number.isNaN(at)) continue;
    const who = row.actorId ?? row.actorName ?? '?';
    bump(total, at, who, row.actorName);
    const target = targetOf(row);
    if (target) {
      const t = targets.get(target) ?? tally();
      bump(t, at, who, row.actorName);
      targets.set(target, t);
    }
    const templateId = str(details.templateId);
    if (templateId) {
      const t = templates.get(templateId) ?? tally();
      bump(t, at, who, row.actorName);
      templates.set(templateId, t);
      const name = str(details.template);
      if (name) names.set(templateId, name);
    }
    if (row.actorName)
      people.set(row.actorName, (people.get(row.actorName) ?? 0) + 1);
  }
  const record = (map: Map<string, Tally>) =>
    Object.fromEntries([...map].map(([key, t]) => [key, done(t)]));
  return {
    days,
    truncated,
    total: done(total),
    targets: record(targets),
    templates: record(templates),
    topPeople: [...people]
      .map(([name, runs]) => ({ name, runs }))
      .sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name))
      .slice(0, TOP),
    topTemplates: [...templates]
      .map(([id, t]) => ({ id, name: names.get(id) ?? id, runs: t.runs }))
      .sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name))
      .slice(0, TOP),
  };
}

/** Pure: the latest prints of one target or one template, newest first. */
export function recentOf(
  rows: readonly PrintRunRow[],
  match: (row: PrintRunRow, details: Record<string, unknown>) => boolean,
): RecentRun[] {
  return rows
    .map((row) => ({ row, details: detailsOf(row.changes) }))
    .filter(
      ({ row, details }) => details.preview !== true && match(row, details),
    )
    .sort(
      (a, b) =>
        asDate(b.row.occurredAt).getTime() - asDate(a.row.occurredAt).getTime(),
    )
    .slice(0, RECENT)
    .map(({ row, details }) => ({
      at: asDate(row.occurredAt).toISOString(),
      by: row.actorName,
      label: row.objectLabel,
      templateId: str(details.templateId),
      template: str(details.template),
    }));
}

/** The `print.render` rows of the last `days` days, newest first, at most `STATS_CAP`. */
export async function loadRuns(
  connection: DatabaseConnection,
  days = STATS_DAYS,
  now = new Date(),
): Promise<{ rows: PrintRunRow[]; truncated: boolean }> {
  const since = new Date(now.getTime() - days * 86_400_000);
  const rows = await connection.query
    .selectFrom('auditEvents')
    .select([
      'occurredAt',
      'actorId',
      'actorName',
      'objectType',
      'objectId',
      'objectLabel',
      'changes',
    ])
    .where('module', '=', 'print')
    .where('action', '=', 'print.render')
    .where('result', '=', 'success')
    .where('occurredAt', '>=', since)
    .orderBy('occurredAt', 'desc')
    .limit(STATS_CAP + 1)
    .execute<PrintRunRow>();
  const truncated = rows.length > STATS_CAP;
  return { rows: truncated ? rows.slice(0, STATS_CAP) : rows, truncated };
}
