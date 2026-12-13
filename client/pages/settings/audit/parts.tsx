import { useTranslation } from '@nocobase/i18n/client';
import {
  BotIcon,
  Building2Icon,
  DownloadIcon,
  EyeIcon,
  FilePenLineIcon,
  HashIcon,
  KeyRoundIcon,
  KeySquareIcon,
  ScrollTextIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UserRoundIcon,
} from 'lucide-react';
import { Fragment, type ComponentType, type ReactElement } from 'react';
import { cn } from 'cn';

import { CellStack } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { ToneChip } from '#components/tone-chip';
import type { Tone } from '#components/tone';

import {
  CATEGORY_TONE,
  RESULT_TONE,
  useAuditLabels,
  type AuditLabels,
} from './labels.js';
import {
  changedFields,
  describeEvent,
  type SentenceExtras,
} from './sentence.js';
import type { AuditEvent } from './model.js';

/** The two words of a cell on separate lines, never joined by a separator (owner rule 2026-11-20). */
export const Stacked = CellStack;

/**
 * A row's result: success, the usual case, is plain text; only a refusal or an error takes a coloured label, so the
 * eye stops where there is something to look at (audit.md, "Bảng").
 */
export function ResultLabel({
  result,
  size,
}: {
  readonly result: AuditEvent['result'];
  readonly size?: 'sm';
}): ReactElement {
  const { t } = useTranslation();
  const label = t(`audit.results.${result}`);
  if (result === 'success') return <span>{label}</span>;
  return (
    <StatusBadge tone={RESULT_TONE[result]} size={size}>
      {label}
    </StatusBadge>
  );
}

/**
 * An action by its name; a code without one shows as itself with a "no name yet" mark, so a missing translation is
 * seen rather than passed off as a name (audit.md, "Bảng").
 */
export function ActionName({ code }: { readonly code: string }): ReactElement {
  return <ActionNameWith labels={useAuditLabels()} code={code} />;
}

/**
 * `ActionName` with the labels already in hand: a table cell draws this with the page's own labels, so 100 rows do not
 * each run the hooks of `useAuditLabels` (perf-client5).
 */
export function ActionNameWith({
  labels,
  code,
}: {
  readonly labels: AuditLabels;
  readonly code: string;
}): ReactElement {
  const name = labels.action(code);
  if (name !== code) return <>{name}</>;
  return (
    <span className='inline-flex min-w-0 items-baseline gap-1.5'>
      <span className='truncate font-mono text-xs'>{code}</span>
      <span className='shrink-0 text-xs text-muted-foreground'>
        {labels.t('audit.untranslated')}
      </span>
    </span>
  );
}

/**
 * The object as it was named when the row was written, and its kind in words; never an internal id (audit.md,
 * "Bảng"). A refused API call names the route it called.
 */
export function ObjectName({
  event,
}: {
  readonly event: AuditEvent;
}): ReactElement | null {
  return <ObjectNameWith labels={useAuditLabels()} event={event} />;
}

/** `ObjectName` with the labels already in hand (see `ActionNameWith`). */
export function ObjectNameWith({
  labels,
  event,
}: {
  readonly labels: AuditLabels;
  readonly event: AuditEvent;
}): ReactElement | null {
  if (!event.objectType) return null;
  const kind = labels.objectType(event.objectType);
  if (event.objectType === 'route')
    return (
      <Stacked
        primary={
          <span className='font-mono text-xs'>{event.objectId ?? kind}</span>
        }
        secondary={kind}
      />
    );
  return (
    // The object's name (a file such as "customer-20261206-2038.xlsx") wraps and is never cut (rule 22).
    <Stacked
      wrap='full'
      primary={
        labels.objectLabel(event) ?? (
          // The Vietnamese words ("Không ghi tên lúc đó") are longer than the column: they may take a second line.
          <span className='whitespace-normal text-muted-foreground'>
            {labels.t('audit.objectUnnamed')}
          </span>
        )
      }
      secondary={kind}
    />
  );
}

const lowerFirst = (text: string): string =>
  /^\p{Lu}\p{Ll}/u.test(text) ? text[0].toLowerCase() + text.slice(1) : text;

/**
 * One row as a sentence (docs/design/soat-phien-truoc-lam.md, Nhật ký): "Super Admin xoá mẫu in Mẫu thử vòng 2". The person
 * and the object's name are heavier than the verb; under it, in small muted words, the kind of object and where it
 * happened, side by side with a gap (no separator glyph). A refusal or an error ends the line as a coloured label.
 */
