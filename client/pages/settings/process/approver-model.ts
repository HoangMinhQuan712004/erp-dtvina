import {
  ChevronsUp,
  ChevronUp,
  Crown,
  Network,
  ShieldCheck,
  TextCursorInput,
  User,
  UserRoundCog,
} from 'lucide-react';
import { fieldLabel } from '#components/approval/field-label';
import { useCallback, useMemo, useState, type ComponentType } from 'react';

import type { Tone } from '#components/tone';

import type { Choice } from '#components/approval/choice-select';
import { useListData } from '#hooks/use-list-data';

import { useRoleCatalog } from '../user-admin/hooks.js';
import type { EditorNames } from './flow-parts.js';
import {
  newSource,
  type FlowField,
  type FlowNames,
  amountWords,
  conditionsSentence,
  sourceSentence,
  type FlowCondition,
  type FlowSource,
} from './flow-model.js';

/**
 * Who approves, as ready-made sentences (docs/design/lam-lai-5-module.md, "Ngăn bước duyệt"): one select instead of four
 * choice cards and a number. A choice that needs more ("Người giữ vai trò…") shows its own control right under the
 * select; the rare sources (a chain of heads, a named unit's head, "đồng thời giữ vai trò") stay under "Khác…" with the
 * full source editor, so nothing the flow editor can say is lost.
 */
export type ApproverPick =
  'head1' | 'up1' | 'up2' | 'deputy' | 'role' | 'user' | 'field' | 'other';

export const APPROVER_PICKS: readonly ApproverPick[] = [
  'head1',
  'up1',
  'up2',
  'deputy',
  'role',
  'user',
  'field',
  'other',
];

/** An icon and a tone for each kind of approver (docs/design/lam-lai-5-module.md, principle 8): the icon says it, so a row of steps reads at a glance. */
export const APPROVER_VISUAL: Readonly<
  Record<
    ApproverPick,
    {
      readonly icon: ComponentType<{ readonly className?: string }>;
      readonly tone: Tone;
    }
  >
> = {
  head1: { icon: Crown, tone: 'violet' },
  up1: { icon: ChevronUp, tone: 'violet' },
  up2: { icon: ChevronsUp, tone: 'violet' },
  deputy: { icon: UserRoundCog, tone: 'cyan' },
  role: { icon: ShieldCheck, tone: 'blue' },
  user: { icon: User, tone: 'green' },
  field: { icon: TextCursorInput, tone: 'amber' },
  other: { icon: Network, tone: 'slate' },
};

export function pickOf(source: FlowSource): ApproverPick {
  if (source.alsoRole) return 'other';
  switch (source.kind) {
    case 'head':
      return source.level === 1
        ? 'head1'
        : source.level === 2
          ? 'up1'
          : source.level === 3
            ? 'up2'
            : 'other';
    case 'deputy':
      return source.level === 1 ? 'deputy' : 'other';
    case 'role':
    case 'user':
    case 'field':
      return source.kind;
    default:
      return 'other';
  }
}

/** The source a pick starts with; picking the pick it already is keeps what was filled in. */
export function sourceFor(pick: ApproverPick, current: FlowSource): FlowSource {
  if (pickOf(current) === pick) return current;
  switch (pick) {
    case 'head1':
      return { kind: 'head', level: 1 };
    case 'up1':
      return { kind: 'head', level: 2 };
    case 'up2':
      return { kind: 'head', level: 3 };
    case 'deputy':
      return { kind: 'deputy', level: 1 };
    case 'role':
      return newSource('role');
    case 'user':
      return newSource('user');
    case 'field':
      return newSource('field');
    case 'other':
      return newSource('headChain');
  }
}

/** The first letter in lower case, for a name set inside a sentence. */
const lowerFirst = (text: string): string =>
  text.charAt(0).toLocaleLowerCase() + text.slice(1);

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * The approver as the words of a sentence. The four ready choices read exactly as the select does, so the summary under
 * the drawer and the select never say the same thing two ways; the rest read as the flow editor's sentence.
 */
export function approverWho(
  source: FlowSource,
  fields: readonly FlowField[],
  t: Translate,
  names: FlowNames,
): string {
  const pick = pickOf(source);
  if (pick === 'head1' || pick === 'up1' || pick === 'up2' || pick === 'deputy')
    return lowerFirst(t(`quyTrinh5.approver.${pick}`));
  return sourceSentence(source, fields, t, names);
}

