/** The conditions of a flow's diagram and how their branches are called, for the road's screens. */
import { useTranslation } from '@nocobase/i18n/client';

import { useListData } from '#hooks/use-list-data';

import { fieldLabel } from './field-label.js';
import type { DocumentFieldInfo } from './model.js';
import { isMoneyField } from './money.js';

export interface Branch {
  readonly key: string;
  readonly label?: string;
  readonly active: boolean;
  readonly next: string;
  /** "Đi hết nhánh thì": go on, approve now, or refuse sending. */
  readonly end?: 'continue' | 'approve' | 'refuse';
  /** A rules branch: every condition must hold; the last one ("Còn lại") has none. */
  readonly when?: readonly BranchCondition[];
}

export interface BranchCondition {
  readonly field: string;
  readonly op: string;
  readonly value?: string | number | boolean | readonly (string | number)[];
}

export interface Node {
  readonly id: string;
  readonly kind: string;
  readonly next?: string;
  readonly join?: string;
  readonly title?: string;
  readonly rule?: {
    readonly kind: 'ranges' | 'rules';
    readonly field?: string;
    readonly bounds?: readonly (number | string)[];
  };
  readonly branches?: readonly Branch[];
}

export interface RouteGraph {
  readonly nodes: readonly Node[];
  /** What the ids the conditions compare with are called (units), added by the server. */
  readonly names?: Readonly<Record<string, string>>;
}

export interface TakenRoute {
  readonly nodes: readonly string[];
  readonly choices: Readonly<Record<string, string>>;
  readonly values?: Readonly<Record<string, unknown>>;
}

/**
 * What a branch not taken says: the steps that stand on it, as what would happen there. Only a branch with no step says
 * who is then not asked.
 */
export function passedBranchText(
  there: readonly string[],
  walked: readonly string[],
): {
  readonly key: 'stepsApprove' | 'noNeed' | 'noMore';
  readonly steps: string;
} {
  if (there.length) return { key: 'stepsApprove', steps: there.join(', ') };
  if (walked.length) return { key: 'noNeed', steps: walked.join(', ') };
  return { key: 'noMore', steps: '' };
}

