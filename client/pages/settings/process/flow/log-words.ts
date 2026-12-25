import type { FlowChange } from '@erp2/approval-graph';

type T = (key: string, options?: Record<string, unknown>) => string;

/** What the browser knows that a change does not carry: the title of a flow field ("Tổng thanh toán"). */
export interface WordsContext {
  readonly fieldTitle?: (name: string) => string;
}

const MILLION = 1_000_000;

/** An amount in words the way the diagram's templates say it: 20 triệu, or the plain number when it is not a whole million. */
function money(t: T, language: string, value: unknown): string {
  if (typeof value === 'number')
    return value !== 0 && value % MILLION === 0
      ? t('luongDuyet.tpl.million', { n: value / MILLION })
      : new Intl.NumberFormat(language).format(value);
  return typeof value === 'string' ? value : '';
}

/** A number of hours the way a person sets it: whole days when it is, else hours. */
function span(t: T, hours: unknown): string {
  if (typeof hours !== 'number') return '';
  return hours >= 24 && hours % 24 === 0
    ? t('luongDuyet.log.change.days', { n: hours / 24 })
    : t('luongDuyet.log.change.hours', { n: hours });
}

/**
 * The name of a branch of a fork snapshot: the administrator's, else the range it covers ("Từ 20 triệu"), else its
 * place in the list. The same words as the diagram, with amounts said in millions.
 */
export function branchName(
  t: T,
  language: string,
  fork: FlowChange['in'],
  key: string | undefined,
  /** Say the range even when the administrator gave a name (the name a branch had before it was named). */
  unnamed = false,
): string {
  if (!fork || key === undefined) return '';
  const index = fork.branches.findIndex((branch) => branch.key === key);
  const branch = fork.branches[index];
  if (!branch) return '';
  if (branch.label && !unnamed) return branch.label;
  const name = (id: string, options: Record<string, unknown>): string =>
    t(`luongDuyet.log.change.range.${id}`, options);
  if (fork.kind === 'condition' && fork.rule.kind === 'ranges') {
    const bounds = fork.rule.bounds.map((value) => money(t, language, value));
    if (index === 0) return name('below', { value: bounds[0] });
    if (index >= bounds.length)
      return name('from', { value: bounds[index - 1] });
    return name('between', { low: bounds[index - 1], high: bounds[index] });
  }
  return t('luongDuyet.branch.number', { n: index + 1 });
}

/**
 * The sentence of one change of a flow (docs/design/luong-duyet-dag.md, 5.10, "Tóm tắt thay đổi bằng lời"). The server
 * sends what changed as codes (`diffFlows`); this puts them in the user's language, `luongDuyet.log.change.*`, with the
 * old value and the new one where a setting changed ("Đổi mốc 10 triệu thành 20 triệu", "Kế toán trưởng (Từ 10 triệu):
 * đặt hạn 2 ngày", "Từ chối → Bước ngay trước, trước là Người lập") and the branch a step sits in.
 */
export function changeSentence(
  t: T,
  change: FlowChange,
  language: string,
  context: WordsContext = {},
): string {
  const list = (titles: readonly string[] | undefined): string =>
    new Intl.ListFormat(language, {
      style: 'long',
      type: 'conjunction',
    }).format(
      (titles ?? []).map(
        (title) => title || t('luongDuyet.log.change.untitled'),
      ),
    );
  const title = change.title || t('luongDuyet.log.change.untitled');
  const key = (name: string): string => `luongDuyet.log.change.${name}`;
  const steps = change.steps ?? [];
  const text = (value: unknown): string =>
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const where = branchName(t, language, change.in, change.branch);
  /** The step, with the branch it stands in: "Kế toán trưởng (Từ 10 triệu)". */
  const who = where ? t(key('inBranch'), { title, branch: where }) : title;
  /** What follows an addition or removal made inside a branch. */
  const within =
    where && change.what !== 'branch' && change.what !== 'bound'
      ? t(key('suffixBranch'), { branch: where })
      : '';
  if (change.what === 'step') {
    if (change.op === 'add')
      return (
        (change.after
          ? t(key('addStepAfter'), { title, after: change.after })
          : t(key('addStep'), { title })) + within
      );
    if (change.op === 'remove') return t(key('removeStep'), { title }) + within;
    if (change.field === 'title')
      return t(key('changeTitle'), {
        from: text(change.from),
        to: text(change.to),
      });
    return stepSentence(t, change, who, title);
  }
  if (change.what === 'parallel' || change.what === 'condition') {
    const kind = change.what === 'parallel' ? 'Parallel' : 'Condition';
    if (change.op === 'change')
      return t(key('changeFork'), { field: fieldName(t, change.field) });
    const verb = change.op === 'add' ? 'add' : 'remove';
    return (
      (steps.length
        ? t(key(`${verb}${kind}`), { steps: list(steps) })
        : t(key(`${verb}EmptyFork`))) + within
    );
  }
  if (change.what === 'branch') {
    if (change.op === 'change') {
      const name = where || title;
      if (change.field === 'label')
        return t(key('changeBranchLabel'), {
          from:
            text(change.from) ||
            branchName(t, language, change.in, change.branch, true),
          to:
            text(change.to) ||
            branchName(t, language, change.in, change.branch, true),
        });
      if (change.field === 'active')
        return t(key(change.to === false ? 'branchOff' : 'branchOn'), {
          title: name,
        });
      if (change.field === 'end')
        return t(key('changeBranchEnd'), {
          title: name,
          to: t(key(`branchEnd.${text(change.to) || 'continue'}`)),
        });
      return t(key('changeBranch'), {
        title: name,
        field: fieldName(t, change.field),
      });
    }
    const verb = change.op === 'add' ? 'add' : 'remove';
    return steps.length
      ? t(key(`${verb}BranchSteps`), { title, steps: list(steps) })
      : t(key(`${verb}Branch`), { title });
  }
  const field =
    change.in?.kind === 'condition' && change.in.rule.kind === 'ranges'
      ? context.fieldTitle?.(change.in.rule.field)
      : undefined;
  if (change.op === 'add')
    return field
      ? t(key('addBoundOn'), { to: money(t, language, change.to), field })
      : t(key('addBound'), { to: money(t, language, change.to) });
  if (change.op === 'remove')
    return field
      ? t(key('removeBoundOn'), {
          from: money(t, language, change.from),
          field,
        })
      : t(key('removeBound'), { from: money(t, language, change.from) });
  return t(key('changeBound'), {
    from: money(t, language, change.from),
    to: money(t, language, change.to),
  });
}

