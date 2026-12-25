import { useTranslation } from '@nocobase/i18n/client';
import type {
  ConditionNode,
  FlowGraph,
  FlowIssue,
  ParallelNode,
  StepNode,
} from '@erp2/approval-graph';
import { useCallback, useMemo } from 'react';

import type { Describe } from './canvas.js';
import { stepNumbers } from './model.js';
import { approverShort } from '../approver-model.js';
import { sourceSentence, type FlowField } from '../flow-model.js';
import type { FlowNames, FlowSource } from '../flow-model.js';
import type { RoleHolders } from './data.js';
import { fieldLabel } from '#components/approval/field-label';

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/** How the diagram says things in the user's language: the words on a card and the sentence of each finding. */
export function useDescribe(
  graph: FlowGraph,
  fields: readonly FlowField[],
  names: FlowNames,
  holders?: RoleHolders,
): { describe: Describe; issueText: (issue: FlowIssue) => string } {
  const { t, i18n } = useTranslation();
  const language = i18n?.language ?? 'vi-VN';
  const number = useMemo(() => new Intl.NumberFormat(language), [language]);
  const fieldTitle = useCallback(
    (name: string): string => {
      const field = fields.find((item) => item.name === name);
      return field ? fieldLabel(field, t) : name;
    },
    [fields, t],
  );
  const titleOf = useCallback(
    (id: string | undefined): string => {
      const node = graph.nodes.find((item) => item.id === id);
      if (node?.kind !== 'step') return '';
      if (node.title) return node.title;
      return t('luongDuyet.step.untitled', {
        n: stepNumbers(graph).get(node.id) ?? '',
      });
    },
    [graph, t],
  );
  const rejectLine = useCallback(
    (step: StepNode): string => {
      const target =
        step.returnTo === 'step'
          ? t('luongDuyet.card.toStep', { step: titleOf(step.returnStep) })
          : t(`luongDuyet.card.to.${step.returnTo}`);
      const again =
        step.returnTo === 'end'
          ? ''
          : step.resubmit === 'resume'
            ? t('luongDuyet.card.resume')
            : t('luongDuyet.card.restart');
      // Only the branch that ends the document rejects it; every other one returns it (#179).
      return t(
        step.returnTo === 'end'
          ? 'luongDuyet.card.rejectEnd'
          : 'luongDuyet.card.reject',
        { target, resume: again },
      ).trim();
    },
    [t, titleOf],
  );
  /** The second line of a card: one named person if the first source resolves to exactly one, else its scope; never the title again. */
  const scopeOf = useCallback(
    (source: FlowSource): string => {
      switch (source.kind) {
        case 'user':
          return source.userIds.length
            ? source.userIds
                .map((id) => names.user(id) ?? t('approval.progress.someone'))
                .join(', ')
            : t('luongDuyet.card.nobody');
        case 'role': {
          const held = holders?.[source.role];
          if (held?.total === 1 && held.people[0]) return held.people[0].name;
          return held && held.total > 1
            ? t('luongDuyet.card.scope.role', { n: held.total })
            : t('luongDuyet.card.scope.roleOne');
        }
        case 'field':
          return t('luongDuyet.card.scope.field', {
            field: fieldTitle(source.field),
          });
        default:
          return t(`luongDuyet.card.scope.${source.kind}`);
      }
    },
    [names, holders, t, fieldTitle],
  );
  /** Every source named: "Trưởng, phó Phòng Kinh doanh, Trần Quốc Hưng". The head and deputies of one unit read as one. */
  const whoOf = useCallback(
    (sources: readonly FlowSource[]): string => {
      const parts: string[] = [];
      const done = new Set<string>();
      for (const source of sources) {
        if (source.kind !== 'unitHead' && source.kind !== 'unitDeputies') {
          parts.push(scopeOf(source));
          continue;
        }
        const unit = names.unit(source.unitId);
        if (!unit || source.alsoRole) {
          parts.push(
            unit ? sourceSentence(source, fields, t, names) : scopeOf(source),
          );
          continue;
        }
        if (done.has(source.unitId)) continue;
        done.add(source.unitId);
        const has = (kind: string) =>
          sources.some(
            (item) =>
              item.kind === kind &&
              'unitId' in item &&
              item.unitId === source.unitId &&
              !item.alsoRole,
          );
        const key =
          has('unitHead') && has('unitDeputies')
            ? 'both'
            : has('unitHead')
              ? 'head'
              : 'deputies';
        parts.push(t(`luongDuyet.card.unit.${key}`, { unit }));
      }
      return parts.join(', ');
    },
    [scopeOf, names, fields, t],
  );
  const describe = useMemo<Describe>(
    () => ({
      step: (node, position) => {
        const first = node.who[0];
        const title =
          node.title ||
          (position ? t('luongDuyet.step.untitled', { n: position }) : '');
        const who = first ? whoOf(node.who) : t('luongDuyet.card.nobody');
        return {
          title:
            title ||
            (first
              ? approverShort(first, fields, t, names)
              : t('luongDuyet.card.nobody')),
          who,
          reject: rejectLine(node),
        };
      },
      fork: (node: ConditionNode | ParallelNode) => ({
        title:
          node.kind === 'parallel'
            ? t('luongDuyet.fork.parallel')
            : node.rule.kind === 'ranges' && node.rule.field
              ? t('luongDuyet.fork.by', { field: fieldTitle(node.rule.field) })
              : t('luongDuyet.fork.condition'),
        sub: t('luongDuyet.fork.branches', { n: node.branches.length }),
      }),
      branch: (node, branch, index) => {
        if (branch.label) return branch.label;
        if (node.kind === 'condition' && node.rule.kind === 'ranges') {
          const bounds = node.rule.bounds.map((value) =>
            typeof value === 'number' ? number.format(value) : String(value),
          );
          if (index === 0)
            return t('luongDuyet.range.below', { value: bounds[0] });
          if (index >= bounds.length)
            return t('luongDuyet.range.from', { value: bounds[index - 1] });
          return t('luongDuyet.range.between', {
            low: bounds[index - 1],
            high: bounds[index],
          });
        }
        if (node.kind === 'condition' && index === node.branches.length - 1)
          return t('luongDuyet.branch.otherwise');
        return t('luongDuyet.branch.number', { n: index + 1 });
      },
      words: {
        start: t('luongDuyet.start'),
        approved: t('luongDuyet.approved'),
        posted: t('luongDuyet.posted'),
        refused: t('luongDuyet.refused'),
        cancelled: t('luongDuyet.cancelled'),
        add: t('luongDuyet.add.title'),
        off: t('luongDuyet.branch.off'),
        noApproval: t('luongDuyet.branch.noApproval'),
        noStep: t('luongDuyet.branch.noStep'),
      },
    }),
    [fields, t, names, rejectLine, fieldTitle, number, whoOf],
  );
  const issueText = useCallback(
    (issue: FlowIssue): string =>
      t(`luongDuyet.issue.${issue.code}`, {
        step: titleOf(issue.node),
        field: fieldTitle(text(issue.params?.field)),
        limit: issue.params?.limit,
        quorum: issue.params?.quorum,
        units: Array.isArray(issue.params?.units)
          ? (issue.params.units as string[]).join(', ')
          : '',
        people: issue.params?.people,
        roles: Array.isArray(issue.params?.roles)
          ? (issue.params.roles as string[])
              .map((role) => names.role(role))
              .join(', ')
          : names.role(text(issue.params?.role)),
        what: text(issue.params?.what)
          ? t(`luongDuyet.limit.${text(issue.params?.what)}`)
          : '',
        defaultValue: issue.message,
      }),
    [t, titleOf, fieldTitle, names],
  );
  return { describe, issueText };
}
