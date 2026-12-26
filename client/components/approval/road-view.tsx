/**
 * The road of a saved document on its own page (mockups dv-q4 and dv-q3): the four-box strip over the lines, the
 * "Trả lại" notice and the "Quy trình" tab (the steps with their people, then every sending and decision).
 */
import { useTranslation } from '@nocobase/i18n/client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { Send, Undo2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import type { DocumentTypeDescription } from '#components/document-list';
import { PersonAvatar } from '#components/person-avatar';
import { useShownName } from '#components/shown-name';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';

import {
  asksApproval,
  levelDecidedAt,
  levelPerson,
  levelState,
  levelWaiting,
  roadEvents,
  type DocumentRoad,
  type RoadPerson,
  type RoadRound,
} from './road-model.js';
import { RoadDiagram, type RoadCard } from './road-diagram.js';
import { fieldLabel } from './field-label.js';
import { resendNote } from './resend-note.js';
import type { StepState } from './step-state.js';
import { StepStrip, type StripCell } from './step-strip.js';

/**
 * When something happened on the road: today only the time, another day its date ("23/12"); `full` keeps both, for the
 * history.
 */
function useWhen(): (at: string | null, full?: boolean) => string {
  const { i18n } = useTranslation();
  const part = (options: Intl.DateTimeFormatOptions, date: Date) =>
    new Intl.DateTimeFormat(i18n.language, options).format(date);
  return (at, full) => {
    if (!at) return '';
    const date = new Date(at);
    const time = part({ hour: '2-digit', minute: '2-digit' }, date);
    // Vietnamese writes a day and month with a hyphen on its own; the app writes 23/12.
    const day = part({ day: '2-digit', month: '2-digit' }, date).replace(
      '-',
      '/',
    );
    if (date.toDateString() === new Date().toDateString()) return time;
    return full ? `${day} ${time}` : day;
  };
}

/** A stored value as text: a number or words; anything else says nothing. */
const words = (raw: unknown): string =>
  typeof raw === 'string'
    ? raw
    : typeof raw === 'number' || typeof raw === 'boolean'
      ? String(raw)
      : '';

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
  readonly node?: string | null;
  readonly label: string;
  readonly word: string;
  readonly person: RoadPerson | null;
  readonly name: string;
  readonly note: string;
  readonly state: StepState;
}

