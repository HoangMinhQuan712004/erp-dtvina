import { ChevronRightIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';

import { Loading } from '#components/loading';
import { RecordLink } from '#components/record-link';
import { RouteDrawer } from '#components/route-drawer';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import { useListData } from '#hooks/use-list-data';

import { useSettingsData, useUserPermission } from '../hooks.js';
import { SettingsError } from '../shared.js';
import {
  ActionMark,
  ActionName,
  ActorMark,
  CategoryLabel,
  ObjectName,
  ResultLabel,
} from './parts.js';
import { labelOf, TECHNICAL_DETAIL_KEYS } from './detail-keys.js';
import {
  ChangeLines,
  DetailsLines,
  RowLines,
  type RecordShape,
  SnapshotLines,
  type AuditRefs,
} from './detail-values.js';
import { useActorHref, useAuditLabels, useUnitTone } from './labels.js';
import { type AuditEvent, type AuditModule } from './model.js';

function Row({
  label,
  children,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
}): ReactElement | null {
  if (children === null || children === undefined || children === '')
    return null;
  return (
    <div className='grid grid-cols-[9rem_1fr] gap-3 py-1.5 text-sm'>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 break-words'>{children}</dd>
    </div>
  );
}

/** A link to the object, only where the viewer may open it; other object types gain theirs with their pages. */
function ObjectLink({
  event,
}: {
  readonly event: AuditEvent;
}): ReactElement | null {
  const { t } = useAuditLabels();
  const canOpenUser = useUserPermission('update', event.objectId ?? '*');
  if (event.objectType === 'user' && event.objectId && canOpenUser)
    return (
      <RecordLink
        to={`/settings/users/${encodeURIComponent(event.objectId)}/edit`}
      >
        {t('audit.detail.openRecord')}
      </RecordLink>
    );
  return null;
}

/** One part of the detail, with its heading. */
function Section({
  title,
  children,
}: {
  readonly title: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='text-sm font-medium'>{title}</h3>
      {children}
    </section>
  );
}

/**
 * The actor at that moment: the name (a link to the person when the viewer may open it), the account, and every unit
 * they held then, the primary one first; a row written before units were recorded says so (audit.md, "Dữ liệu").
 */
function ActorDetail({ event }: { readonly event: AuditEvent }): ReactElement {
  const labels = useAuditLabels();
  const { t } = labels;
  const href = useActorHref()(event);
  const name = labels.actor(event);
  const unitTone = useUnitTone();
  if (event.actorType === 'system')
    return (
      <span className='flex items-center gap-2'>
        <ActorMark event={event} name={name} size={24} />
        {name}
      </span>
    );
  const units = event.actorUnits ?? [];
  return (
    <span className='flex flex-col gap-1'>
      <span className='flex min-w-0 items-center gap-2'>
        <ActorMark event={event} name={name} size={24} />
        {href ? <RecordLink to={href}>{name}</RecordLink> : <span>{name}</span>}
      </span>
      {event.apiKeyName ? (
        <span className='text-muted-foreground'>
          {t('audit.detail.keyOwner', {
            name: event.actorName ?? event.actorAccount ?? '',
          })}
        </span>
      ) : null}
      {event.actorAccount ? (
        <span className='text-muted-foreground'>{event.actorAccount}</span>
      ) : null}
      {units.length ? (
        // Every unit as its chip, the primary one named as such in words (colour is never the only sign).
        <span className='flex flex-wrap items-center gap-1.5'>
          {units.map((unit) => (
            <span key={unit.id} className='inline-flex items-center gap-1'>
              <ToneChip tone={unitTone(unit.id)}>{unit.name}</ToneChip>
              {unit.primary && units.length > 1 ? (
                <span className='text-xs text-muted-foreground'>
                  {t('audit.detail.primaryUnit')}
                </span>
              ) : null}
            </span>
          ))}
        </span>
      ) : event.actorUnits == null && event.actorId ? (
        <span className='text-muted-foreground'>
          {t('audit.detail.unitsNotRecorded')}
        </span>
      ) : null}
    </span>
  );
}

function EventBody({
  event,
  refs,
  details,
}: {
  readonly event: AuditEvent;
  readonly refs: AuditRefs;
  /** What the server reads now for a row that stored no details (a delegation's cancellation). */
  readonly details?: Readonly<Record<string, unknown>>;
}): ReactElement {
  const labels = useAuditLabels();
  const { t } = labels;
  const location = useLocation();
  const modules = useSettingsData<{ data: AuditModule[] }>('audit/modules');
  const changes = event.changes;
  // A record's change names its boxes as the record's own page does; a reader who may not open the type reads the keys.
  const described = useListData<{ data: RecordShape }>(
    `documents/${event.objectType ?? ''}`,
    {
      active: event.action.startsWith('record.') && Boolean(event.objectType),
    },
  );
  const shape = described.data?.data;
  const place = labels.place(event, modules.data?.data ?? []);
  // Beside the trail the list is the page under the drawer; over another page (a unit's Nhật ký, `log/:eventId`)
  // "Cùng phiên" and "Cùng đối tượng" lead to the trail itself.
  const listPath = /\/audit\/events\/[^/]+\/?$/u.test(location.pathname)
    ? location.pathname.replace(/\/[^/]+\/?$/u, '')
    : '/settings/audit/events';
  // People do not read JSON (components.md): `details` as labelled lines, what only tracing needs under the fold.
  const detailEntries = Object.entries(changes?.details ?? details ?? {});
  const readableDetails = detailEntries.filter(
    ([key]) => !TECHNICAL_DETAIL_KEYS.has(key),
  );
  const technicalDetails = detailEntries.filter(([key]) =>
    TECHNICAL_DETAIL_KEYS.has(key),
  );
  const session = new URLSearchParams({ sessionId: event.sessionId ?? '' });
  const object = new URLSearchParams({
    objectType: event.objectType ?? '',
    objectId: event.objectId ?? '',
  });
  return (
    <div className='flex flex-col gap-6'>
      {/* The heading answers "what happened" before the rows: the action on its type's tile, its type and result. */}
      <div className='flex items-start gap-3'>
        <ActionMark event={event} size={40} />
        <div className='flex min-w-0 flex-col gap-1.5'>
          <p className='text-16 leading-tight font-semibold'>
            <ActionName code={event.action} />
          </p>
          <div className='flex flex-wrap items-center gap-2'>
            <CategoryLabel category={event.category} />
            {event.result === 'success' ? null : (
              <ResultLabel result={event.result} size='sm' />
            )}
          </div>
        </div>
      </div>
      <dl className='divide-y divide-border'>
        <Row label={t('audit.columns.time')}>
          {labels.time(event.occurredAt)}
        </Row>
        <Row label={t('audit.columns.actor')}>
          <ActorDetail event={event} />
        </Row>
        <Row label={t('audit.detail.onBehalfOf')}>{event.onBehalfOfName}</Row>
        <Row label={t('audit.columns.module')}>
          {[place.subsystem, place.module].filter(Boolean).join(' › ')}
        </Row>
        <Row label={t('audit.columns.action')}>
          <ActionName code={event.action} />
        </Row>
        <Row label={t('audit.columns.object')}>
          {event.objectType ? (
            <span className='flex flex-col items-start gap-0.5'>
              <ObjectName event={event} />
              <ObjectLink event={event} />
            </span>
          ) : null}
        </Row>
        <Row label={t('audit.columns.result')}>
          <ResultLabel result={event.result} />
        </Row>
        <Row label={t('audit.detail.reason')}>
          {event.reason
            ? labels.known(`audit.reasons.${event.reason}`, event.reason)
            : null}
        </Row>
      </dl>

      {changes?.secrets?.length ? (
        <Section title={t('audit.detail.changes')}>
          <p className='text-sm'>
            {t('audit.detail.secretsChanged', {
              names: changes.secrets
                .map((secret) => labelOf(labels.known, secret))
                .join(', '),
            })}
          </p>
        </Section>
      ) : null}
      {changes?.fields && Object.keys(changes.fields).length ? (
        <Section title={t('audit.detail.changes')}>
          <ChangeLines
            fields={changes.fields}
            event={event}
            refs={refs}
            shape={shape}
          />
        </Section>
      ) : null}
      {Object.entries(changes?.rows ?? {}).map(([relation, change]) => (
        <Section
          key={relation}
          title={labels.known(
            shape?.lines.find((line) => line.key === relation)?.title ?? '',
            labelOf(labels.known, relation),
          )}
        >
          <RowLines
            shape={shape}
            relation={relation}
            change={change}
            event={event}
            refs={refs}
          />
        </Section>
      ))}
      {changes?.snapshot ? (
        <Section title={t('audit.detail.snapshot')}>
          <SnapshotLines
            shape={shape}
            snapshot={changes.snapshot}
            event={event}
            refs={refs}
          />
        </Section>
      ) : null}
      {readableDetails.length ? (
        <Section title={t('audit.detail.details')}>
          <DetailsLines
            details={Object.fromEntries(readableDetails)}
            event={event}
            refs={refs}
          />
        </Section>
      ) : null}

      {/* Folded: what a person tracing a problem reads, beside the caveat that belongs to it (audit.md, "Ngăn chi
          tiết"). */}
      <Collapsible className='flex flex-col gap-2'>
        {/* Plain element, outside the shared `@media (pointer: coarse)` slots in styles.css: it keeps its own 44px touch size. */}
        <CollapsibleTrigger className='flex items-center gap-1 self-start rounded-md text-sm font-medium outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 [&[data-panel-open]>svg]:rotate-90'>
          <ChevronRightIcon className='size-4 text-muted-foreground transition-transform' />
          {t('audit.detail.technical')}
        </CollapsibleTrigger>
        <CollapsibleContent>
          <dl className='divide-y divide-border'>
            <Row label={t('audit.columns.source')}>
              {t(`audit.sources.${event.source}`)}
            </Row>
            <Row label={t('audit.detail.apiKey')}>{event.apiKeyName}</Row>
            <Row label={t('audit.columns.ip')}>
              {event.ip ? <span className='font-mono'>{event.ip}</span> : null}
            </Row>
            <Row label={t('audit.columns.device')}>
              {labels.device(event).length ? (
                <span className='flex flex-col'>
                  {labels.device(event).map((part) => (
                    <span key={part}>{part}</span>
                  ))}
                </span>
              ) : null}
            </Row>
            <Row label={t('audit.detail.userAgent')}>
              {event.userAgent ? (
                <span className='font-mono text-xs'>{event.userAgent}</span>
              ) : null}
            </Row>
            {/* The session is stored on every row and drives "Other actions in this session"; it is shown too, so
                two rows can be told to come from the same sign-in (owner's remark, 2026-11-21). */}
            <Row label={t('audit.detail.sessionId')}>
              {event.sessionId ? (
                <span className='font-mono text-xs'>{event.sessionId}</span>
              ) : null}
            </Row>
            <Row label={t('audit.detail.requestId')}>
              {event.requestId ? (
                <span className='font-mono text-xs'>{event.requestId}</span>
              ) : null}
            </Row>
            <Row label={t('audit.detail.importId')}>{event.importId}</Row>
            {technicalDetails.map(([key, value]) => (
              <Row key={key} label={labelOf(labels.known, key)}>
                <span className='font-mono text-xs break-all'>
                  {typeof value === 'string' ? value : JSON.stringify(value)}
                </span>
              </Row>
            ))}
          </dl>
          {changes ? (
            <div className='flex flex-col gap-1 pt-3'>
              <span className='text-sm text-muted-foreground'>
                {t('audit.detail.raw')}
              </span>
              <pre className='max-h-80 overflow-auto rounded-md bg-muted p-3 font-mono text-xs'>
                {JSON.stringify(changes, null, 2).normalize('NFC')}
              </pre>
            </div>
          ) : null}
          <p className='pt-2 text-xs text-muted-foreground'>
            {t('audit.traceNote')}
          </p>
        </CollapsibleContent>
      </Collapsible>

      <div className='flex flex-wrap gap-2'>
        {event.sessionId ? (
          <Button
            variant='outline'
            nativeButton={false}
            render={<Link to={{ pathname: listPath, search: `?${session}` }} />}
          >
            {t('audit.detail.sameSession')}
          </Button>
        ) : null}
        {event.objectType && event.objectId ? (
          <Button
            variant='outline'
            nativeButton={false}
            render={<Link to={{ pathname: listPath, search: `?${object}` }} />}
          >
            {t('audit.detail.sameObject')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The body of "Chi tiết thao tác" for one audit row, loaded by id (`GET /api/audit/events/:id`, which needs
 * `settings:audit.events` read). The drawer below shows it; a place that is already a drawer (the profile's Nhật ký)
 * shows it inside itself, since a drawer never stacks on a drawer (components.md, "A record's change log is its own
 * Nhật ký tab").
 */
export function AuditEventView({
  eventId,
}: {
  readonly eventId: string;
}): ReactElement {
  const request = useSettingsData<{
    data: AuditEvent;
    meta?: { refs?: AuditRefs; details?: Record<string, unknown> };
  }>(`audit/events/${encodeURIComponent(eventId)}`);
  return request.error ? (
    <SettingsError error={request.error} retry={request.reload} />
  ) : request.data ? (
    <EventBody
      event={request.data.data}
      refs={request.data.meta?.refs ?? {}}
      details={request.data.meta?.details}
    />
  ) : (
    <Loading />
  );
}

/**
 * One audit row in the drawer beside the list: "Chi tiết thao tác" (docs/design/audit.md, "Ngăn chi tiết"). Every Nhật
 * ký tab that lists audit rows declares this module under its own page (`auditEvent` here, `settingsPermissionAuditEvent`
 * under Vai trò, `log/:eventId` under a unit), so the drawer opens over the page the reader is on.
 */
export default function AuditEventDetail(): ReactElement {
  const { t } = useAuditLabels();
  const { eventId = '' } = useParams();
  return (
    <RouteDrawer title={t('audit.detail.title')} className='sm:max-w-xl'>
      <AuditEventView eventId={eventId} />
    </RouteDrawer>
  );
}
