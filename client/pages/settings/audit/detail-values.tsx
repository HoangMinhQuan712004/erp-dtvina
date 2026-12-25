import { useLinkTo } from '#components/record-page/use-link-to';
import { RecordRefLink } from '#components/record-ref-link';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useNamespace, useTranslation } from '@nocobase/i18n/client';
import { useCallback, type ReactElement, type ReactNode } from 'react';

import { useAdminItems, useAdminLabel } from '../permissions/data.js';
import {
  labelOf,
  momentWords,
  prettyKey,
  TECHNICAL_DETAIL_KEYS,
} from './detail-keys.js';
import { useAuditLabels } from './labels.js';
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
  readonly records?: Readonly<Record<string, string>>;
  /** Choice boxes a row speaks of: box name → value → translation key. */
  readonly options?: Readonly<
    Record<string, Readonly<Record<string, string>> | undefined>
  >;
}

/** A box of the record's type, as `GET /api/documents/:type` describes it: what a record's change names. */
export interface ShapeField {
  readonly name: string;
  readonly type: string;
  readonly title: string;
  readonly options?: readonly {
    readonly value: string;
    readonly title: string;
  }[];
}

export interface RecordShape {
  readonly fields: readonly ShapeField[];
  readonly lines: readonly {
    readonly key: string;
    readonly title: string;
    readonly fields: readonly ShapeField[];
  }[];
}

/** A value in words: names for the ids and keys the row points to, Có/Không, lists joined. */
function useWords(
  refs: AuditRefs,
  event: AuditEvent,
  shape?: RecordShape,
  relation?: string,
) {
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
  const fieldOf = useCallback(
    (key: string): ShapeField | undefined =>
      (relation
        ? shape?.lines.find((line) => line.key === relation)?.fields
        : shape?.fields
      )?.find((field) => field.name === key),
    [relation, shape],
  );
  const label = useCallback(
    (key: string) => {
      const title =
        fieldOf(key)?.title ??
        shape?.lines.find((line) => line.key === key)?.title ??
        // A box the page's shape leaves out (the short form) is still named by the server.
        event.fieldTitles?.[key];
      return title ? tr(title, labelOf(tr, key)) : labelOf(tr, key);
    },
    [event.fieldTitles, fieldOf, shape, tr],
  );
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
  const typeTitle = useCallback(
    (key: string | undefined): string | undefined =>
      key && refs.types?.[key] ? tr(refs.types[key], key) : undefined,
    [refs.types, tr],
  );
  const name = useCallback(
    (value: string): string =>
      refs.people?.[value] ??
      refs.records?.[value] ??
      (value === event.objectId && event.objectLabel
        ? event.objectLabel
        : undefined) ??
      refs.units?.[value] ??
      roleTitle(value) ??
      (refs.types?.[value] ? tr(refs.types[value], value) : undefined) ??
      // A document type's process ("doc.assetMovement.v1") reads as the type.
      typeTitle(/^doc\.([A-Za-z]+)(?:\.v\d+)?$/u.exec(value)?.[1]) ??
      // A unit's queue ("@<unit id>") reads as the unit.
      (value.startsWith('@')
        ? (refs.units?.[value.slice(1)] ?? roleTitle(value.slice(1)))
        : undefined) ??
      // A writer that kept a translation key (a task's title) reads as its words.
      (/^[a-z][A-Za-z]*(\.[A-Za-z0-9]+)+$/u.test(value)
        ? tr(value, value)
        : value),
    [event.objectId, event.objectLabel, refs, roleTitle, tr, typeTitle],
  );
  const linkTo = useLinkTo();
  const isDocument = useCallback(
    (type: string): boolean => Boolean(refs.types?.[type]),
    [refs.types],
  );
  return {
    t,
    tr,
    label,
    fieldOf,
    name,
    roleTitle,
    isDocument,
    linkTo,
    objectType: event.objectType,
    refs,
    locale: i18n.language,
  };
}

type Words = ReturnType<typeof useWords>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** A document the row points to: its number (never its id), leading to it when the viewer may open its page. */
function DocumentRef({
  type,
  id,
  words,
}: {
  readonly type: string;
  readonly id: string;
  readonly words: Words;
}): ReactElement {
  const number = words.refs.records?.[id] ?? '';
  const title = words.refs.types?.[type];
  const text = number || (title ? words.tr(title, type) : type);
  const to = number ? words.linkTo(type, id, number) : undefined;
  return to ? (
    <RecordRefLink to={to} number={text} fallback={text} />
  ) : (
    <span>{text}</span>
  );
}

