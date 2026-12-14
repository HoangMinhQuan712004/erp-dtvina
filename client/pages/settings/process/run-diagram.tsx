import { useTranslation } from '@nocobase/i18n/client';
import type { StepNode } from '@erp2/approval-graph';
import { useCallback, useMemo, type ReactElement } from 'react';

import { PHONE_QUERY, useMediaQuery } from '#components/list-detail/layout';

import { Canvas, type Describe } from './flow/canvas.js';
import { PhoneList } from './flow/phone.js';
import { stepNumbers } from './flow/model.js';
import { useDescribe } from './flow/use-describe.js';
import { useApproverEnv } from './approver-model.js';
import { foldGraph, OTHERS } from './run-fold.js';
import {
  spanWords,
  type RunDetailView,
  type RunLevelView,
} from './runs-model.js';

const NONE = new Set<string>();
const noop = () => undefined;

/** "10:15 12/12/26": when somebody decided, written as the head of the drawer writes the sending time. */
function shortTime(value: string | null, language: string): string {
  if (!value) return '';
  return new Date(value).toLocaleString(language, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

/**
 * The diagram of one run, read only (docs/design/luong-duyet-dag.md, 5.8; mock-v2 22, 23): the cards of the flow page,
 * the second line of each now saying what happened there ("Lê Văn Tâm duyệt 10:15 12/12/26" green, "Đang chờ Đỗ Thu Hà,
 * 20 giờ" amber, "Kẹt 3 ngày: …" red), the path the document took drawn in the main colour and the rest dimmed. The
 * diagram is the version the run took at Gửi duyệt, never the flow as it is today.
 */
export function RunDiagram({
  detail,
  now,
}: {
  readonly detail: RunDetailView;
  readonly now: number;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const phone = useMediaQuery(PHONE_QUERY);
  const full = detail.graph;
  const folding = useMemo(
    () => (full ? foldGraph(full, detail.route?.nodes) : null),
    [full, detail.route],
  );
  const graph = folding?.graph ?? null;
  const env = useApproverEnv(detail.run.type);
  const { describe: base, issueText } = useDescribe(
    full ?? { schema: 2, nodes: [] },
    env.fields,
    env.sentenceNames,
  );
  const stuck = detail.run.stuck;
  const levelOf = useMemo(() => {
    const byNode = new Map<string, RunLevelView>();
    for (const level of detail.levels)
      if (level.node) byNode.set(level.node, level);
    return byNode;
  }, [detail.levels]);

  const who = useCallback(
    (
      level: RunLevelView | undefined,
    ): Pick<ReturnType<Describe['step']>, 'who' | 'tone'> => {
      if (!level) return { who: t('luotChay.card.notTaken') };
      const names = (status: string) =>
        level.people
          .filter((person) => person.status === status)
          .map((person) => person.name ?? t('approval.progress.someone'));
      if (level.status === 'passed' || level.status === 'carried') {
        const done = level.people
          .filter((person) => person.status === 'approved')
          .at(-1);
        const people = names('approved');
        return {
          who: t(
            level.status === 'carried'
              ? 'luotChay.card.carried'
              : 'luotChay.card.approved',
            {
              name: people.length
                ? people.join(', ')
                : t('approval.progress.someone'),
              when: shortTime(done?.decidedAt ?? null, i18n.language),
            },
          ),
          tone: 'done',
        };
      }
      if (level.status === 'rejected')
        return {
          who: t('luotChay.card.rejected', {
            name:
              names('rejected').join(', ') || t('approval.progress.someone'),
          }),
          tone: 'stuck',
        };
      if (level.status === 'skipped')
        return { who: t('luotChay.card.skipped') };
      if (level.status === 'active') {
        if (stuck && stuck.level === level.index)
          return {
            who: t('luotChay.card.stuck', {
              span: spanWords(stuck.since, now, t),
              why: t(`luotChay.stuck.short.${stuck.code}`),
            }),
            tone: 'stuck',
          };
        const open = level.people.filter((person) =>
          ['pending', 'waiting', 'queued'].includes(person.status),
        );
        const since = open.map((person) => person.createdAt).sort()[0];
        return {
          who: t('luotChay.card.waiting', {
            name:
              open
                .map((person) => person.name ?? t('approval.progress.someone'))
                .join(', ') || t('luotChay.nobody'),
            span: spanWords(since ?? detail.run.waitingSince, now, t),
          }),
          tone: 'waiting',
        };
      }
      return { who: t('luotChay.card.notYet') };
    },
    [t, i18n.language, stuck, now, detail.run.waitingSince],
  );

  const dimBranches = useMemo(
    () =>
      new Set(
        [...(folding?.folded.keys() ?? [])].map((id) => `${id}:${OTHERS}`),
      ),
    [folding],
  );
  const describe = useMemo<Describe>(
    () => ({
      ...base,
      fork: (node) => {
        const whole =
          (full?.nodes.find((item) => item.id === node.id) as typeof node) ??
          node;
        const words = base.fork(whole);
        // The second line of a split on an amount says what the document was at Gửi duyệt ("Lúc gửi: 48.500.000"),
        // not how many branches there are (mock-v2 22).
        if (whole.kind !== 'condition' || whole.rule.kind !== 'ranges')
          return words;
        const value =
          detail.route?.values[whole.rule.field] ??
          (detail.amount?.field === whole.rule.field
            ? detail.amount.value
            : undefined);
        if (typeof value !== 'number' && typeof value !== 'string')
          return words;
        return {
          ...words,
          sub: t('luotChay.card.atSend', {
            value:
              typeof value === 'number'
                ? new Intl.NumberFormat(i18n.language).format(value)
                : value,
          }),
        };
      },
      branch: (node, branch, index) => {
        if (branch.key === OTHERS)
          return t('luotChay.branch.others', {
            count: folding?.folded.get(node.id) ?? 1,
          });
        // The words of a kept branch come from the whole condition ("Từ 20 triệu"), whose bounds count every branch.
        const whole = full?.nodes.find((item) => item.id === node.id);
        if (whole && 'branches' in whole) {
          const at = whole.branches.findIndex(
            (item) => item.key === branch.key,
          );
          return base.branch(
            whole,
            whole.branches[at] ?? branch,
            at < 0 ? index : at,
          );
        }
        return base.branch(node, branch, index);
      },
      step: (node: StepNode, position: number) => {
        const words = base.step(node, position);
        return { ...words, ...who(levelOf.get(node.id)) };
      },
    }),
    [
      base,
      who,
      levelOf,
      t,
      folding,
      full,
      detail.route,
      detail.amount,
      i18n.language,
    ],
  );
  const positions = useMemo(
    () => (full ? stepNumbers(full) : new Map<string, number>()),
    [full],
  );
  const path = useMemo(
    () => (detail.route ? new Set(detail.route.nodes) : null),
    [detail.route],
  );
  if (!graph) return null;
  if (phone)
    return (
      <div data-run-diagram='' className='rounded-lg border bg-card'>
        <PhoneList
          graph={graph}
          issues={[]}
          describe={describe}
          issueText={issueText}
          positions={positions}
          selected={null}
          readOnly
          run={{ path, dimBranches }}
          onSelect={noop}
          onAdd={noop}
        />
      </div>
    );
  return (
    <div
      data-run-diagram=''
      className='overflow-auto rounded-lg border bg-(--table-head)'
    >
      <Canvas
        graph={graph}
        issues={[]}
        describe={describe}
        issueText={issueText}
        positions={positions}
        selected={null}
        changed={NONE}
        {...(path ? { path } : {})}
        dimBranches={dimBranches}
        rejectOf={null}
        zoom={1}
        readOnly
        onSelect={noop}
        onHover={noop}
        onAdd={noop}
        onMenu={noop}
        onRejectMenu={noop}
      />
    </div>
  );
}
