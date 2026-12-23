/**
 * The choices a flow made for one document (mockups dv-q2, dv-q7, dv-r1): what each "Điều kiện" looked at, the branch taken, and
 * the branches not taken. Read from the diagram and the route the server sends; a value the viewer may not see is not there.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { GitBranch } from 'lucide-react';
import type { ReactElement } from 'react';

import { useListData } from '#hooks/use-list-data';

import { fieldLabel } from './field-label.js';
import { formatMoney, isMoneyField } from './money.js';
import { formatValue, type DocumentFieldInfo } from './model.js';

interface Branch {
  readonly id: string;
  readonly label?: string;
  readonly active: boolean;
}

interface Node {
  readonly id: string;
  readonly kind: string;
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

export function Conditions({
  type,
  graph,
  route,
}: {
  readonly type: string;
  readonly graph: RouteGraph | null | undefined;
  readonly route: TakenRoute | null | undefined;
}): ReactElement | null {
  const nodes = (graph?.nodes ?? []).filter(
    (node) => node.kind === 'condition' && route?.choices?.[node.id],
  );
  if (!nodes.length || !route) return null;
  return <Chosen type={type} nodes={nodes} route={route} />;
}

function Chosen({
  type,
  nodes,
  route,
}: {
  readonly type: string;
  readonly nodes: readonly Node[];
  readonly route: TakenRoute;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const described = useListData<{
    data: { fields: readonly DocumentFieldInfo[] };
  }>(`documents/${encodeURIComponent(type)}`);
  const fields = described.data?.data.fields ?? [];
  const number = new Intl.NumberFormat(i18n.language);
  const bound = (value: number | string): string =>
    typeof value === 'number' ? number.format(value) : value;
  const name = (node: Node, branch: Branch, index: number): string => {
    if (branch.label) return branch.label;
    const bounds = node.rule?.kind === 'ranges' ? node.rule.bounds : undefined;
    if (bounds?.length) {
      if (index === 0)
        return t('luongDuyet.range.below', { value: bound(bounds[0]) });
      if (index >= bounds.length)
        return t('luongDuyet.range.from', { value: bound(bounds[index - 1]) });
      return t('luongDuyet.range.between', {
        low: bound(bounds[index - 1]),
        high: bound(bounds[index]),
      });
    }
    return index === (node.branches?.length ?? 0) - 1
      ? t('luongDuyet.branch.otherwise')
      : t('luongDuyet.branch.number', { n: index + 1 });
  };
  return (
    <ul data-slot='road-conditions' className='grid gap-2'>
      {nodes.map((node) => {
        const key = node.rule?.field;
        const field = fields.find((item) => item.name === key);
        const held = key ? route.values?.[key] : undefined;
        const value =
          held === undefined || held === null || held === ''
            ? ''
            : field && isMoneyField(field) && Number.isFinite(Number(held))
              ? formatMoney(Number(held), i18n.language)
              : formatValue(held, field?.type ?? '', i18n.language, t);
        const branches = node.branches ?? [];
        const taken = route.choices[node.id];
        const passed = branches
          .map((branch, index) => ({ branch, index }))
          .filter(({ branch }) => branch.id !== taken && branch.active);
        return (
          <li
            key={node.id}
            className='flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-tone-violet-border bg-tone-violet-surface/40 px-3.5 py-2.5 text-sm'
          >
            <GitBranch className='size-4 shrink-0 text-tone-violet-foreground' />
            <span className='font-semibold text-tone-violet-foreground'>
              {field
                ? t('luongDuyet.fork.by', { field: fieldLabel(field, t) })
                : t('luongDuyet.fork.condition')}
            </span>
            {value ? <b className='tabular-nums'>{value}</b> : null}
            {branches.map((branch, index) =>
              branch.id === taken ? (
                <span
                  key={branch.id}
                  className='rounded-md bg-card px-2 py-0.5 font-semibold'
                >
                  {name(node, branch, index)}
                </span>
              ) : null,
            )}
            {passed.map(({ branch, index }) => (
              <span
                key={branch.id}
                data-passed
                className='rounded-md border border-dashed px-2 py-0.5 text-muted-foreground'
              >
                {t('docRoad.notTaken', { branch: name(node, branch, index) })}
              </span>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
