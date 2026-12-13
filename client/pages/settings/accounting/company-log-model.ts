/** One save of the company information, as `GET /api/erp/settingsFigures/companyLog` answers it. */
export interface CompanyLogRow {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorName: string | null;
  readonly fields: Readonly<Record<string, unknown>>;
}

const SHOWN_CHARS = 48;

const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || value === '';

/** A value as the line shows it: short, and never the bytes of an image. */
export function shownValue(value: unknown): string | undefined {
  if (isEmpty(value)) return undefined;
  const text = typeof value === 'string' ? value.trim() : JSON.stringify(value);
  if (text === undefined || text.startsWith('data:')) return undefined;
  return text.length > SHOWN_CHARS ? `${text.slice(0, SHOWN_CHARS)}…` : text;
}

export type ChangeKind = 'fill' | 'edit' | 'clear';

/** What a field's change was: filled for the first time, emptied, or edited. */
export function changeKind(change: unknown): {
  kind: ChangeKind;
  before?: string;
  after?: string;
} {
  const { before, after } = (change ?? {}) as {
    before?: unknown;
    after?: unknown;
  };
  return {
    kind: isEmpty(before) ? 'fill' : isEmpty(after) ? 'clear' : 'edit',
    before: shownValue(before),
    after: shownValue(after),
  };
}
