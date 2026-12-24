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
import type { FlowField } from '../flow-model.js';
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
      return t('luongDuyet.card.reject', { target, resume: again }).trim();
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
  const describe = useMemo<Describe>(
    () => ({
      step: (node, position) => {
        const first = node.who[0];
        const who = first
          ? approverShort(first, fields, t, names) +
            (node.who.length > 1
              ? t('luongDuyet.card.more', { n: node.who.length - 1 })
              : '')
          : t('luongDuyet.card.nobody');
        return {
          title:
            node.title ||
            (position ? t('luongDuyet.step.untitled', { n: position }) : who),
          who: first
            ? scopeOf(first) +
              (node.who.length > 1
                ? t('luongDuyet.card.more', { n: node.who.length - 1 })
                : '')
            : who,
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
    [fields, t, names, rejectLine, fieldTitle, number, scopeOf],
  );
  const issueText = useCallback(
    (issue: FlowIssue): string =>
      t(`luongDuyet.issue.${issue.code}`, {
        step: titleOf(issue.node),
        field: fieldTitle(text(issue.params?.field)),
        limit: issue.params?.limit,
        quorum: issue.params?.quorum,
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
