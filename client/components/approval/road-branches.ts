/** The conditions of a flow's diagram and how their branches are called, for the road's screens. */
import { useTranslation } from '@nocobase/i18n/client';

import { useListData } from '#hooks/use-list-data';

import type { DocumentFieldInfo } from './model.js';
import { isMoneyField } from './money.js';

export interface Branch {
  readonly key: string;
  readonly label?: string;
  readonly active: boolean;
  readonly next: string;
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
  const fieldOf = (node: Node) =>
    fields.find((item) => item.name === node.rule?.field);
  const bound = (node: Node, value: number | string): string => {
    const field = fieldOf(node);
    const amount = Number(value);
    if (!field || !isMoneyField(field) || !Number.isFinite(amount))
      return typeof value === 'number' ? number.format(value) : value;
    return amount >= 1e6 && amount % 1e5 === 0
      ? t('docRoad.million', { n: number.format(amount / 1e6) })
      : number.format(amount);
  };
  const branchName = (node: Node, branch: Branch): string => {
    if (branch.label) return branch.label;
    const index = node.branches?.indexOf(branch) ?? 0;
    const bounds = node.rule?.kind === 'ranges' ? node.rule.bounds : undefined;
    if (bounds?.length) {
      if (index === 0)
        return t('luongDuyet.range.below', { value: bound(node, bounds[0]) });
      if (index >= bounds.length)
        return t('docRoad.from', {
          value: bound(node, bounds[index - 1]),
        });
      return t('luongDuyet.range.between', {
        low: bound(node, bounds[index - 1]),
        high: bound(node, bounds[index]),
      });
    }
    return index === (node.branches?.length ?? 0) - 1
      ? t('luongDuyet.branch.otherwise')
      : t('luongDuyet.branch.number', { n: index + 1 });
  };
  return { fieldOf, branchName };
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
