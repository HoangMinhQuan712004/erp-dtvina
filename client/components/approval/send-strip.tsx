/**
 * The strip under an entry form: who must approve, and who gets the work afterwards (#206, mockups dd-1 to dd-4).
 * An approver and a receiver must never be read as one another, so they stand on two differently drawn lines; a paper
 * nobody approves says so first and offers nothing to open. The last answer stays while the next is read, so nothing
 * jumps.
 */
import { useEverOpen } from '#hooks/use-ever-open';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowRight,
  CircleCheck,
  Factory,
  ListChecks,
  PackageCheck,
  PackageOpen,
  PackagePlus,
  ReceiptText,
  Send,
  ShoppingCart,
  Truck,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import {
  createElement,
  Fragment,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';
import { useIsMobile } from '#hooks/use-mobile';
import { cn } from '#lib/utils';

import { useBranchNames } from './road-branches.js';
import { levelRoads } from './send-levels.js';
import type { SendPreview } from './send-preview.js';

type Step = NonNullable<SendPreview['approval']>['steps'][number];

/** What a receiving step is drawn with: the lorry is for delivering alone. */
const WORK_ICONS: Readonly<Record<string, LucideIcon>> = {
  deliver: Truck,
  produce: Factory,
  buy: ShoppingCart,
  supply: PackageOpen,
  issue: PackageOpen,
  receive: PackageCheck,
  invoice: ReceiptText,
  produced: PackagePlus,
};

function workIcon(steps: SendPreview['downstream']): LucideIcon {
  const parts = new Set(
    steps.map((step) => step.stepId.split('.').pop() ?? ''),
  );
  const [only] = parts;
  return (parts.size === 1 && WORK_ICONS[only ?? '']) || ListChecks;
}

/** The screen's keyboard takes the room: the strip steps aside while it is up. */
function useKeyboardUp(): boolean {
  return useSyncExternalStore(
    (notify) => {
      window.visualViewport?.addEventListener('resize', notify);
      return () => window.visualViewport?.removeEventListener('resize', notify);
    },
    () =>
      Boolean(
        window.visualViewport &&
        window.innerHeight - window.visualViewport.height > 150,
      ),
    () => false,
  );
}

/** A step left unnamed is called "<who> duyệt" by the server: beside an approval's own words the verb is said twice. */
const roleOf = (title: string): string => title.replace(/ duyệt$/u, '');

const lowerFirst = (word: string, language: string): string =>
  word.charAt(0).toLocaleLowerCase(language) + word.slice(1);

export function SendStrip({
  preview,
  send,
  boxRef,
}: {
  readonly boxRef?: Ref<HTMLDivElement>;
  readonly preview: SendPreview;
  /** The form's own send button, repeated at the foot of the phone's sheet (dv-q12). */
  readonly send?: {
    readonly label: ReactNode;
    readonly disabled?: boolean;
    readonly onSelect: () => void;
  };
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [shown, setShown] = useState(false);
  const built = useEverOpen(shown);
  const phone = useIsMobile();
  const keyboard = useKeyboardUp();
  const { branchName } = useBranchNames(preview.type, preview.approval?.graph);
  const steps =
    preview.approval?.steps.filter((step) => step.status !== 'skipped') ?? [];
  const after = preview.downstream.filter((step) => step.unit);
  // No flow and nobody to get work: no road, as before.
  if (!preview.approval && !after.length) return null;
  if (phone && keyboard) return null;

  const noun = t(`docRoad.noun.${preview.type}`, {
    defaultValue: t('docRoad.noun.other'),
  });

  // Who may decide one step: any of them "hoặc", all of them "và", three or more by two names and a count.
  const people = (step: Step): ReactElement => {
    const members = step.groups.flatMap((group) => group.members);
    const unique = [
      ...new Map(
        members.map((member) => [member.delegate?.id ?? member.id, member]),
      ).values(),
    ];
    if (!unique.length)
      return (
        <b className='font-semibold text-destructive'>{t('docRoad.noOne')}</b>
      );
    const every = step.groups.every(
      (group) =>
        group.mode === 'all' ||
        group.mode === 'sequential' ||
        (group.mode === 'quorum' &&
          (group.quorum ?? 0) >= group.members.length),
    );
    const named = unique.length > 2 ? unique.slice(0, 2) : unique;
    return (
      <>
        {named.map((member, at) => (
          <Fragment key={member.id}>
            {at > 0 && unique.length === 2 ? (
              <span className='text-muted-foreground'>
                {t(every ? 'docRoad.and' : 'docRoad.or')}
              </span>
            ) : null}
            <span className='min-w-0'>
              <b className='font-semibold break-words'>
                {member.delegate?.name ?? member.name}
                {at === 0 && unique.length > 2 ? ',' : ''}
              </b>
              {member.delegate ? (
                <span className='ml-1.5 text-muted-foreground'>
                  {t('docRoad.standFor', { name: member.name ?? '' })}
                </span>
              ) : null}
            </span>
          </Fragment>
        ))}
        {unique.length > 2 ? (
          <span className='text-muted-foreground'>
            {t(every ? 'docRoad.andOthers' : 'docRoad.orOthers', {
              count: unique.length - 2,
            })}
          </span>
        ) : null}
      </>
    );
  };
  const face = (step: Step): ReactElement | null => {
    const member = step.groups[0]?.members[0];
    const who = member?.delegate ?? member;
    return who ? (
      <PersonAvatar id={who.id ?? ''} name={who.name} size={24} decorative />
    ) : null;
  };
  // A name that wraps stays under the first name, never under the face.
  const who = (step: Step, before?: ReactNode): ReactElement => (
    <span className='flex min-w-0 items-start gap-x-2.5'>
      {face(step)}
      <span className='flex min-h-6 min-w-0 flex-wrap items-center gap-x-2.5'>
        {before}
        {people(step)}
      </span>
    </span>
  );
  // Two steps with the same ones before them run at once.
  const atOnce = (at: number): boolean =>
    at > 0 && String(steps[at]?.after) === String(steps[at - 1]?.after);

  // "Thủ kho giao hàng, Trưởng ca sản xuất lập lệnh sản xuất".
  const receivers: ReactNode = after.map((step, at) => (
    <Fragment key={step.stepId}>
      {at > 0 ? ', ' : ''}
      <b className='font-semibold text-foreground'>{step.unit?.title}</b>{' '}
      {lowerFirst(t(step.title), language)}
    </Fragment>
  ));
  const workMark = createElement(workIcon(after), {
    'aria-hidden': true,
    className: 'size-[1.125rem] shrink-0 text-muted-foreground',
  });
  const taken = Object.entries(preview.approval?.route?.choices ?? {}).flatMap(
    ([nodeId, key]) => {
      const node = preview.approval?.graph?.nodes.find(
        (item) => item.id === nodeId,
      );
      if (node?.kind !== 'condition') return [];
      const branch = node.branches?.find((item) => item.key === key);
      const said = branch ? branchName(node, branch) : '';
      // A hidden figure leaves a branch without its words: nothing is said then.
      const blank =
        said === t('luongDuyet.branch.otherwise') ||
        said ===
          t('luongDuyet.branch.number', {
            n: (node.branches ?? []).findIndex((item) => item.key === key) + 1,
          });
      return said && !blank ? [lowerFirst(said, language)] : [];
    },
  );

  const blocked = preview.blocked ? (
    <span className='min-w-0 text-destructive'>
      {/* The server's own sentence is English; a flow's refusal is the company's own words and stays as written. */}
      {preview.problems
        .map((problem) => {
          if (problem.code === 'NOBODY_APPROVES')
            return t('docs.errors.NOBODY_APPROVES');
          if (problem.code !== 'APPROVERS_NOT_FOUND') return problem.message;
          const step = steps.find((item) => item.node === problem.node);
          return step
            ? t('docRoad.noApprover', { step: step.title })
            : t('docs.errors.APPROVERS_NOT_FOUND');
        })
        .join(' ')}
    </span>
  ) : null;
  const frame = cn(
    'shrink-0 rounded-xl border bg-card px-4 py-2.5 text-base',
    // The tint lies over the card's own ground: a strip stuck over the lines must not let them show through.
    preview.blocked &&
      'border-destructive/40 bg-linear-to-b from-destructive/5 to-destructive/5',
  );

  // Nobody approves: said first, then who gets the work. Nothing to open.
  if (!steps.length) {
    const sentence = after.length ? (
      <span className='min-w-0 text-muted-foreground'>
        {t('docRoad.confirmedThen')} {receivers}
      </span>
    ) : null;
    return (
      <div
        ref={boxRef}
        data-slot='send-strip'
        className={cn(frame, 'flex flex-wrap items-center gap-x-3 gap-y-1')}
      >
        {preview.blocked ? null : (
          <span className='flex items-center gap-2 text-tone-green-foreground'>
            <CircleCheck aria-hidden className='size-[1.125rem] shrink-0' />
            <b className='font-semibold'>{t('docRoad.notAsked')}</b>
          </span>
        )}
        {taken.length && !phone && !preview.blocked ? (
          <span data-slot='send-strip-why' className='text-muted-foreground'>
            {t('docRoad.paperOf', { noun, condition: taken.join(', ') })}
          </span>
        ) : null}
        {sentence && !preview.blocked ? (
          <span
            className={cn(
              'flex min-w-0 items-center gap-2',
              phone && 'w-full pl-[1.625rem]',
            )}
          >
            {phone ? null : (
              <>
                <span aria-hidden className='mx-1 h-5 w-px bg-border' />
                {workMark}
              </>
            )}
            {sentence}
          </span>
        ) : null}
        {blocked}
      </div>
    );
  }

  const askWord = (
    <span className='flex shrink-0 items-center gap-2 text-tone-orange-foreground'>
      <UserCheck aria-hidden className='size-[1.125rem] shrink-0' />
      <b className='font-semibold'>{t('docRoad.needsApproval')}</b>
    </span>
  );
  const seeLevels = (
    <Button
      type='button'
      variant='link'
      className='ml-auto h-auto shrink-0 p-0 text-base font-semibold pointer-coarse:min-h-11'
      onClick={() => setShown(true)}
    >
      {t('docRoad.seeLevels')}
    </Button>
  );
  const afterLine = after.length ? (
    <p className='flex min-w-0 items-center gap-2 text-muted-foreground'>
      {workMark}
      <span className='min-w-0'>
        {t('docRoad.approvedThen')} {receivers}
      </span>
    </p>
  ) : null;
  const body = shown ? (
    <Levels
      preview={preview}
      steps={steps}
      noun={noun}
      who={who}
      after={after.map((step) => ({
        key: step.stepId,
        icon: WORK_ICONS[step.stepId.split('.').pop() ?? ''] ?? ListChecks,
        text: (
          <>
            {t('docRoad.approvedThen')}{' '}
            <b className='font-semibold text-foreground'>{step.unit?.title}</b>{' '}
            {lowerFirst(t(step.title), language)}
          </>
        ),
      }))}
    />
  ) : null;
  const title = t('docRoad.whoApproves', { noun });

  if (phone)
    return (
      <div
        ref={boxRef}
        data-slot='send-strip'
        className={cn(frame, 'flex flex-col gap-1')}
      >
        <div className='flex items-center justify-between gap-3'>
          {askWord}
          {seeLevels}
        </div>
        {blocked ? (
          <p className='*:block *:first-letter:uppercase'>{blocked}</p>
        ) : (
          steps.map((step, at) => (
            <p key={step.index} className='min-w-0'>
              {who(
                step,
                at > 0 ? (
                  <span className='text-muted-foreground'>
                    {t(atOnce(at) ? 'docRoad.and' : 'docRoad.thenWord')}
                  </span>
                ) : null,
              )}
            </p>
          ))
        )}
        {built ? (
          <Sheet open={shown} onOpenChange={setShown}>
            <SheetContent
              side='bottom'
              className='max-h-[85dvh] overflow-y-auto rounded-t-2xl'
            >
              <SheetHeader className='pt-5 pr-14'>
                <SheetTitle className='text-[19px] leading-7 font-semibold tracking-tight'>
                  {title}
                </SheetTitle>
              </SheetHeader>
              <div
                className={cn(
                  'px-4',
                  !send && 'pb-[max(1rem,env(safe-area-inset-bottom))]',
                )}
              >
                {body}
              </div>
              {send ? (
                <div className='px-4 pb-[max(1rem,env(safe-area-inset-bottom))]'>
                  <Button
                    type='button'
                    className='min-h-12 w-full'
                    disabled={send.disabled}
                    onClick={() => {
                      setShown(false);
                      send.onSelect();
                    }}
                  >
                    <Send data-icon='inline-start' />
                    {send.label}
                  </Button>
                </div>
              ) : null}
            </SheetContent>
          </Sheet>
        ) : null}
      </div>
    );

  return (
    <div
      ref={boxRef}
      data-slot='send-strip'
      className={cn(frame, 'flex items-center gap-4')}
    >
      {/* Every name is read whole: a narrow strip takes a second row, it never cuts one (#185). */}
      <div className='grid min-w-0 flex-1 gap-1'>
        <p className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1'>
          {askWord}
          {blocked ??
            steps.map((step, at) => (
              <Fragment key={step.index}>
                {at === 0 ? null : atOnce(at) ? (
                  <span className='text-muted-foreground'>
                    {t('docRoad.and')}
                  </span>
                ) : (
                  <ArrowRight
                    aria-hidden
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                )}
                {who(step)}
              </Fragment>
            ))}
        </p>
        {afterLine}
      </div>
      {seeLevels}
      {built ? (
        <Dialog open={shown} onOpenChange={setShown}>
          <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-[620px]'>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
            </DialogHeader>
            {body}
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/** "Ai duyệt đơn này": each step as a card, what follows, and every level of the flow with this paper's marked. */
function Levels({
  preview,
  steps,
  noun,
  who,
  after,
}: {
  readonly preview: SendPreview;
  readonly steps: readonly Step[];
  readonly noun: string;
  readonly who: (step: Step) => ReactElement;
  readonly after: readonly {
    readonly key: string;
    readonly icon: LucideIcon;
    readonly text: ReactNode;
  }[];
}): ReactElement {
  const { t, i18n } = useTranslation();
  const graph = preview.approval?.graph;
  const { branchName } = useBranchNames(preview.type, graph);
  const rows = levelRoads(graph, branchName, {
    together: (names) => names.join(` ${t('docRoad.and')} `),
    then: (names) => names.map(roleOf).join(t('docRoad.andThen')),
  });
  const choices = preview.approval?.route?.choices ?? {};
  const mine = rows.findIndex((row) =>
    Object.entries(row.choices).every(([node, key]) => choices[node] === key),
  );
  const typeName = preview.typeTitle
    ? t(preview.typeTitle, { defaultValue: preview.typeTitle })
    : noun;
  return (
    <div className='flex flex-col gap-3 text-base'>
      <ol className='flex flex-col gap-3'>
        {steps.map((step, at) => (
          <li
            key={step.index}
            className='flex items-center gap-4 rounded-xl border px-4 py-3'
          >
            <span className='flex size-8 shrink-0 items-center justify-center rounded-full border border-tone-orange-foreground/30 bg-tone-orange-surface font-semibold text-tone-orange-foreground tabular-nums'>
              {at + 1}
            </span>
            <div className='grid min-w-0 gap-0.5'>
              <span className='text-muted-foreground'>
                {step.dueAfterHours
                  ? t('docRoad.stepDue', {
                      title: roleOf(step.title),
                      hours: step.dueAfterHours,
                    })
                  : roleOf(step.title)}
              </span>
              {who(step)}
              {step.returnTo !== null &&
              step.returnTo !== undefined &&
              step.returnTo !== 'submitter' ? (
                <span className='text-muted-foreground'>
                  {t(
                    step.returnTo === 'end'
                      ? 'docRoad.backEnds'
                      : step.returnTo === 'choose'
                        ? 'docRoad.backChosen'
                        : 'docRoad.backStep',
                  )}
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {after.map(({ key, icon: Icon, text }) => (
        <p
          key={key}
          className='flex items-center gap-4 px-4 text-muted-foreground'
        >
          <span className='flex w-8 shrink-0 justify-center'>
            <Icon aria-hidden className='size-[1.125rem]' />
          </span>
          <span className='min-w-0'>{text}</span>
        </p>
      ))}
      {rows.length ? (
        <section className='mt-2.5 flex flex-col gap-2'>
          <h3 className='font-semibold text-muted-foreground'>
            {t('docRoad.levelsOf', {
              type: lowerFirst(typeName, i18n.language),
            })}
          </h3>
          <ul
            data-slot='send-strip-levels'
            className='divide-y overflow-hidden rounded-xl border'
          >
            {rows.map((row, at) => (
              <li
                key={JSON.stringify(row.choices)}
                aria-current={at === mine ? 'true' : undefined}
                className={cn(
                  'grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-3 px-4 py-2.5',
                  at === mine
                    ? 'bg-tone-orange-surface font-semibold'
                    : 'max-sm:grid-cols-1',
                  at === mine && 'max-sm:grid-cols-[minmax(0,1fr)_auto]',
                )}
              >
                <span className='min-w-0 font-semibold'>
                  {row.conditions.join(', ')}
                </span>
                <span
                  className={cn(
                    'min-w-0',
                    at === mine
                      ? 'max-sm:order-3 max-sm:col-span-2'
                      : 'text-muted-foreground',
                  )}
                >
                  {row.refused
                    ? t('docRoad.cannotSend')
                    : row.stages.length
                      ? row.stages.map(roleOf).join(t('docRoad.andThen'))
                      : t('docRoad.notAsked')}
                </span>
                {at === mine ? (
                  <span className='inline-block w-20 whitespace-nowrap text-tone-orange-foreground first-letter:uppercase'>
                    {t('docRoad.thisOne', { noun })}
                  </span>
                ) : (
                  <span className='w-20 max-sm:hidden' />
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