export function SentenceWith({
  labels,
  event,
  place,
  extras,
  count,
  lean = false,
}: {
  readonly labels: AuditLabels;
  readonly event: AuditEvent;
  readonly place: string;
  /** A table row: the sentence alone on one line (density rule); the kind and place move to the row's tooltip and the hidden columns. */
  readonly lean?: boolean;
  readonly extras?: SentenceExtras;
  /** How many identical rows this one stands for (more than one: "(8 lần)" after the sentence). */
  readonly count?: number;
}): ReactElement {
  const pieces = describeEvent(labels, event, extras);
  const fieldsNote = pieces ? null : changedFields(labels, event);
  const object = labels.objectLabel(event);
  const kind =
    event.objectType && event.objectType !== 'route'
      ? labels.objectType(event.objectType)
      : '';
  const verb = lowerFirst(labels.action(event.action));
  const where = [object && kind ? kind : '', place].filter(Boolean).join(', ');
  return (
    <span
      className={cn(
        'flex min-w-0 flex-col gap-0.5 whitespace-normal',
        !lean && 'py-1',
      )}
      title={lean && where ? where : undefined}
    >
      <span className='break-words'>
        <span className='font-medium'>{labels.actor(event)}</span>{' '}
        {pieces ? (
          pieces.map((piece, index) =>
            typeof piece === 'string' ? (
              <Fragment key={index}>{piece}</Fragment>
            ) : (
              <span key={index} className='font-medium'>
                {piece.b}
              </span>
            ),
          )
        ) : (
          <>
            {verb === event.action ? (
              <ActionNameWith labels={labels} code={event.action} />
            ) : (
              <span>{verb}</span>
            )}
            {object ? (
              <>
                {' '}
                <span className='font-medium'>{object}</span>
              </>
            ) : null}
            {fieldsNote
              ? ` ${labels.t('soatLam.audit.s.changedFields', { fields: fieldsNote })}`
              : null}
          </>
        )}
        {count && count > 1 ? (
          <span className='text-muted-foreground'>
            {' '}
            {labels.t('soatLam.audit.s.times', { count })}
          </span>
        ) : null}
        {event.result !== 'success' ? (
          <>
            {' '}
            <ResultLabel result={event.result} size='sm' />
          </>
        ) : null}
      </span>
      {lean ? null : (
        <span className='flex flex-wrap gap-x-3 text-xs text-muted-foreground'>
          {object && kind ? <span>{kind}</span> : null}
          {place ? <span>{place}</span> : null}
        </span>
      )}
    </span>
  );
}

const categoryTone = (category: string): Tone =>
  CATEGORY_TONE[category as AuditEvent['category']] ?? 'slate';

type IconComponent = ComponentType<{ readonly className?: string }>;

/** The icon of an action, by what it touches; a code from a module added later takes the generic one. */
function actionIcon(code: string): IconComponent {
  if (code === 'access.denied') return ShieldAlertIcon;
  if (code === 'record.delete' || code.endsWith('Delete')) return Trash2Icon;
  if (code === 'record.export') return DownloadIcon;
  if (code === 'record.view') return EyeIcon;
  switch (code.split('.')[0]) {
    case 'auth':
      return KeyRoundIcon;
    case 'apiKey':
      return KeySquareIcon;
    case 'permission':
    case 'authorization':
      return ShieldCheckIcon;
    case 'user':
      return UserRoundIcon;
    case 'org':
      return Building2Icon;
    case 'audit':
      return ScrollTextIcon;
    case 'numbering':
      return HashIcon;
    default:
      return FilePenLineIcon;
  }
}

/**
 * An action's icon on the tile of its type, so the eye finds sign-ins, data changes and administration at a glance; the
 * type's name stays in words in the drawer and in the hidden "Action type" column (colour is never the only sign).
 */
export function ActionMark({
  event,
  size = 24,
}: {
  readonly event: Pick<AuditEvent, 'action' | 'category'>;
  readonly size?: 24 | 32 | 40;
}): ReactElement {
  return (
    <IconTile
      icon={actionIcon(event.action)}
      tone={categoryTone(event.category)}
      size={size}
    />
  );
}

/**
 * Who acted, before the name: a person is a round avatar in the tone hashed from their id; the system and an API key
 * are things, so they take a square tile on the neutral tone, and a person's own action stands apart from automated
 * ones by shape as well as colour.
 */
export function ActorMark({
  event,
  name,
  size = 32,
}: {
  readonly event: Pick<AuditEvent, 'actorType' | 'actorId' | 'apiKeyName'>;
  readonly name: string;
  readonly size?: 24 | 32;
}): ReactElement {
  if (event.actorType === 'system')
    return <IconTile icon={BotIcon} tone='slate' size={size} />;
  if (event.apiKeyName)
    return <IconTile icon={KeySquareIcon} tone='slate' size={size} />;
  return (
    <PersonAvatar
      id={event.actorId ?? name}
      name={name}
      size={size}
      decorative
    />
  );
}

/** An action type in words on a chip of its tone, beside the action in the drawer's heading. */
export function CategoryLabel({
  category,
}: {
  readonly category: AuditEvent['category'];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <ToneChip tone={categoryTone(category)}>
      {t(`audit.categories.${category}`)}
    </ToneChip>
  );
}
