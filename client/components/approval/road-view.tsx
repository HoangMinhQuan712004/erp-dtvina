/**
 * The road of a saved document on its own page (mockups dv-q4 and dv-q3): the four-box strip over the lines, the
 * "Trả lại" notice and the "Quy trình" tab (the steps with their people, then every sending and decision).
 */
import { useTranslation } from '@nocobase/i18n/client';
import { Send, Undo2 } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';
import { useListData } from '#hooks/use-list-data';

import {
  asksApproval,
  levelDecidedAt,
  levelPerson,
  levelState,
  roadEvents,
  type DocumentRoad,
  type RoadPerson,
  type RoadRound,
} from './road-model.js';
import { STEP_CARD, STEP_WORD, type StepState } from './step-state.js';
import { StepStrip, type StripCell } from './step-strip.js';

function useWhen(): (at: string | null) => string {
  const { i18n } = useTranslation();
  return (at) =>
    at
      ? new Intl.DateTimeFormat(i18n.language, {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(at))
      : '';
}

const lead = (person: RoadPerson | null) => (
  <PersonAvatar
    id={person?.id ?? 'unknown'}
    name={person?.name}
    size={24}
    decorative
  />
);

interface Box {
  readonly key: string;
  readonly label: string;
  readonly word: string;
  readonly person: RoadPerson | null;
  readonly name: string;
  readonly note: string;
  readonly state: StepState;
}

/** The boxes of the newest round, then where the document goes once everyone has agreed. */
function useBoxes(road: DocumentRoad): Box[] {
  const { t } = useTranslation();
  const when = useWhen();
  const round: RoadRound | undefined = road.rounds[0];
  if (!round) return [];
  const boxes: Box[] = [
    {
      key: 'submitter',
      label: t('docRoad.submitter'),
      word:
        round.round > 1
          ? t('docRoad.times', { count: round.round })
          : when(round.submittedAt),
      person: round.submitter,
      name: round.submitter?.name ?? '',
      note: t('docRoad.sentAt', { time: when(round.submittedAt) }),
      state: 'done',
    },
    ...round.levels.map((level): Box => {
      const state = levelState(round, level);
      const person = levelPerson(level);
      const at = levelDecidedAt(level);
      return {
        key: `level:${level.index}`,
        label: level.title,
        word:
          level.status === 'skipped'
            ? t('docRoad.skipped')
            : state === 'done'
              ? t('docRoad.approvedAt', { time: when(at) })
              : state === 'current'
                ? t('docRoad.waiting')
                : state === 'rejected'
                  ? t('docRoad.returned')
                  : '',
        person,
        name: person?.name ?? level.title,
        note: at ? when(at) : '',
        state,
      };
    }),
  ];
  const units = [
    ...new Set(
      (road.work.length ? road.work : road.pending)
        .map((item) => item.unit?.title)
        .filter((title): title is string => !!title),
    ),
  ];
  if (units.length)
    boxes.push({
      key: 'after',
      label: t('docRoad.after'),
      word: '',
      person: null,
      name: units.join(', '),
      note: [
        ...new Set(
          (road.work.length ? road.work : road.pending)
            .map((item) => item.title)
            .filter((title): title is string => !!title)
            .map((title) => t(title)),
        ),
      ].join(', '),
      state: 'later',
    });
  return boxes;
}

export function RoadStrip({
  road,
}: {
  readonly road: DocumentRoad;
}): ReactElement | null {
  const boxes = useBoxes(road);
  // A document that asks nobody's approval has no strip: its work shows in "Quy trình".
  if (!asksApproval(road.rounds[0]) || !boxes.length) return null;
  const cells: StripCell[] = boxes.map((box) => ({
    key: box.key,
    label: box.label,
    word: box.word,
    lead: box.person ? lead(box.person) : <Send className='size-4' />,
    name: box.name,
    ...(box.key === 'after' ? { note: box.note } : {}),
    state: box.state,
  }));
  return <StepStrip cells={cells} />;
}

/** "Trả lại bởi …: lý do" over the lines, for the person who fixes the document. */
export function ReturnedBanner({
  road,
  type,
  recordId,
}: {
  readonly road: DocumentRoad;
  readonly type: string;
  readonly recordId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const returned =
    road.rounds[0]?.status === 'returned' ? road.rounds[0].returned : null;
  const record = useListData<{
    data: { lines?: { items?: readonly Record<string, unknown>[] } };
  }>(
    `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}`,
    { active: Boolean(returned?.lineIds.length) },
  );
  if (!returned) return null;
  const marked = (record.data?.data.lines?.items ?? []).flatMap((line, index) =>
    returned.lineIds.includes(String(line.id))
      ? [`${index + 1}. ${String(line.itemName ?? line.description ?? '')}`]
      : [],
  );
  return (
    <div
      data-slot='road-returned'
      className='flex items-start gap-2.5 rounded-xl border border-tone-rose-border bg-tone-rose-surface/50 px-3.5 py-3 text-sm'
    >
      <Undo2 className='mt-0.5 size-4 shrink-0 text-tone-rose-foreground' />
      <p>
        <b className='text-tone-rose-foreground'>
          {t('docRoad.returnedBy', { name: returned.by?.name ?? '' })}
        </b>{' '}
        {returned.reason}
        {marked.length ? (
          <span className='mt-1 block font-semibold'>
            {t('docRoad.fixLines', { lines: marked.join(', ') })}
          </span>
        ) : null}
      </p>
    </div>
  );
}

export function RoadTab({
  road,
}: {
  readonly road: DocumentRoad;
}): ReactElement {
  const { t } = useTranslation();
  const when = useWhen();
  const boxes = useBoxes(road);
  const events = roadEvents(road.rounds);
  return (
    <div data-slot='road-tab' className='grid min-w-0 gap-4'>
      {boxes.length ? (
        <ol className='flex flex-wrap items-stretch gap-3 rounded-xl border bg-muted/40 p-4'>
          {boxes.map((box) => (
            <li
              key={box.key}
              className={cn(
                'grid min-w-40 flex-1 content-start gap-1 rounded-xl border p-3',
                STEP_CARD[box.state],
              )}
            >
              <span className='flex items-baseline justify-between gap-2 text-[0.8125rem]'>
                <span className='truncate text-muted-foreground'>
                  {box.label}
                </span>
                <span className={cn('font-semibold', STEP_WORD[box.state])}>
                  {box.word}
                </span>
              </span>
              <span className='flex items-center gap-2 font-semibold'>
                {box.person ? lead(box.person) : null}
                <span className='truncate'>{box.name}</span>
              </span>
              <span className='text-[0.8125rem] text-muted-foreground'>
                {box.note}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {road.work.length ? (
        <ul className='grid divide-y rounded-xl border bg-card'>
          {road.work.map((item) => (
            <li
              key={item.id}
              className='flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2.5 text-sm'
            >
              <b>{item.title ? t(item.title) : ''}</b>
              <span className='text-muted-foreground'>{item.unit?.title}</span>
              <span>{item.assignee?.name ?? t('docRoad.unassigned')}</span>
              <span className='ms-auto text-muted-foreground'>
                {item.status === 'done'
                  ? t('docRoad.doneAt', { time: when(item.doneAt) })
                  : item.status === 'cancelled'
                    ? t('docRoad.cancelled')
                    : item.dueAt
                      ? t('docRoad.due', { time: when(item.dueAt) })
                      : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {events.length ? (
        <div className='overflow-x-auto rounded-xl border bg-card' data-scroll-x='true'>
          <table className='w-full min-w-[36rem] text-sm'>
            <thead className='bg-muted/60 text-left text-[0.8125rem] text-muted-foreground'>
              <tr>
                {(['at', 'who', 'what', 'text', 'round'] as const).map((key) => (
                  <th key={key} className='border-r px-3 py-2 font-semibold last:border-r-0'>
                    {t(`docRoad.columns.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.key} className='border-t'>
                  <td className='border-r px-3 py-2 whitespace-nowrap text-muted-foreground'>
                    {when(event.at)}
                  </td>
                  <td className='border-r px-3 py-2'>
                    <span className='flex items-center gap-2'>
                      {lead(event.who)}
                      {event.who?.name ?? t('docRoad.system')}
                    </span>
                  </td>
                  <td
                    className={cn(
                      'border-r px-3 py-2 font-semibold whitespace-nowrap',
                      event.action === 'return'
                        ? 'text-tone-rose-foreground'
                        : event.action === 'approve' || event.action === 'auto'
                          ? 'text-tone-green-foreground'
                          : 'text-primary',
                    )}
                  >
                    {t(`docRoad.actions.${event.action}`)}
                  </td>
                  <td className='border-r px-3 py-2'>
                    {event.text || (
                      <span className='text-muted-foreground'>
                        {t('docRoad.noText')}
                      </span>
                    )}
                  </td>
                  <td className='px-3 py-2 tabular-nums'>{event.round}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
