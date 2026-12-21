/**
 * Application change (docs/design/tat-phan-he.md, .agents/rules/features.md, "Phần client"): what is switched off, as
 * the client reads it from `GET /api/features`. One context, filled by `client/routing/features-provider.tsx`; without a
 * provider (a page test) nothing is off.
 */
import { createContext, useContext, useMemo } from 'react';

import { closedBy } from '../../server/features/closed.js';
import type { FeatureKey } from '../../server/features/manifest.js';

export type { FeatureKey };

/** Per child table: its hidden fields, or `'*'` for the whole table. */
export interface HiddenTypeFields {
  readonly fields: readonly string[];
  readonly lines: Readonly<Record<string, readonly string[] | '*'>>;
}

export interface FeaturesAnswer {
  readonly disabled: readonly FeatureKey[];
  readonly hiddenFields?: Readonly<Record<string, HiddenTypeFields>>;
  readonly hiddenSettings?: Readonly<Record<string, readonly string[]>>;
}

export interface FeaturesState {
  /** `pending` before the first answer; `failed` when there has never been one. */
  readonly status: 'pending' | 'ready' | 'failed';
  readonly answer: FeaturesAnswer;
  /** Reads again; a failed read keeps the last answer. */
  readonly reload: () => Promise<void>;
  /**
   * False before anyone has signed in (the sign-in page): the answer is then "nothing is off" only because nothing was
   * asked. A hook that calls a route of a part that may be off waits for true, or the closed route answers 404 for nothing
   * (the part-off paths are refused before the sign-in check). Left out, it is true.
   */
  readonly signedIn?: boolean;
}

export const NOTHING_OFF: FeaturesAnswer = { disabled: [] };

export const FeaturesContext = createContext<FeaturesState>({
  status: 'ready',
  answer: NOTHING_OFF,
  reload: () => Promise.resolve(),
});

export function useFeatures(): FeaturesState {
  return useContext(FeaturesContext);
}

export function useFeatureOff(key: FeatureKey): boolean {
  return useContext(FeaturesContext).answer.disabled.includes(key);
}

/** Whether a whole document type or catalog is closed: its records are not asked for. */
export function useTypeClosed(type: string): boolean {
  const { disabled } = useContext(FeaturesContext).answer;
  return disabled.length > 0 && closedBy(disabled).types.has(type);
}

/**
 * The settings item behind the company and what hangs on it: the books' own, and with Kế toán off (it is then refused to
 * everyone) the System settings item (server/features/company-access.ts).
 */
export function useCompanyItem(): string {
  return useFeatureOff('accounting')
    ? 'erp.systemSettings'
    : 'accounting.settings';
}

export interface HiddenOf {
  /** A header field of the type. */
  readonly field: (name: string) => boolean;
  /** A whole child table. */
  readonly table: (line: string) => boolean;
  /** A field of a child table (also true when the whole table is hidden). */
  readonly line: (line: string, field: string) => boolean;
}

const NOTHING_HIDDEN: HiddenOf = {
  field: () => false,
  table: () => false,
  line: () => false,
};

export function hiddenOf(
  answer: FeaturesAnswer,
  type: string | undefined,
): HiddenOf {
  const hidden = type ? answer.hiddenFields?.[type] : undefined;
  if (!hidden) return NOTHING_HIDDEN;
  return {
    field: (name) => hidden.fields.includes(name),
    table: (line) => hidden.lines[line] === '*',
    line: (line, field) => {
      const fields = hidden.lines[line];
      return fields === '*' || Boolean(fields?.includes(field));
    },
  };
}

/** What of one type is hidden. Stable while the answer is. */
export function useHiddenFields(type: string | undefined): HiddenOf {
  const { answer } = useContext(FeaturesContext);
  return useMemo(() => hiddenOf(answer, type), [answer, type]);
}

const NONE: ReadonlySet<string> = new Set();

/** The hidden fields of a `/api/settings/:group` group. */
export function useHiddenSettings(group: string): ReadonlySet<string> {
  const { answer } = useContext(FeaturesContext);
  return useMemo(() => {
    const hidden = answer.hiddenSettings?.[group];
    return hidden?.length ? new Set(hidden) : NONE;
  }, [answer, group]);
}