/** Codes a detail holds, by the key they sit under. */
const CODE_WORDS: Readonly<Record<string, string>> = {
  transition: 'docs.actions',
  action: 'docs.actions',
  sourceStatus: 'docs.status',
  because: 'audit.detail.because',
  rule: 'audit.detail.rule',
  language: 'audit.detail.language',
};

/** A record id nothing gave a name to (a line's own id): it tells a reader nothing. */
function isOpaque(value: unknown, words: Words): boolean {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(value) &&
    words.name(value) === value
  );
}

/** A value that is still a code after its names were looked up (`roundRobin`, `manufacturing`) reads in words. */
function codeWords(words: Words, value: string): string {
  const named = words.name(value);
  return named === value && /^[a-z][A-Za-z0-9]*$/u.test(value)
    ? words.tr(`audit.codes.${value}`, value)
    : named;
}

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
  if (typeof value === 'string') {
    if (field === 'duplicateOf' && words.objectType)
      return <DocumentRef type={words.objectType} id={value} words={words} />;
    const coded = field ? CODE_WORDS[field] : undefined;
    if (coded)
      return (
        <span>{words.tr(`${coded}.${value}`, codeWords(words, value))}</span>
      );
    const described = field ? words.fieldOf(field) : undefined;
    const option = described?.options?.find((item) => item.value === value);
    // A figure the record keeps as text reads as the others do.
    const figure =
      (described?.type === 'decimal' || described?.type === 'integer') &&
      Number.isFinite(Number(value));
    const chosen =
      option?.title ??
      (field ? words.refs.options?.[field]?.[value] : undefined);
    return (
      <span className='break-words'>
        {chosen
          ? words.tr(chosen, value)
          : figure
            ? Number(value).toLocaleString(words.locale)
            : field === 'mode'
              ? words.tr(`orgChart.intake.short.${value}`, name(value))
              : field === 'how'
                ? words.tr(`audit.detail.how.${value}`, value)
                : momentWords(codeWords(words, value))}
      </span>
    );
  }
  if (Array.isArray(value)) {
    const list: readonly unknown[] = value;
    if (!list.length)
      return (
        <span className='text-muted-foreground'>{t('audit.detail.none')}</span>
      );
    // Which settings were filled, by the names of their boxes.
    if (field === 'accounts' || field === 'defaultsSet')
      return (
        <span className='break-words'>
          {list.map((item) => words.label(String(item))).join(', ')}
        </span>
      );
    if (list.every((item) => !isRecord(item) && !Array.isArray(item)))
      return (
        <span className='break-words'>
          {list
            .map((item) =>
              typeof item === 'string' ? codeWords(words, item) : String(item),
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
    // A document: the number it goes by, a link when the viewer may open it.
    if (typeof value.type === 'string' && typeof value.id === 'string') {
      if (words.isDocument(value.type))
        return <DocumentRef type={value.type} id={value.id} words={words} />;
    }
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
  shape,
}: {
  readonly fields: Readonly<Record<string, FieldChange>>;
  readonly event: AuditEvent;
  readonly refs: AuditRefs;
  readonly shape?: RecordShape;
}): ReactElement {
  const words = useWords(refs, event, shape);
  return (
    <dl className='divide-y divide-border'>
      {Object.entries(fields)
        .filter(
          ([, change]) =>
            !isOpaque(change.from, words) && !isOpaque(change.to, words),
        )
        .map(([key, change]) => (
          <DetailLine key={key} label={words.label(key)}>
            <FromTo
              from={change.from}
              to={change.to}
              words={words}
              field={key}
            />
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
  shape,
}: {
  readonly relation: string;
  readonly change: {
    readonly added: readonly unknown[];
    readonly removed: readonly unknown[];
    readonly changed: readonly {
      readonly id: string;
      readonly label?: string;
      readonly fields?: Readonly<Record<string, FieldChange>>;
    }[];
  };
  readonly event: AuditEvent;
  readonly refs: AuditRefs;
  readonly shape?: RecordShape;
}): ReactElement {
  const words = useWords(refs, event, shape, relation);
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
        <DetailLine key={item.id} label={item.label ?? words.name(item.id)}>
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

/**
 * What a deleted record held, box by box: its own id, the order of its lines and ids nothing names are left to the raw
 * data; the rows of each table stand under the table's name, with the boxes that held something.
 */
function snapshotEntries(
  snapshot: Readonly<Record<string, unknown>>,
  words: Words,
): readonly (readonly [string, unknown])[] {
  const kept = (row: Readonly<Record<string, unknown>>) =>
    Object.entries(row).filter(
      ([key, value]) =>
        key !== 'id' && key !== 'sort' && !isOpaque(value, words),
    );
  return kept(snapshot).flatMap(([key, value]) =>
    key === 'lines' && isRecord(value)
      ? Object.entries(value)
          .filter(([, rows]) => Array.isArray(rows) && rows.length > 0)
          .map(([relation, rows]): readonly [string, unknown] => [
            relation,
            (rows as readonly unknown[]).map((row) =>
              isRecord(row)
                ? Object.fromEntries(
                    kept(row).filter(
                      ([, item]) => item !== null && item !== '',
                    ),
                  )
                : row,
            ),
          ])
      : [[key, value] as const],
  );
}

/** A snapshot (what a deleted record held), labelled line by line. */
export function SnapshotLines({
  snapshot,
  event,
  refs,
  shape,
}: {
  readonly snapshot: Readonly<Record<string, unknown>>;
  readonly event: AuditEvent;
  readonly refs: AuditRefs;
  readonly shape?: RecordShape;
}): ReactElement {
  const words = useWords(refs, event, shape);
  return (
    <dl className='divide-y divide-border'>
      {snapshotEntries(snapshot, words).map(([key, value]) => (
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
  const actions = (type: string, list: readonly string[] | undefined) =>
    list?.length
      ? list
          .map((action) =>
            words.tr(
              `docs.actions.${action}`,
              // A type's own actions ("Thu tiền khách" of a payment) carry their words with the type.
              words.tr(`${type}.actions.${action}`, prettyKey(action)),
            ),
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
            from={actions(change.type, change.before?.actions)}
            to={actions(change.type, change.after?.actions)}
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
  const { subsystem: subsystemName } = useAuditLabels();
  const canReadRoles = useCan({
    resource: { type: 'settings', id: 'authorization.permission-sets' },
    action: 'read',
  }).can;
  const lines: ReactNode[] = [];
  for (const [key, value] of Object.entries(details)) {
    if (TECHNICAL_DETAIL_KEYS.has(key)) continue;
    // An export's `mode` is which rows it took; the words of that key are a unit's way of receiving work.
    if (key === 'mode' && event.action.startsWith('excel.')) continue;
    // The unit's title, or the name of who was given the work, already says it.
    if (key === 'unitId' && ('unitTitle' in details || 'receiver' in details))
      continue;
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
    if (
      (key === 'levels' || key === 'prices') &&
      Array.isArray(value) &&
      value.every(isRecord)
    ) {
      // The level screen's columns ("Bán hàng", "Thu tiền") and whose prices are shown, before and after.
      const side = (item: unknown) =>
        isRecord(item) && typeof item.level === 'string'
          ? words.tr(`permissionMatrix.levels.${item.level}`, item.level)
          : item;
      for (const change of value) {
        const column =
          typeof change.column === 'string' ? change.column : undefined;
        const which = column ?? String(change.side);
        lines.push(
          <DetailLine
            key={`${key}.${which}`}
            label={`${words.label(key)}: ${
              column
                ? words.tr(`shortForms.rolePage.column.${column}`, column)
                : words.tr(`audit.codes.${which}`, which)
            }`}
          >
            <FromTo
              from={side(change.from)}
              to={side(change.to)}
              words={words}
            />
          </DetailLine>,
        );
      }
    } else if (key === 'levels' && isRecord(value)) {
      // A role's level per subsystem, before and after, by the names the role's own page uses.
      const level = (side: unknown) =>
        isRecord(side) && typeof side.level === 'string'
          ? words.tr(`permissionMatrix.levels.${side.level}`, side.level)
          : null;
      for (const [subsystem, change] of Object.entries(value)) {
        if (!isRecord(change)) continue;
        lines.push(
          <DetailLine
            key={`${key}.${subsystem}`}
            label={`${words.label(key)}: ${subsystemName(subsystem)}`}
          >
            <FromTo
              from={level(change.from)}
              to={level(change.to)}
              words={words}
            />
          </DetailLine>,
        );
      }
    } else if (key === 'afterApproval' && Array.isArray(value)) {
      // The boxes an approved record was edited in, by the names on its page.
      line(
        value
          .map(String)
          .map((field) => {
            const title = event.fieldTitles?.[field];
            return title
              ? words.tr(title, words.label(field))
              : words.label(field);
          })
          .join(', '),
      );
    } else if (key === 'types' && value === null) {
      line(t('approval.delegation.allTypes'));
    } else if (key === 'role' && typeof value === 'string') {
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
