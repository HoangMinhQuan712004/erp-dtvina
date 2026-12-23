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

import { Conditions } from './conditions.js';
import type { SendPreview } from './send-preview.js';
import { StepStrip, type StripCell } from './step-strip.js';

export function SendStrip({
  preview,
}: {
  readonly preview: SendPreview;
}): ReactElement | null {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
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
  // "Xem quy trình" (mockup dv-q2): every step of the flow, the ones this document skips included.
  const roadCells: StripCell[] = [
    {
      key: 'me',
      label: t('docRoad.submitter'),
      lead: face(preview.submitter),
      name: preview.submitter.name ?? '',
      note: t('docRoad.youSend'),
      state: 'done',
    },
    ...(preview.approval?.steps ?? []).map((step): StripCell => {
      const member = step.groups[0]?.members[0] ?? null;
      const skipped = step.status === 'skipped';
      return {
        key: `step:${step.index}`,
        label: step.title,
        word: step.index === steps[0]?.index ? t('docRoad.first') : undefined,
        lead: skipped ? null : face(member),
        name: skipped
          ? t('docRoad.notAsked')
          : (member?.name ?? t('docRoad.nobody')),
        state: step.index === steps[0]?.index ? 'current' : 'later',
        // dv-q2: how long this step has, and where a send-back goes.
        note: skipped ? undefined : (
          <>
            {step.dueAfterHours ? (
              <span className='block truncate'>
                {t('docRoad.dueHours', { hours: step.dueAfterHours })}
              </span>
            ) : null}
            {step.returnTo ? (
              <span className='block truncate'>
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
    }),
    ...(units.length
      ? [
          {
            key: 'after',
            label: t('docRoad.afterApproval'),
            lead: null,
            name: units.join(', '),
            note: [
              ...new Set(preview.downstream.map((step) => t(step.title))),
            ].join(', '),
            state: 'later' as const,
          },
        ]
      : []),
  ];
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
        person: member ?? null,
        name: member?.name ?? t('docRoad.nobody'),
        under: step.title,
      };
    }),
    ...(units.length
      ? [
          {
            key: 'after',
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
        <DialogContent className='sm:max-w-4xl'>
          <DialogHeader>
            <DialogTitle>{t('docRoad.roadTitle')}</DialogTitle>
          </DialogHeader>
          <StepStrip cells={roadCells} />
          <Conditions
            type={preview.type}
            graph={preview.approval?.graph}
            route={preview.approval?.route}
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