/** The approver in a few words, for a chip in a flow row ("Trưởng đơn vị", "Vai trò Kế toán trưởng"). */
export function approverShort(
  source: FlowSource,
  fields: readonly FlowField[],
  t: Translate,
  names: FlowNames,
): string {
  const pick = pickOf(source);
  switch (pick) {
    case 'role':
      return t('quyTrinh5.approver.short.role', {
        role:
          source.kind === 'role' && source.role ? names.role(source.role) : '…',
      });
    case 'user':
      return t('quyTrinh5.approver.short.user', {
        names:
          source.kind === 'user' && source.userIds.length
            ? source.userIds
                .map((id) => names.user(id) ?? t('approval.progress.someone'))
                .join(', ')
            : t('process.admin.flow.source.nobody'),
      });
    case 'field': {
      const field =
        source.kind === 'field'
          ? fields.find((item) => item.name === source.field)
          : undefined;
      return t('quyTrinh5.approver.short.field', {
        field: field
          ? fieldLabel(field, t)
          : source.kind === 'field' && source.field
            ? source.field
            : '…',
      });
    }
    default:
      return t(`quyTrinh5.approver.short.${pick}`);
  }
}

/** What the two approver drawers share: the roles, the fields of the type, and the names the pickers have learned. */
export function useApproverEnv(typeKey: string) {
  const roleCatalog = useRoleCatalog();
  const roles: readonly Choice[] = useMemo(
    () =>
      roleCatalog.options.map((option) => ({
        value: option.value,
        label: roleCatalog.title(option.value),
      })),
    [roleCatalog],
  );
  const fieldList = useListData<{ data: readonly FlowField[] }>(
    `approvals/types/${encodeURIComponent(typeKey)}/fields`,
  );
  const [users, setUsers] = useState<Record<string, string>>({});
  const [units, setUnits] = useState<Record<string, string>>({});
  const [catalogs, setCatalogs] = useState<Record<string, string>>({});
  const names: EditorNames = useMemo(
    () => ({
      users,
      units,
      learnUsers: (people) =>
        setUsers((old) => ({
          ...old,
          ...Object.fromEntries(
            people.map((person) => [person.id, person.name]),
          ),
        })),
      learnUnit: (id, title) =>
        setUnits((old) => (old[id] === title ? old : { ...old, [id]: title })),
      catalogs,
      learnCatalogs: (records) =>
        setCatalogs((old) => ({
          ...old,
          ...Object.fromEntries(
            records.map((record) => [record.id, record.name]),
          ),
        })),
    }),
    [users, units, catalogs],
  );
  const sentenceNames: FlowNames = useMemo(
    () => ({
      user: (id) => users[id],
      unit: (id) => units[id],
      role: (key) => roleCatalog.title(key),
      catalog: (id) => catalogs[id],
    }),
    [users, units, catalogs, roleCatalog],
  );
  /** Names a flow's detail carries (`refs`), kept over what was learned so far. */
  const learnRefs = useCallback(
    (refs: {
      readonly users: Readonly<Record<string, string>>;
      readonly units: Readonly<Record<string, string>>;
    }) => {
      setUsers((old) => ({ ...refs.users, ...old }));
      setUnits((old) => ({ ...refs.units, ...old }));
    },
    [],
  );
  return {
    roles,
    fields: fieldList.data?.data ?? [],
    loaded: Boolean(fieldList.data),
    names,
    sentenceNames,
    learnRefs,
  };
}

/**
 * The sentence under a case or step drawer: "Hoá đơn mua trên 500 triệu cần trưởng đơn vị của người lập duyệt." When the
 * only condition is on the main amount it drops the field's name; any other condition keeps it ("… khi … cần … duyệt").
 */
export function whenSummary({
  type,
  conditions,
  fields,
  t,
  names,
  locale,
  who,
}: {
  readonly type: string;
  readonly conditions: readonly FlowCondition[];
  readonly fields: readonly FlowField[];
  readonly t: Translate;
  readonly names: FlowNames;
  readonly locale: string;
  readonly who: string;
}): string {
  const only = conditions.length === 1 ? conditions[0] : undefined;
  const second = conditions.length === 2 ? conditions : undefined;
  const sentence = (text: string) =>
    text.charAt(0).toLocaleUpperCase() + text.slice(1);
  const amount = (value: unknown): string =>
    amountWords(Number(value), locale, t);
  if (
    only?.field === 'grandTotal' &&
    ['gt', 'gte', 'lt', 'lte'].includes(only.op) &&
    typeof only.value === 'number'
  )
    return sentence(
      t('conditionEditor.summaryBare', {
        type,
        when: t(`conditionEditor.bare.${only.op}`, {
          value: amount(only.value),
        }),
        who,
      }),
    );
  if (
    second?.[0].field === 'grandTotal' &&
    second[0].op === 'gte' &&
    second[1].op === 'lte' &&
    second[1].field === 'grandTotal' &&
    typeof second[0].value === 'number' &&
    typeof second[1].value === 'number'
  )
    return sentence(
      t('conditionEditor.summaryBare', {
        type,
        when: t('conditionEditor.bare.between', {
          value: amount(second[0].value),
          to: amount(second[1].value),
        }),
        who,
      }),
    );
  return sentence(
    t('chungTu.process.step.sentenceWhen', {
      type,
      when: conditionsSentence(conditions, fields, t, names, locale, ''),
      who,
    }),
  );
}
