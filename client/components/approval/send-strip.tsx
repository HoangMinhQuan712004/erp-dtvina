/**
 * "Gửi đi sẽ qua ai" under an entry form (mockup dv-q1): asked 400 ms after the typing stops, and only when a header
 * value changed; the last answer stays while the next is read, so nothing jumps.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';

import { useTakenBranches } from './road-branches.js';
import { RoadDiagram, type RoadCard } from './road-diagram.js';
import type { SendPreview } from './send-preview.js';

export function SendStrip({
  preview,
}: {
  readonly preview: SendPreview;
}): ReactElement | null {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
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
  // Nothing to approve, nothing to show: where the work goes afterwards is not a road of its own.
  if (!steps.length) return null;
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
    note: t('docRoad.youSend'),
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
      name: member?.name ?? t('docRoad.nobody'),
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
      under: t('docRoad.youSend'),
    },
    ...steps.map((step) => {
      const member = step.groups[0]?.members[0];
      return {
        key: `step:${step.index}`,
        via: step.node ? taken.get(step.node) : undefined,
        person: member ?? null,
        name: member?.name ?? t('docRoad.nobody'),
        under: step.title,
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
  return (
    <div
      data-slot='send-strip'
      className='flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card px-4 py-2.5'
    >
      <ol className='flex flex-wrap items-center gap-x-3 gap-y-2'>
        {nodes.map((node, index) => (
          <li key={node.key} className='flex items-center gap-3'>
            {index > 0 ? (
              <span aria-hidden className='h-0.5 w-8 bg-border' />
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
            <span className='grid leading-[1.125rem]'>
              <b className='text-sm'>{node.name}</b>
              <span className='text-[0.8125rem] text-muted-foreground'>
                {node.under}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <Button
        type='button'
        variant='link'
        className='ml-auto h-auto p-0'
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
      {preview.blocked ? (
        <p className='mt-2 text-sm text-destructive'>
          {preview.problems.map((problem) => problem.message).join(' ')}
        </p>
      ) : null}
    </div>
  );
}
