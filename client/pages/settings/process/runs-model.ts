/**
 * Lượt chạy as the browser reads it (`GET /process/runs`, `/process/runs/counts`, `/process/runs/:id`; the shapes are
 * `server/approval/runs.ts`). docs/design/luong-duyet-dag.md, 5.8 and 6.6.
 */

/** Fired on `window` after "Thay hẳn một người", so the Uỷ quyền tab reads its list and its suggestion again. */
export const APPROVER_REPLACED = 'erp2:approver-replaced';

export type RunView = 'waiting' | 'stuck' | 'failed' | 'done' | 'all';
export const RUN_VIEWS: readonly RunView[] = [
  'waiting',
  'stuck',
  'failed',
  'done',
  'all',
];
export type StuckCode =
  | 'overdue'
  | 'nobody'
  | 'locked'
  | 'noUnit'
  | 'longWait';

export interface StuckInfo {
  readonly code: StuckCode;
  readonly level: number;
  readonly title: string;
  readonly since: string | null;
}

export interface RunPerson {
  readonly id: string;
  readonly name: string | null;
  readonly delegatedFrom: string | null;
}

export interface RunRow {
  readonly id: string;
  readonly type: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly status: string;
  readonly submitter: { readonly id: string; readonly name: string | null };
  readonly submittedAt: string;
  readonly endedAt: string | null;
  readonly active: readonly {
    readonly index: number;
    readonly title: string;
    readonly people: readonly RunPerson[];
  }[];
  readonly waitingSince: string | null;
  readonly overdueSince: string | null;
  readonly stuck: StuckInfo | null;
}

export interface RunsPage {
  readonly items: readonly RunRow[];
  readonly nextCursor: string | null;
}

export interface RunCounts {
  readonly waiting: number;
  readonly stuck: number;
  readonly stuckCapped: boolean;
  readonly failed: number;
  readonly hint: {
    readonly code: StuckCode;
    readonly title: string;
    readonly count: number;
    readonly of: number;
    readonly type: string;
  } | null;
}

export interface RunLevelView {
  readonly index: number;
  readonly node: string | null;
  readonly after: readonly number[];
  readonly title: string;
  readonly status: string;
  readonly skipReason: string | null;
  readonly returnTo: string;
  readonly returnStep: number | null;
  readonly resubmit: string;
  readonly people: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly status: string;
    readonly decidedAt: string | null;
    readonly dueAt: string | null;
    readonly createdAt: string;
    readonly delegatedFrom: string | null;
  }[];
}

export interface RunDetailView {
  readonly run: RunRow;
  readonly flow: {
    readonly id: string | null;
    readonly title: string | null;
    readonly version: number | null;
  };
  readonly graph: import('@erp2/approval-graph').FlowGraph | null;
  readonly route: {
    readonly nodes: readonly string[];
    readonly choices: Readonly<Record<string, string>>;
    readonly values: Readonly<Record<string, unknown>>;
  } | null;
  readonly levels: readonly RunLevelView[];
  readonly amount: {
    readonly field: string;
    readonly title: string;
    readonly value: number | string;
  } | null;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** A span as "3 ngày", "5 giờ" or "20 phút": the largest whole unit, never a decimal. */
export function spanWords(
  from: string | null,
  now: number,
  t: Translate,
): string {
  if (!from) return '';
  const span = Math.max(0, now - new Date(from).getTime());
  if (span >= DAY)
    return t('luotChay.span.day', { count: Math.floor(span / DAY) });
  if (span >= HOUR)
    return t('luotChay.span.hour', { count: Math.floor(span / HOUR) });
  return t('luotChay.span.minute', {
    count: Math.max(1, Math.floor(span / MINUTE)),
  });
}

/** What a stuck run says in one line (design 6.6): the reason in the viewer's words, naming the step. */
export function stuckReason(
  info: StuckInfo,
  t: Translate,
  now: number,
): string {
  return t(`luotChay.stuck.${info.code}`, {
    step: info.title,
    span: spanWords(info.since, now, t),
  });
}

/**
 * "Đang ở" of a row: the step and who it waits for ("Kế toán trưởng: Phạm Quốc Bảo"), several steps by name when a Song
 * song is open, "chưa ai giữ" when nobody can take it. A finished run has no step.
 */
export function whereWords(run: RunRow, t: Translate): string {
  if (!run.active.length) return '';
  if (run.active.length > 1)
    return run.active.map((step) => step.title).join(t('luotChay.and'));
  const [step] = run.active;
  const who = step.people.length
    ? step.people
        .map((person) => person.name ?? t('approval.progress.someone'))
        .join(', ')
    : t('luotChay.nobody');
  return `${step.title}: ${who}`;
}
