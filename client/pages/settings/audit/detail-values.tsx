import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useNamespace, useTranslation } from '@nocobase/i18n/client';
import { useCallback, type ReactElement, type ReactNode } from 'react';

import { useAdminItems, useAdminLabel } from '../permissions/data.js';
import { labelOf, prettyKey, TECHNICAL_DETAIL_KEYS } from './detail-keys.js';
import { hiddenGroup, type AuditEvent, type FieldChange } from './model.js';

/**
 * "Chi tiết thao tác" in words (components.md, "People do not read JSON"): every key a row's `changes` holds becomes a
 * labelled line like Thời gian and Thao tác above it, its value in names (a role's title, a person's name, a unit's
 * title, a reason as a sentence), a change as "trước → sau". A key without a label shows its own name made readable,
 * never hidden. Ids that only a person tracing a problem needs (an API route, a job id, the row an undo reverted) go
 * under "Thông tin kỹ thuật", beside the row's raw JSON.
 */

/** The names behind the ids and keys of one row (`meta.refs` of `GET /api/audit/events/:id`). */
export interface AuditRefs {
  readonly people?: Readonly<Record<string, string>>;
  readonly units?: Readonly<Record<string, string>>;
  readonly roles?: Readonly<
    Record<string, string | { key: string; ns?: string } | undefined>
  >;
  readonly types?: Readonly<Record<string, string>>;
}

/** A value in words: names for the ids and keys the row points to, Có/Không, lists joined. */
function useWords(refs: AuditRefs, event: AuditEvent) {
  const { t, i18n } = useTranslation();
  // A key the app has no words for reads as its fallback, as `useAuditLabels().known` does: rows hold any code.
  const namespace = useNamespace();
  const tr = useCallback(
    (key: string, fallback: string, options?: Record<string, unknown>) =>
      i18n.exists(key, namespace ? { ns: namespace } : undefined)
        ? t(key, options)
        : fallback,
    [i18n, namespace, t],
  );
  const label = useCallback((key: string) => labelOf(tr, key), [tr]);
  const roleTitle = useCallback(
    (key: string): string | undefined => {
      if (!refs.roles || !(key in refs.roles)) return undefined;
      const title = refs.roles[key];
      if (title === undefined) return key;
      return typeof title === 'string'
        ? title
        : i18n.exists(title.key, { ns: title.ns })
          ? t(title.key, { ns: title.ns })
          : key;
    },
    [i18n, refs.roles, t],
  );
  const name = useCallback(
    (value: string): string =>
      refs.people?.[value] ??
      (value === event.objectId && event.objectLabel
        ? event.objectLabel
        : undefined) ??
      refs.units?.[value] ??
      roleTitle(value) ??
      (refs.types?.[value] ? tr(refs.types[value], value) : undefined) ??
      value,
    [event.objectId, event.objectLabel, refs, roleTitle, tr],
  );
  return { t, tr, label, name, roleTitle, locale: i18n.language };
}

type Words = ReturnType<typeof useWords>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Who a role was given to: a person by name, a unit's members, every head or deputy. */
function subjectText(
  subject: Record<string, unknown>,
  details: Record<string, unknown>,
  words: Words,
): string {
  const { t, name } = words;
  const id = typeof subject.id === 'string' ? subject.id : '';
  switch (subject.type) {
    case 'user':
      return id && name(id) !== id ? name(id) : t('audit.detail.unknownPerson');
    case 'org.unit':
      return t('permissionAdmin.trail.subject.unit', {
        unit:
          typeof details.unitTitle === 'string' ? details.unitTitle : name(id),
      });
    case 'org.head':
      return t('permissionAdmin.trail.subject.head');
    case 'org.deputy':
      return t('permissionAdmin.trail.subject.deputy');
    default:
      return [
        prettyKey(typeof subject.type === 'string' ? subject.type : ''),
        id && name(id),
      ]
        .filter(Boolean)
        .join(' ');
  }
}

