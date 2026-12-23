import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { useFeatureOff } from '#lib/features';

import { useRecordPage } from './context.js';
import { AssignmentsBlock } from './record-assignments.js';
import { OwnerRow } from './record-side.js';
import { useOwnerState } from './use-owner-state.js';
import { PropertyList, PropertyRow } from './side-section.js';

function Person({
  id,
  name,
}: {
  readonly id: string;
  readonly name: string;
}): ReactElement {
  return (
    <span className='flex min-w-0 items-center justify-end gap-2'>
      <PersonAvatar id={id} name={name} size={24} decorative />
      <span className='min-w-0 break-words'>{name}</span>
    </span>
  );
}

/**
 * The "Người" group at the end of the property column of every record screen (record-layout.md rule 25): who created and
 * last edited the record, who is responsible, and "Được giao" as a row of the group. Files and comments are tabs, so this
 * is the only place the record's people are drawn. A group with nothing in it is not drawn (rule 18); "Được giao" is
 * always there, because assigning is the one action the group offers.
 */
export function RecordPeopleGroup({
  assignments = true,
  lead = null,
}: {
  /** `false` for a type whose `blocks` leave "Được giao" out. */
  readonly assignments?: boolean;
  /** Rows a type puts first in the group (a buying list's maker and signer): the screen has one "Người" group, not two. */
  readonly lead?: ReactNode;
} = {}): ReactElement | null {
  const { t } = useTranslation();
  const { bundle } = useRecordPage();
  const users = bundle.refs?.users;
  const by = (field: 'createdById' | 'updatedById'): ReactElement | null => {
    const id = bundle.record[field];
    const name = typeof id === 'string' ? users?.[id] : undefined;
    return typeof id === 'string' && name ? (
      <Person id={id} name={name} />
    ) : null;
  };
  const created = by('createdById');
  const updated = by('updatedById');
  const owner = useOwnerState();
  // A project of short forms draws no people block (owner, 2026-12-23): work is on "Công việc", who made and last edited the
  // record is in "Nhật ký", and "Đổi người phụ trách" is in "…". Only a type's own rows (`lead`) stay.
  const short = useFeatureOff('fullEntry');
  if (short)
    return lead ? (
      <section data-slot='record-people' className='grid gap-0.5 py-3'>
        <PropertyList>{lead}</PropertyList>
      </section>
    ) : null;
  // A record made by the system (no creator, no editor, no owner, nobody to assign) has nothing to put under the title:
  // the group is not drawn (rule 18) instead of a lone "Người" heading.
  if (!lead && !created && !updated && !owner.show && !assignments) return null;
  return (
    <section data-slot='record-people' className='grid gap-0.5 py-3'>
      <h2 className='mb-1 text-xs font-semibold text-muted-foreground'>
        {t('doc.frame.people')}
      </h2>
      <PropertyList>
        {lead}
        {created ? (
          <PropertyRow label={t('doc.frame.createdBy')}>{created}</PropertyRow>
        ) : null}
        {updated ? (
          <PropertyRow label={t('doc.frame.updatedBy')}>{updated}</PropertyRow>
        ) : null}
        <OwnerRow />
      </PropertyList>
      {assignments ? <AssignmentsBlock placement='row' /> : null}
    </section>
  );
}
