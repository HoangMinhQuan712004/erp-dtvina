/**
 * "Gửi đi sẽ qua ai" under an entry form (mockup dv-q1): asked 400 ms after the typing stops, and only when a header
 * value changed; the last answer stays while the next is read, so nothing jumps.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { GitBranch, Send } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { PersonAvatar } from '#components/person-avatar';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';
import { useIsMobile } from '#hooks/use-mobile';
import { Button } from '#components/ui/button';
import { cn } from '#lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';

import { useTakenBranches } from './road-branches.js';
import { RoadDiagram, type RoadCard } from './road-diagram.js';
import type { SendPreview } from './send-preview.js';

/** Everyone the step asks, a stand-in in place of the person away: two who may each decide are both named. */
function asks(
  step: NonNullable<SendPreview['approval']>['steps'][number],
): string {
  const names = [
    ...new Set(
      step.groups
        .flatMap((group) => group.members)
        .flatMap((member) => member.delegate?.name ?? member.name ?? []),
    ),
  ];
  return names.length > 2
    ? `${names.slice(0, 2).join(', ')} +${names.length - 2}`
    : names.join(', ');
}

export function SendStrip({
  preview,
  send,
}: {
  readonly preview: SendPreview;
  /** The form's own send button, repeated at the foot of the phone's sheet (dv-q12). */
  readonly send?: {
    readonly label: string;
    readonly disabled?: boolean;
    readonly onSelect: () => void;
  };
}): ReactElement | null {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const phone = useIsMobile();
  const taken = useTakenBranches(
    preview.type,
    preview.approval?.graph,
    preview.approval?.route,
  );
  const steps =
    preview.approval?.steps.filter((step) => step.status !== 'skipped') ?? [];
  const units = [
    ...new Set(
      preview.downstream.flatMap((step) =>
        step.unit ? [step.unit.title] : [],
      ),
    ),
  ];
  // Nothing to approve and nowhere to go: no road. With no approver the road is still "you confirm, they get it".
  if (!steps.length && !units.length) return null;
  const mine = steps.length ? t('docRoad.youSend') : t('docRoad.youConfirm');
  const face = (person: { id: string; name: string | null } | null) =>
    person ? (
      <PersonAvatar id={person.id} name={person.name} size={24} decorative />
    ) : null;
  // "Xem quy trình" (mockup dv-q2): the diagram, each step with its time and where a send-back goes.
  const start: RoadCard = {
    key: 'me',
    label: t('docRoad.submitter'),
    lead: face(preview.submitter),
    name: preview.submitter.name ?? '',
    note: mine,
    state: 'later',
  };
  const stepCards = steps.map((step, at): RoadCard => {
    const member = step.groups[0]?.members[0] ?? null;
    return {
      key: `step:${step.index}`,
      node: step.node,
      label: step.title,
      word: at === 0 ? t('docRoad.first') : undefined,
      lead: face(member),
      name: asks(step) || t('docRoad.nobody'),
      state: at === 0 ? 'current' : 'later',
      note: (
        <>
          {step.dueAfterHours ? (
            <span className='block'>
              {t('docRoad.dueHours', { hours: step.dueAfterHours })}
            </span>
          ) : null}
          {step.returnTo ? (
            <span className='block'>
              {t(
                step.returnTo === 'submitter'
                  ? 'docRoad.backToYou'
                  : step.returnTo === 'end'
                    ? 'docRoad.backEnds'
                    : step.returnTo === 'choose'
                      ? 'docRoad.backChosen'
                      : 'docRoad.backStep',
              )}
            </span>
          ) : null}
        </>
      ),
    };
  });
  const end: RoadCard | null = units.length
    ? {
        key: 'after',
        label: t('docRoad.afterApproval'),
        name: units.join(', '),
        note: [
          ...new Set(preview.downstream.map((step) => t(step.title))),
        ].join(', '),
        state: 'later',
      }
    : null;
  const nodes = [
    {
      key: 'me',
      person: preview.submitter,
      name: preview.submitter.name ?? '',
      under: mine,
    },
    ...steps.map((step) => {
      const member = step.groups[0]?.members[0];
      // Somebody stands in: they are asked, and the line says for whom. Nobody at all: it cannot be sent.
      const stand = member?.delegate;
      return {
        key: `step:${step.index}`,
        via: step.node ? taken.get(step.node) : undefined,
        person: stand ? null : (member ?? null),
        name: asks(step) || t('docRoad.noOne'),
        under: stand
          ? t('docRoad.standIn', { name: member?.name ?? '' })
          : member
            ? step.title
            : t('docRoad.askAdmin'),
        tone: stand ? 'stand' : member ? undefined : 'missing',
      };
    }),
    ...(units.length
      ? [
          {
            key: 'after',
            via: taken.get('end'),
            person: null,
            name: units.join(', '),
            under: [
              ...new Set(preview.downstream.map((step) => t(step.title))),
            ].join(', '),
          },
        ]
      : []),
  ];
  const blocked = preview.blocked ? (
    <p className='mt-2 w-full text-sm text-destructive'>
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
    </p>
  ) : null;
  // A phone has no room for the faces in a row: one sentence, and the road in a sheet from the bottom (dv-q12).
  if (phone) {
    const askedNodes = nodes.slice(1, 1 + steps.length);
    const asked = askedNodes.map((node) => node.name);
    // Nobody to ask: "Gửi Chưa có người duyệt" is no sentence; the refusal below says why.
    const nobody = askedNodes.some(
      (node) => 'tone' in node && node.tone === 'missing',
    );
    return (
      <div
        data-slot='send-strip'
        className={cn(
          'shrink-0 rounded-xl border bg-card px-4 py-2.5',
          preview.blocked && 'border-destructive/40 bg-destructive/5',
        )}
      >
        <div className='flex items-center justify-between gap-3'>
          <p className='min-w-0 text-sm font-semibold'>
            {nobody
              ? t('docRoad.roadTitle')
              : asked.length > 1
              ? t('docRoad.sendThen', {
                  first: asked[0],
                  rest: asked.slice(1).join(', '),
                })
              : asked.length
                ? t('docRoad.sendOne', { first: asked[0] })
                : t('docRoad.confirmThen', { unit: units.join(', ') })}
          </p>
          <Button
            type='button'
            variant='link'
            className='min-h-11 shrink-0 p-0'
            onClick={() => setShown(true)}
          >
            {t('docRoad.seeRoad')}
          </Button>
        </div>
        <Sheet open={shown} onOpenChange={setShown}>
          <SheetContent
            side='bottom'
            className='max-h-[85dvh] overflow-y-auto rounded-t-2xl'
          >
            <SheetHeader>
              <SheetTitle>{t('docRoad.roadTitle')}</SheetTitle>
            </SheetHeader>
            <ol
              className={cn(
                'flex flex-col px-4',
                !send && 'pb-[max(1rem,env(safe-area-inset-bottom))]',
              )}
            >
              {nodes.slice(1).map((node, index) => (
                <li key={node.key} className='flex flex-col'>
                  {index > 0 ? (
                    <span aria-hidden className='ms-4 h-3 w-0.5 bg-border' />
                  ) : null}
                  {'via' in node && node.via ? (
                    <>
                      <span className='flex items-center gap-3 py-1 text-sm font-semibold text-tone-violet-foreground'>
                        <span className='flex w-8 shrink-0 justify-center'>
                          <GitBranch className='size-4' aria-hidden />
                        </span>
                        {node.via}
                      </span>
                      <span aria-hidden className='ms-4 h-3 w-0.5 bg-border' />
                    </>
                  ) : null}
                  <span className='flex items-center gap-3'>
                    <span className='flex w-8 shrink-0 justify-center'>
                      {face(node.person)}
                    </span>
                    <span className='grid min-w-0 leading-5'>
                      <b className='text-sm break-words'>{node.name}</b>
                      <span className='text-[0.8125rem] text-muted-foreground'>
                        {node.under}
                      </span>
                    </span>
                  </span>
                </li>
              ))}
            </ol>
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
        {blocked}
      </div>
    );
  }
  return (
    <div
      data-slot='send-strip'
      className={cn(
        'flex shrink-0 flex-wrap items-center gap-x-4 rounded-xl border bg-card px-4 py-2.5',
        preview.blocked && 'border-destructive/40 bg-destructive/5',
      )}
    >
      {/* Every name is read whole: a narrow strip takes a second row, it never cuts one (#185). */}
      <ol className='flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2'>
        {nodes.map((node, index) => (
          <li key={node.key} className='flex min-w-0 items-center gap-3'>
            {index > 0 ? (
              <span aria-hidden className='h-0.5 w-8 min-w-2 bg-border' />
            ) : null}
            {'via' in node && node.via ? (
              <span
                data-slot='send-strip-branch'
                className='rounded-md bg-tone-violet-surface px-2 py-1 text-[0.8125rem] font-semibold text-tone-violet-foreground'
              >
                {node.via}
              </span>
            ) : null}
            {node.person ? (
              <PersonAvatar
                id={node.person.id}
                name={node.person.name}
                size={24}
                decorative
              />
            ) : null}
            {'tone' in node && node.tone === 'missing' ? (
              <span
                aria-hidden
                className='size-6 shrink-0 rounded-full border-2 border-dashed border-destructive'
              />
            ) : null}
            <span
              className='grid min-w-0 leading-[1.125rem]'
              title={`${node.name}, ${node.under}`}
            >
              <b
                className={cn(
                  'text-sm break-words',
                  'tone' in node &&
                    node.tone === 'missing' &&
                    'text-destructive',
                )}
              >
                {node.name}
              </b>
              <span
                className={cn(
                  'text-[0.8125rem] break-words text-muted-foreground',
                  'tone' in node &&
                    node.tone === 'stand' &&
                    'text-tone-amber-foreground',
                )}
              >
                {node.under}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <Button
        type='button'
        variant='link'
        className='ml-auto h-auto shrink-0 p-0'
        onClick={() => setShown(true)}
      >
        {t('docRoad.seeRoad')}
      </Button>
      <Dialog open={shown} onOpenChange={setShown}>
        <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-5xl'>
          <DialogHeader>
            <DialogTitle>{t('docRoad.roadTitle')}</DialogTitle>
          </DialogHeader>
          <RoadDiagram
            type={preview.type}
            graph={preview.approval?.graph}
            route={preview.approval?.route}
            start={start}
            steps={stepCards}
            end={end}
          />
        </DialogContent>
      </Dialog>
      {blocked}
    </div>
  );
}