/** One value as words; an object or a list of objects as nested lines, never JSON. */
function ValueWords({
  value,
  words,
  field,
}: {
  readonly value: unknown;
  readonly words: Words;
  /** The key the value sits under, for values that are codes of that field (a unit's intake mode). */
  readonly field?: string;
}): ReactElement {
  const { t, name } = words;
  const group = hiddenGroup(value);
  if (group)
    return (
      <span className='text-muted-foreground italic'>
        {t('audit.detail.hidden', { group })}
      </span>
    );
  if (value === null || value === undefined || value === '')
    return (
      <span className='text-muted-foreground'>{t('audit.detail.empty')}</span>
    );
  if (typeof value === 'boolean')
    return <span>{t(value ? 'audit.detail.yes' : 'audit.detail.no')}</span>;
  if (typeof value === 'number')
    return <span>{value.toLocaleString(words.locale)}</span>;
  if (typeof value === 'string')
    return (
      <span className='break-words'>
        {field === 'mode'
          ? words.tr(`orgChart.intake.short.${value}`, name(value))
          : name(value)}
      </span>
    );
  if (Array.isArray(value)) {
    const list: readonly unknown[] = value;
    if (!list.length)
      return (
        <span className='text-muted-foreground'>{t('audit.detail.none')}</span>
      );
    if (list.every((item) => !isRecord(item) && !Array.isArray(item)))
      return (
        <span className='break-words'>
          {list
            .map((item) =>
              typeof item === 'string' ? name(item) : String(item),
            )
            .join(', ')}
        </span>
      );
    return (
      <span className='flex flex-col gap-1'>
        {list.map((item, index) => (
          // A stored list has no ids and is never reordered in place.
          // eslint-disable-next-line @eslint-react/no-array-index-key
          <ValueWords key={index} value={item} words={words} field={field} />
        ))}
      </span>
    );
  }
  if (isRecord(value)) {
    // A reference: its name or title says it.
    if (typeof value.title === 'string') return <span>{value.title}</span>;
    if (typeof value.name === 'string') return <span>{value.name}</span>;
    if (typeof value.type === 'string' && 'id' in value)
      return <span>{subjectText(value, {}, words)}</span>;
    return (
      <dl className='flex flex-col gap-0.5'>
        {Object.entries(value).map(([key, item]) => (
          <div key={key} className='flex flex-wrap gap-x-2'>
            <dt className='text-muted-foreground'>{words.label(key)}</dt>
            <dd className='min-w-0'>
              <ValueWords value={item} words={words} field={key} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return <span>{typeof value === 'bigint' ? value.toString() : ''}</span>;
}

/** "trước → sau", each side in words. */
function FromTo({
  from,
  to,
  words,
  field,
}: {
  readonly from: unknown;
  readonly to: unknown;
  readonly words: Words;
  readonly field?: string;
}): ReactElement {
  return (
    <span className='inline-flex flex-wrap items-baseline gap-x-1.5'>
      <ValueWords value={from} words={words} field={field} />
      <span aria-hidden className='text-muted-foreground'>
        →
      </span>
      <span className='sr-only'>{words.t('audit.detail.becomes')}</span>
      <ValueWords value={to} words={words} field={field} />
    </span>
  );
}

/** One labelled line, in the grid of the rows above. */
export function DetailLine({
  label,
  children,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='grid grid-cols-[9rem_1fr] gap-3 py-1.5 text-sm'>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 break-words'>{children}</dd>
    </div>
  );
}

/** Field changes as labelled "trước → sau" lines. */
export function ChangeLines({
  fields,
  event,
  refs,
}: {
  readonly fields: Readonly<Record<string, FieldChange>>;
  readonly event: AuditEvent;
  readonly refs: AuditRefs;
}): ReactElement {
  const words = useWords(refs, event);
  return (
    <dl className='divide-y divide-border'>
      {Object.entries(fields).map(([key, change]) => (
        <DetailLine key={key} label={words.label(key)}>
          <FromTo from={change.from} to={change.to} words={words} field={key} />
        </DetailLine>
      ))}
    </dl>
  );
}

/** Rows added to or taken from a relation (a unit's members): their names, then the changed ones' fields. */
export function RowLines({
  relation,
  change,
  event,
  refs,
}: {
  readonly relation: string;
  readonly change: {
    readonly added: readonly unknown[];
    readonly removed: readonly unknown[];
    readonly changed: readonly {
      readonly id: string;
      readonly fields?: Readonly<Record<string, FieldChange>>;
    }[];
  };
  readonly event: AuditEvent;
  readonly refs: AuditRefs;
}): ReactElement {
  const words = useWords(refs, event);
  const { t } = words;
  return (
    <dl className='divide-y divide-border'>
      {change.added.length ? (
        <DetailLine label={t('audit.detail.rowsAdded')}>
          <ValueWords value={change.added} words={words} field={relation} />
        </DetailLine>
      ) : null}
      {change.removed.length ? (
        <DetailLine label={t('audit.detail.rowsRemoved')}>
          <ValueWords value={change.removed} words={words} field={relation} />
        </DetailLine>
      ) : null}
      {change.changed.map((item) => (
        <DetailLine key={item.id} label={words.name(item.id)}>
          {item.fields ? (
            <span className='flex flex-col gap-1'>
              {Object.entries(item.fields).map(([key, field]) => (
                <span key={key} className='flex flex-wrap gap-x-2'>
                  <span className='text-muted-foreground'>
                    {words.label(key)}
                  </span>
                  <FromTo
                    from={field.from}
                    to={field.to}
                    words={words}
                    field={key}
                  />
                </span>
              ))}
            </span>
          ) : (
            t('audit.detail.rowChanged')
          )}
        </DetailLine>
      ))}
    </dl>
  );
}

/** A snapshot (what a deleted record held), labelled line by line. */
export function SnapshotLines({
  snapshot,
  event,
  refs,
}: {
  readonly snapshot: Readonly<Record<string, unknown>>;
  readonly event: AuditEvent;
  readonly refs: AuditRefs;
}): ReactElement {
  const words = useWords(refs, event);
  return (
    <dl className='divide-y divide-border'>
      {Object.entries(snapshot).map(([key, value]) => (
        <DetailLine key={key} label={words.label(key)}>
          <ValueWords value={value} words={words} field={key} />
        </DetailLine>
      ))}
    </dl>
  );
}

interface TypeChange {
  readonly type: string;
  readonly before?: { readonly actions?: readonly string[] };
  readonly after?: { readonly actions?: readonly string[] };
}

interface AdminChange {
  readonly resource: { readonly type: string; readonly id: string };
  readonly before?: readonly string[];
  readonly after?: readonly string[];
}

const isTypeChange = (value: unknown): value is TypeChange =>
  isRecord(value) && typeof value.type === 'string';
const isAdminChange = (value: unknown): value is AdminChange =>
  isRecord(value) &&
  isRecord(value.resource) &&
  typeof value.resource.id === 'string';

/** A document type's actions before and after, one line per type, the actions by their names. */
function DocumentLines({
  changes,
  words,
}: {
  readonly changes: readonly TypeChange[];
  readonly words: Words;
}): ReactElement {
  const { t, name } = words;
  const actions = (list: readonly string[] | undefined) =>
    list?.length
      ? list
          .map((action) =>
            words.tr(`docs.actions.${action}`, prettyKey(action)),
          )
          .join(', ')
      : null;
  if (!changes.length)
    return (
      <DetailLine label={words.label('documents')}>
        <span className='text-muted-foreground'>{t('audit.detail.none')}</span>
      </DetailLine>
    );
  return (
    <>
      {changes.map((change) => (
        <DetailLine key={change.type} label={name(change.type)}>
          <FromTo
            from={actions(change.before?.actions)}
            to={actions(change.after?.actions)}
            words={words}
          />
        </DetailLine>
      ))}
    </>
  );
}

/** An administration item's rights before and after; their titles come from the role editor when the reader has it. */
function AdminLines({
  changes,
  words,
  label,
}: {
  readonly changes: readonly AdminChange[];
  readonly words: Words;
  readonly label?: (
    resource: { type: string; id: string },
    action?: string,
  ) => string | undefined;
}): ReactElement {
  const actions = (
    resource: AdminChange['resource'],
    list: readonly string[] | undefined,
  ) =>
    list?.length
      ? list
          .map(
            (action) =>
              label?.(resource, action) ??
              words.tr(`docs.actions.${action}`, prettyKey(action)),
          )
          .join(', ')
      : null;
  return (
    <>
      {changes.map((change) => (
        <DetailLine
          key={`${change.resource.type}:${change.resource.id}`}
          label={
            label?.(change.resource) ??
            (change.resource.id === '*'
              ? prettyKey(change.resource.type)
              : prettyKey(change.resource.id))
          }
        >
          <FromTo
            from={actions(change.resource, change.before)}
            to={actions(change.resource, change.after)}
            words={words}
          />
        </DetailLine>
      ))}
    </>
  );
}

/** Administration titles, read only by a reader of the role editor (its catalog and options need that right). */
function TitledAdminLines(props: {
  readonly changes: readonly AdminChange[];
  readonly words: Words;
}): ReactElement {
  const label = useAdminLabel(useAdminItems().items);
  return <AdminLines {...props} label={label} />;
}

/**
 * The row's `details` as labelled lines: the role by its title, who it was given to by name, the unit, the reason as
 * a sentence, a move as "từ → đến", a role's rights per item. Keys in `TECHNICAL_DETAIL_KEYS` are left to the technical
 * part.
 */
export function DetailsLines({
  details,
  event,
  refs,
}: {
  readonly details: Readonly<Record<string, unknown>>;
  readonly event: AuditEvent;
  readonly refs: AuditRefs;
}): ReactElement | null {
  const words = useWords(refs, event);
  const { t, name, roleTitle } = words;
  const canReadRoles = useCan({
    resource: { type: 'settings', id: 'authorization.permission-sets' },
    action: 'read',
  }).can;
  const lines: ReactNode[] = [];
  for (const [key, value] of Object.entries(details)) {
    if (TECHNICAL_DETAIL_KEYS.has(key)) continue;
    if (key === 'unitId' && 'unitTitle' in details) continue;
    if (key === 'roleTitle' && 'role' in details) continue;
    if (key === 'toTitle' && 'fromTitle' in details) continue;
    // A move the field changes already show ("Đơn vị: Tổ bán lẻ → Tổ dự án") is not said twice.
    if (
      (key === 'fromTitle' || key === 'toTitle') &&
      event.changes?.fields?.unitId
    )
      continue;
    const line = (content: ReactNode, label = words.label(key)) =>
      lines.push(
        <DetailLine key={key} label={label}>
          {content}
        </DetailLine>,
      );
    if (key === 'role' && typeof value === 'string') {
      line(
        typeof details.roleTitle === 'string'
          ? details.roleTitle
          : (roleTitle(value) ?? name(value)),
      );
    } else if (key === 'subject' && isRecord(value)) {
      line(subjectText(value, details, words));
    } else if (key === 'reason' && typeof value === 'string') {
      line(
        words.tr(
          `audit.detail.reasonText.${value}`,
          words.tr(`audit.reasons.${value}`, prettyKey(value)),
        ),
      );
    } else if (key === 'change' && typeof value === 'string') {
      const unit =
        typeof details.unitTitle === 'string'
          ? details.unitTitle
          : typeof details.unitId === 'string'
            ? name(details.unitId)
            : '';
      line(
        words.tr(`permissionAdmin.trail.org.${value}`, prettyKey(value), {
          unit,
        }),
      );
    } else if (key === 'fromTitle') {
      line(
        <FromTo from={value} to={details.toTitle} words={words} />,
        t('audit.detail.keys.move'),
      );
    } else if (
      key === 'documents' &&
      Array.isArray(value) &&
      value.every(isTypeChange)
    ) {
      lines.push(<DocumentLines key={key} changes={value} words={words} />);
    } else if (
      key === 'admin' &&
      Array.isArray(value) &&
      value.every(isAdminChange)
    ) {
      lines.push(
        canReadRoles ? (
          <TitledAdminLines key={key} changes={value} words={words} />
        ) : (
          <AdminLines key={key} changes={value} words={words} />
        ),
      );
    } else if (
      isRecord(value) &&
      'from' in value &&
      'to' in value &&
      Object.keys(value).length === 2
    ) {
      line(
        <FromTo from={value.from} to={value.to} words={words} field={key} />,
      );
    } else {
      line(<ValueWords value={value} words={words} field={key} />);
    }
  }
  return lines.length ? (
    <dl className='divide-y divide-border'>{lines}</dl>
  ) : null;
}