/** How a condition's field and its branches are called: the administrator's label, else the range. */
export function useBranchNames(
  type: string,
  graph: RouteGraph | null | undefined,
) {
  const { t, i18n } = useTranslation();
  const forks = graph?.nodes.some((node) => node.kind === 'condition');
  const described = useListData<{
    data: { fields: readonly DocumentFieldInfo[] };
  }>(`documents/${encodeURIComponent(type)}`, {
    active: Boolean(forks),
    remember: true,
  });
  const fields = described.data?.data.fields ?? [];
  const number = new Intl.NumberFormat(i18n.language);
  /** The field a condition looks at: the ranges' own, else the one field every rules branch compares. */
  const fieldNameOf = (node: Node): string | undefined => {
    if (node.rule?.field) return node.rule.field;
    const named = new Set(
      (node.branches ?? []).flatMap((branch) =>
        (branch.when ?? []).map((item) => item.field),
      ),
    );
    return named.size === 1 ? [...named][0] : undefined;
  };
  const fieldNamed = (name: string | undefined) =>
    fields.find((item) => item.name === name);
  const fieldOf = (node: Node) => fieldNamed(fieldNameOf(node));
  const fieldTitle = (name: string): string => {
    const field = fieldNamed(name);
    if (field) return fieldLabel(field, t);
    return name === 'unitId' ? t('luongDuyet.cond.unit') : '';
  };
  const bound = (
    name: string | undefined,
    value: number | string | boolean,
  ): string => {
    const field = fieldNamed(name);
    const amount = Number(value);
    if (!field || !isMoneyField(field) || !Number.isFinite(amount))
      return typeof value === 'number'
        ? number.format(value)
        : typeof value === 'boolean'
          ? t(value ? 'approval.task.yes' : 'approval.task.no')
          : (graph?.names?.[value] ?? value);
    return inMillions(amount)
      ? t('docRoad.million', { n: number.format(amount / 1e6) })
      : number.format(amount);
  };
  const inMillions = (amount: number): boolean =>
    amount >= 1e6 && amount % 1e5 === 0;
  /** Two figures in millions name the unit once: "Từ 100 đến dưới 500 triệu". */
  const lowBound = (
    name: string | undefined,
    low: number | string,
    high: number | string,
  ): string => {
    const field = fieldNamed(name);
    return field &&
      isMoneyField(field) &&
      inMillions(Number(low)) &&
      inMillions(Number(high))
      ? number.format(Number(low) / 1e6)
      : bound(name, low);
  };
  /** "Từ 50 triệu", "Phòng Kinh doanh", "Số lượng trên 10": one condition in words; empty when it cannot be said. */
  const conditionWords = (item: BranchCondition): string => {
    if (item.value === undefined) return '';
    const list = Array.isArray(item.value)
      ? (item.value as readonly (string | number)[])
      : [item.value as string | number | boolean];
    const said = list.map((value) => bound(item.field, value));
    // An id nobody gave a name says nothing to a reader.
    if (
      said.some((word) => /^[0-9]{12,}$|^[0-9a-f]{8}-[0-9a-f]{4}-/u.test(word))
    )
      return '';
    const value = said.join(', ');
    const field = fieldNamed(item.field);
    const money = Boolean(field && isMoneyField(field));
    const unit =
      item.field === 'unitId' || Boolean(graph?.names?.[String(list[0])]);
    const op = item.op === 'in' || item.op === 'within' ? 'eq' : item.op;
    if (!['eq', 'ne', 'gt', 'gte', 'lt', 'lte'].includes(op)) return '';
    const words = t(`luongDuyet.cond.${op}`, { value });
    if (money || unit) return words;
    const title = fieldTitle(item.field);
    return title ? `${title} ${words.toLocaleLowerCase(i18n.language)}` : words;
  };
  const NEGATED: Readonly<Record<string, string>> = {
    gte: 'lt',
    lt: 'gte',
    gt: 'lte',
    lte: 'gt',
    eq: 'ne',
    ne: 'eq',
  };
  /** What "Còn lại" means: the one other test the other way round. */
  const remainderWords = (node: Node, branch: Branch): string => {
    const others = (node.branches ?? []).filter((item) => item !== branch);
    const [only] = others;
    const when = others.length === 1 ? only?.when : undefined;
    if (when?.length !== 1) return '';
    const [test] = when;
    if (test.field === 'unitId') return t('luongDuyet.cond.otherUnit');
    const op = NEGATED[test.op];
    return op ? conditionWords({ ...test, op }) : '';
  };
  const branchName = (node: Node, branch: Branch): string => {
    const index = node.branches?.indexOf(branch) ?? 0;
    const bounds = node.rule?.kind === 'ranges' ? node.rule.bounds : undefined;
    let words = '';
    if (bounds?.length) {
      const field = node.rule?.field;
      words =
        index === 0
          ? t('luongDuyet.range.below', { value: bound(field, bounds[0]) })
          : index >= bounds.length
            ? t('docRoad.from', { value: bound(field, bounds[index - 1]) })
            : t('luongDuyet.range.between', {
                low: lowBound(field, bounds[index - 1], bounds[index]),
                high: bound(field, bounds[index]),
              });
    } else if (node.rule?.kind === 'rules') {
      words = branch.when?.length
        ? branch.when.map(conditionWords).every(Boolean)
          ? branch.when.map(conditionWords).join(', ')
          : ''
        : remainderWords(node, branch);
    }
    // The administrator's own name stands first, the test still follows.
    if (branch.label)
      return words && words !== branch.label
        ? `${branch.label}: ${words}`
        : branch.label;
    if (words) return words;
    return index === (node.branches?.length ?? 0) - 1
      ? t('luongDuyet.branch.otherwise')
      : t('luongDuyet.branch.number', { n: index + 1 });
  };
  return { fieldOf, fieldNameOf, fieldTitle, branchName };
}

/**
 * The branch each condition took, by the node the document reaches through it (`end` when nothing follows): the chip
 * of the short strip ("Từ 50 triệu", mockup dv-r1).
 */
export function useTakenBranches(
  type: string,
  graph: RouteGraph | null | undefined,
  route: TakenRoute | null | undefined,
): ReadonlyMap<string, string> {
  const { branchName } = useBranchNames(type, graph);
  const nodes = new Map((graph?.nodes ?? []).map((node) => [node.id, node]));
  const found = new Map<string, string>();
  for (const node of nodes.values()) {
    if (node.kind !== 'condition' || !node.join) continue;
    const taken = node.branches?.find(
      (branch) => branch.key === route?.choices[node.id],
    );
    if (!taken) continue;
    let at: string | undefined = taken.next;
    for (let guard = 0; guard < 20 && at; guard += 1) {
      const next: Node | undefined = nodes.get(at);
      if (next?.kind !== 'join') break;
      at = next.next;
    }
    if (at) found.set(at, branchName(node, taken));
  }
  return found;
}
