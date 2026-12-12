import type { AuditEvent } from './model.js';

/**
 * Identical rows in a row are one line: the same person, the same sentence, the same thing, each within a few minutes
 * of the one before it ("… (8 lần)"). Only the loaded page is read; the server, its cursors and the Excel export see
 * every row as before (docs/design/soat-phien-truoc-lam.md, "Gộp dòng giống nhau").
 */
export const GROUP_WINDOW_MS = 5 * 60 * 1000;

export interface GroupInfo {
  /** The first row of its run (the one that stays when the run is closed). */
  readonly headId: string;
  readonly head: boolean;
  /** How many rows the run has; the same on every row of it. */
  readonly count: number;
}

export interface Grouped {
  readonly shown: readonly AuditEvent[];
  /** Only rows of a run of two or more have an entry. */
  readonly info: ReadonlyMap<string, GroupInfo>;
}

const sameKind = (a: AuditEvent, b: AuditEvent, text: string, other: string) =>
  a.actorType === b.actorType &&
  a.actorId === b.actorId &&
  (a.apiKeyId ?? null) === (b.apiKeyId ?? null) &&
  a.action === b.action &&
  a.result === b.result &&
  a.objectType === b.objectType &&
  (a.objectId ?? null) === (b.objectId ?? null) &&
  text === other;

export function groupRows(
  rows: readonly AuditEvent[],
  sentenceOf: (event: AuditEvent) => string,
  open: ReadonlySet<string>,
): Grouped {
  const runs: AuditEvent[][] = [];
  const texts = new Map<string, string>();
  for (const row of rows) {
    const text = sentenceOf(row);
    texts.set(row.id, text);
    const run = runs[runs.length - 1];
    const last = run?.[run.length - 1];
    if (
      run &&
      last &&
      sameKind(last, row, texts.get(last.id)!, text) &&
      Math.abs(
        new Date(last.occurredAt).getTime() -
          new Date(row.occurredAt).getTime(),
      ) <= GROUP_WINDOW_MS
    )
      run.push(row);
    else runs.push([row]);
  }
  const shown: AuditEvent[] = [];
  const info = new Map<string, GroupInfo>();
  for (const run of runs) {
    const [head] = run;
    if (!head) continue;
    if (run.length > 1)
      run.forEach((row, index) =>
        info.set(row.id, {
          headId: head.id,
          head: index === 0,
          count: run.length,
        }),
      );
    shown.push(...(run.length > 1 && !open.has(head.id) ? [head] : run));
  }
  return { shown, info };
}