/** The boxes of the newest round, then where the document goes once everyone has agreed. */
function useBoxes(road: DocumentRoad, justApproved?: string): Box[] {
  const shownName = useShownName();
  const { t } = useTranslation();
  const when = useWhen();
  const round: RoadRound | undefined = road.rounds[0];
  if (!round) return [];
  const boxes: Box[] = [
    {
      key: 'submitter',
      label: t(round.sentBy ? 'docRoad.maker' : 'docRoad.submitter'),
      word:
        round.round > 1
          ? t('docRoad.times', { count: round.round })
          : t('docRoad.sentAt', { time: when(round.submittedAt) }),
      person: round.submitter,
      name: shownName(round.submitter),
      // The corner already says when; a later round says it here, the corner holding the round.
      note: round.sentBy
        ? t(round.round > 1 ? 'docRoad.resentBy' : 'docRoad.sentBy', {
            name: round.sentBy.name ?? '',
          })
        : round.round > 1
          ? t('docRoad.sentAt', { time: when(round.submittedAt) })
          : '',
      state: 'done',
    },
    ...round.levels.map((level): Box => {
      // The reader's own yes, still on its way: the step says it at once and names only them (#267).
      const mine = level.tasks.find(
        (task) => task.taskId === justApproved && task.status === 'pending',
      );
      const state = mine ? 'done' : levelState(round, level);
      const person = mine?.assignee ?? levelPerson(level);
      const at = levelDecidedAt(level);
      return {
        key: `level:${level.index}`,
        node: level.node,
        label: level.title,
        word: mine
          ? t('docRoad.justApproved')
          : level.status === 'skipped'
            ? t('docRoad.skipped')
            : state === 'done'
              ? t('docRoad.approvedAt', { time: when(at) })
              : state === 'current'
                ? t('docRoad.waiting')
                : state === 'rejected'
                  ? t('docRoad.returned')
                  : '',
        person,
        name:
          (state === 'current' ? levelWaiting(level) : person?.name) ||
          level.title,
        // "Duyệt 09:52" already says the time.
        note: at && state !== 'done' ? when(at) : '',
        state,
      };
    }),
  ];
  // The work made, and the steps that still wait to make theirs.
  const after = [...road.work, ...road.pending];
  const units = [
    ...new Set(
      after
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
          after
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
  justApproved,
}: {
  readonly road: DocumentRoad;
  /** The task the reader has just approved, while the road does not say so yet. */
  readonly justApproved?: string;
}): ReactElement | null {
  const boxes = useBoxes(road, justApproved);
  // A document that asks nobody's approval has no strip: its work shows in "Quy trình".
  if (!asksApproval(road.rounds[0]) || !boxes.length) return null;
  const cells: StripCell[] = boxes.map((box) => ({
    key: box.key,
    label: box.label,
    word: box.word,
    lead: box.person ? lead(box.person) : <Send className='size-4 shrink-0' />,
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
  const shownName = useShownName();
  const { t } = useTranslation();
  const { session } = useAuthentication();
  const me = session?.user.id;
  const returned =
    road.rounds[0]?.status === 'returned' ? road.rounds[0].returned : null;
  const record = useListData<{
    data: { lines?: { items?: readonly Record<string, unknown>[] } };
  }>(
    `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}`,
    { active: Boolean(returned?.lineIds.length) },
  );
  if (!returned) return <ChangedBanner road={road} type={type} />;
  const marked = (record.data?.data.lines?.items ?? []).flatMap(
    (line, index) =>
      returned.lineIds.includes(String(line.id))
        ? [`${index + 1}. ${words(line.itemName ?? line.description)}`]
        : [],
  );
  return (
    <div
      data-slot='road-returned'
      className='flex items-start gap-2.5 rounded-xl border border-tone-rose-border bg-tone-rose-surface/50 px-3.5 py-3 text-sm'
    >
      <Undo2 className='mt-0.5 size-4 shrink-0 text-tone-rose-foreground' />
      <div className='min-w-0 flex-1'>
        <b className='text-tone-rose-foreground'>
          {t('docRoad.returnedBy', { name: returned.by?.name ?? '' })}
        </b>{' '}
        {returned.reason}
        {marked.length ? (
          <span className='mt-1 block font-semibold'>
            {t('docRoad.fixLines', { lines: marked.join(', ') })}
          </span>
        ) : null}
        {me && me === road.rounds[0]?.submitter?.id ? (
          <ResendNote recordId={recordId} name={returned.by?.name ?? ''} />
        ) : (
          <span className='mt-1 block font-semibold'>
            {t('docRoad.returnedTo', {
              name: shownName(road.rounds[0]?.submitter),
            })}
          </span>
        )}
      </div>
    </div>
  );
}

export function RoadTab({
  road,
  type,
}: {
  readonly type: string;
  readonly road: DocumentRoad;
}): ReactElement {
  const { t } = useTranslation();
  const when = useWhen();
  const boxes = useBoxes(road);
  const events = roadEvents(road.rounds);
  const card = (box: Box): RoadCard => ({
    key: box.key,
    node: box.node,
    label: box.label,
    word: box.word,
    lead: box.person ? lead(box.person) : undefined,
    name: box.name,
    note: box.note,
    state: box.state,
  });
  return (
    <div data-slot='road-tab' className='grid min-w-0 gap-4'>
      {boxes.length ? (
        // A phone draws the cards straight on the page (dv-q12).
        <div className='rounded-xl border bg-card p-3 max-sm:border-0 max-sm:bg-transparent max-sm:p-0'>
          <RoadDiagram
            type={type}
            graph={road.rounds[0]?.graph}
            route={road.rounds[0]?.route}
            start={card(boxes[0])}
            steps={boxes
              .filter((box) => box.key.startsWith('level:'))
              .map(card)}
            end={boxes.at(-1)?.key === 'after' ? card(boxes.at(-1)!) : null}
          />
        </div>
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
        <div
          className='overflow-x-auto rounded-xl border bg-card'
          data-scroll-x='true'
        >
          <table className='w-full min-w-[36rem] text-sm'>
            <thead className='bg-muted/60 text-left text-[0.8125rem] text-muted-foreground'>
              <tr>
                {(['at', 'who', 'what', 'text', 'round'] as const).map(
                  (key) => (
                    <th
                      key={key}
                      className='border-r px-3 py-2 font-semibold last:border-r-0'
                    >
                      {t(`docRoad.columns.${key}`)}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.key} className='border-t'>
                  <td className='border-r px-3 py-2 whitespace-nowrap text-muted-foreground'>
                    {when(event.at, true)}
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

/** "… đã sửa": shown to whoever approves again (mockup dv-r5): the note of the resending and each changed value. */
function ChangedBanner({
  road,
  type,
}: {
  readonly road: DocumentRoad;
  readonly type: string;
}): ReactElement | null {
  const shownName = useShownName();
  const { t, i18n } = useTranslation();
  const round = road.rounds[0];
  const changes = round?.status === 'running' ? round.changes : null;
  const changed = Boolean(changes?.fields.length || changes?.lines.length);
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${encodeURIComponent(type)}`,
    { active: changed, remember: true },
  );
  if (!round || (!changed && !(round.round > 1 && round.message))) return null;
  const description = described.data?.data;
  const value = (raw: unknown): string =>
    raw === null || raw === undefined || raw === ''
      ? '—'
      : typeof raw === 'number' || /^-?\d+(\.\d+)?$/u.test(words(raw))
        ? Number(raw).toLocaleString(i18n.language)
        : words(raw);
  const said = (
    fields: readonly { field: string; from: unknown; to: unknown }[],
    table?: string,
  ) =>
    fields.flatMap((change) => {
      const field = (
        table
          ? description?.lines.find((entry) => entry.key === table)?.fields
          : description?.fields
      )?.find((entry) => entry.name === change.field);
      if (!field) return [];
      // A choice is said in its own words, never as the value stored.
      const chosen = (raw: unknown): string => {
        const option = field.options?.find((one) => one.value === raw);
        return option ? t(option.title) : value(raw);
      };
      // A link holds an id: it says that it changed, not what it was.
      const id = /^[0-9a-f]{8}-[0-9a-f]{4}-|^default-/u.test(words(change.to));
      return [
        id
          ? fieldLabel(field, t)
          : `${fieldLabel(field, t)} ${chosen(change.from)} → ${chosen(change.to)}`,
      ];
    });
  // Sums and their copies in other currencies follow from the lines: of them only the document's total is said.
  const derived =
    /^(base|net|total|rounded|rounding|inWords)|(amount|Amount|Qty|InWords|Weight|stockQty)$|^(amount|stockQty)$/u;
  const written = (
    fields: readonly { field: string; from: unknown; to: unknown }[],
  ) =>
    fields.filter(
      (change) => change.field === 'grandTotal' || !derived.test(change.field),
    );
  const rows = [
    ...said(written(changes?.fields ?? [])),
    ...(changes?.lines ?? []).flatMap((line) => {
      // The tax split per item follows from the lines and the tax rows.
      if (line.table === 'itemWiseTaxDetails') return [];
      const head =
        line.kind === 'added'
          ? t('docRoad.lineAdded', { line: line.position })
          : line.kind === 'removed'
            ? t('docRoad.lineRemoved', { line: line.position })
            : t('docRoad.lineChanged', { line: line.position });
      const detail =
        line.kind === 'changed'
          ? said(written(line.fields), line.table).join(', ')
          : '';
      // A changed line with nothing to say (only figures that follow changed, a tax row among them) is not named.
      if (line.kind === 'changed') return detail ? [`${head}: ${detail}`] : [];
      return [head];
    }),
  ];
  return (
    <div
      data-slot='changed-banner'
      className='rounded-xl border bg-tone-blue-surface/40 px-4 py-3 text-sm'
    >
      <p className='font-semibold'>
        {t('docRoad.changedBy', {
          name: shownName(round.sentBy ?? round.submitter),
        })}
      </p>
      {rows.length ? <p>{rows.join('; ')}</p> : null}
      {round.message ? (
        <p className='text-muted-foreground'>{round.message}</p>
      ) : null}
    </div>
  );
}

/** The note that goes with the resending, under the reason it was returned. */
function ResendNote({
  recordId,
  name,
}: {
  readonly recordId: string;
  readonly name: string;
}): ReactElement {
  const { t } = useTranslation();
  const [text, setText] = useState(() => resendNote.get(recordId));
  return (
    <Input
      className='mt-2 bg-card'
      value={text}
      maxLength={500}
      aria-label={t('docRoad.resendNote', { name })}
      placeholder={t('docRoad.resendNote', { name })}
      onChange={(event) => {
        setText(event.target.value);
        resendNote.set(recordId, event.target.value);
      }}
    />
  );
}
