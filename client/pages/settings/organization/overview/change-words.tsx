import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { StatusBadge } from '#components/status-badge';

import { useAuditLabels } from '../../audit/labels.js';
import { LINE_FIELDS, LINE_PEOPLE, SLOT, fillSlots } from './change-slots.js';
import type { OverviewChange } from './model.js';

/**
 * The words of one organisation change, shared by Tổng quan's "Thay đổi gần đây" and the unit's Nhật ký tab
 * (components.md, owner's review rules 2 and 3): "Bùi Thanh Sơn: Tổ bán lẻ → Tổ dự án", "Thêm Bùi Thanh Sơn vào Tổ dự
 * án", "Sửa tên và trưởng đơn vị: Tổ dự án".
 */

/** The fields of a unit a change line can name; other keys are left out of "Sửa …". */
const NAMED_FIELDS = new Set([
  'title',
  'parentId',
  'headId',
  'deputies',
  'sortOrder',
  'tone',
  'memberTitle',
  'mode',
  'autoMode',
  'autoAssignees',
]);

/**
 * The main line of a change. A change the line cannot say better falls back to "action: object". `withUnit` false
 * leaves the unit's name out where a column beside it already says it (the branch's Nhật ký).
 */
export function ChangeWords({
  change,
  onSelect,
  withUnit = true,
}: {
  readonly change: OverviewChange;
  readonly onSelect: (unitId: string) => void;
  readonly withUnit?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const labels = useAuditLabels();
  const unit = change.objectLabel ?? '';
  if (change.move)
    return (
      <>
        {change.action === 'org.memberTransferUndo' ? (
          <StatusBadge tone='neutral' size='sm' className='mr-1.5 align-middle'>
            {t('orgChart.overview.undone')}
          </StatusBadge>
        ) : null}
        {unit ? `${unit}: ` : ''}
        <MoveWords move={change.move} onSelect={onSelect} />
      </>
    );
  const names = (change.people ?? [])
    .slice(0, LINE_PEOPLE)
    .map((person) => person.name);
  const more = (change.peopleCount ?? names.length) - names.length;
  const people = names.length
    ? more > 0
      ? t('orgChart.overview.change.peopleMore', {
          names: new Intl.ListFormat(i18n.language, {
            style: 'short',
            type: 'unit',
          }).format(names),
          count: more,
        })
      : new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(
          names,
        )
    : null;
  const fields = (change.fields ?? []).filter((field) =>
    NAMED_FIELDS.has(field),
  );
  // "tên", "tên và trưởng đơn vị", "tên, trực thuộc và 2 trường khác": at most LINE_FIELDS names, the rest counted.
  const fieldNames = fields.map((field) =>
    t(`orgChart.overview.field.${field}`),
  );
  const what =
    fieldNames.length > LINE_FIELDS
      ? t('orgChart.overview.change.fieldsMore', {
          names: new Intl.ListFormat(i18n.language, {
            style: 'short',
            type: 'unit',
          }).format(fieldNames.slice(0, LINE_FIELDS)),
          count: fieldNames.length - LINE_FIELDS,
        })
      : new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(
          fieldNames,
        );
  let words: string | null = null;
  if (withUnit) {
    if (people && change.action === 'org.memberAdd')
      words = t('orgChart.overview.change.memberAdd', { people, unit });
    else if (people && change.action === 'org.memberRemove')
      words = t('orgChart.overview.change.memberRemove', { people, unit });
    else if (change.action === 'org.unitUpdate') {
      if (people && fields.length === 1 && fields[0] === 'memberTitle')
        words = t('orgChart.overview.change.memberTitle', { people, unit });
      else if (fields.length)
        words = t('orgChart.overview.change.unitUpdate', { what, unit });
    } else if (change.action === 'org.intake')
      words = t('orgChart.overview.change.intake', { unit });
    return (
      <>
        {words ?? `${labels.action(change.action)}${unit ? `: ${unit}` : ''}`}
      </>
    );
  }
  if (people && change.action === 'org.memberAdd')
    words = t('orgChart.log.words.memberAdd', { people });
  else if (people && change.action === 'org.memberRemove')
    words = t('orgChart.log.words.memberRemove', { people });
  else if (change.action === 'org.unitUpdate') {
    if (people && fields.length === 1 && fields[0] === 'memberTitle')
      words = t('orgChart.log.words.memberTitle', { people });
    else if (fields.length)
      words = t('orgChart.log.words.unitUpdate', { what });
  } else if (change.action === 'org.intake')
    words = t('orgChart.log.words.intake');
  return <>{words ?? labels.action(change.action)}</>;
}

/**
 * "A → B" for a move of members or its Hoàn tác, each unit a button that selects it. The words are one translated
 * key (a language may write them otherwise) and the two names are put back in as buttons. A click on a unit does not
 * reach the line around it, which may open the change's detail.
 */
export function MoveWords({
  move,
  onSelect,
}: {
  readonly move: NonNullable<OverviewChange['move']>;
  readonly onSelect: (unitId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const unit = (ref: { readonly id: string; readonly title: string }) => (
    <button
      type='button'
      data-slot='record-link'
      className='font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      onClick={(event) => {
        event.stopPropagation();
        onSelect(ref.id);
      }}
    >
      {ref.title}
    </button>
  );
  return (
    <>
      {fillSlots(
        t('orgChart.overview.moveShort', {
          from: SLOT('from'),
          to: SLOT('to'),
        }),
        { from: unit(move.from), to: unit(move.to) },
      )}
    </>
  );
}