/** A setting of a step that changed, with the value it had and the one it has. */
function stepSentence(
  t: T,
  change: FlowChange,
  who: string,
  title: string,
): string {
  const key = (name: string): string => `luongDuyet.log.change.${name}`;
  const pair = (value: unknown): readonly unknown[] =>
    Array.isArray(value) ? value : [];
  if (change.field === 'due') {
    const [oldDue, oldRemind] = pair(change.from);
    const [newDue, newRemind] = pair(change.to);
    const parts: string[] = [];
    if (oldDue !== newDue)
      parts.push(
        newDue === null || newDue === undefined
          ? t(key('dueClear'), { who })
          : oldDue === null || oldDue === undefined
            ? t(key('dueSet'), { who, to: span(t, newDue) })
            : t(key('dueChange'), {
                who,
                from: span(t, oldDue),
                to: span(t, newDue),
              }),
      );
    if (oldRemind !== newRemind)
      parts.push(
        newRemind === null || newRemind === undefined
          ? t(key('remindClear'), { who })
          : oldRemind === null || oldRemind === undefined
            ? t(key('remindSet'), { who, to: span(t, newRemind) })
            : t(key('remindChange'), {
                who,
                from: span(t, oldRemind),
                to: span(t, newRemind),
              }),
      );
    if (parts.length) return parts.join('; ');
  }
  if (change.field === 'reject') {
    const [target] = pair(change.to);
    const to =
      target === 'step'
        ? t('luongDuyet.card.toStep', { step: change.toStep ?? '' })
        : target === 'previous'
          ? t(key('rejectPrevious'), {
              previous: change.previous ?? t('luongDuyet.card.to.submitter'),
            })
          : t(`luongDuyet.card.to.${String(target)}`, {
              defaultValue: String(target),
            });
    return t(key(target === 'end' ? 'changeRejectEnd' : 'changeReject'), {
      who,
      to,
    });
  }
  const label = (value: unknown): string => {
    const [first, second] = pair(value);
    const namespace =
      change.field === 'decide'
        ? 'luongDuyet.decide'
        : change.field === 'overdue'
          ? 'luongDuyet.due.on'
          : change.field === 'resubmit'
            ? 'luongDuyet.resubmit'
            : change.field === 'whenEmpty'
              ? 'luongDuyet.empty'
              : '';
    const raw = change.field === 'decide' ? first : value;
    const word = namespace ? t(`${namespace}.${String(raw)}`) : '';
    return change.field === 'decide' && typeof second === 'number'
      ? `${word} (${second})`
      : word;
  };
  if (
    change.field === 'decide' ||
    change.field === 'overdue' ||
    change.field === 'resubmit' ||
    change.field === 'whenEmpty'
  )
    return t(key('changeValue'), {
      who,
      field: fieldName(t, change.field),
      from: label(change.from),
      to: label(change.to),
    });
  return t(key('changeField'), {
    title: who === title ? title : who,
    field: fieldName(t, change.field),
  });
}

function fieldName(t: T, field: string | undefined): string {
  return field
    ? t(`luongDuyet.log.change.fields.${field}`, { defaultValue: field })
    : '';
}
