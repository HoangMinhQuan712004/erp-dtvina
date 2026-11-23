import { useCan } from '@nocobase/app-plugin-authorization/client';
import type { ReactElement, ReactNode } from 'react';

import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { RecordLink } from '#components/record-link';

import type { OrgPerson } from './model.js';

/** Parts of a unit's detail shared by its tabs. */

/** A block of the detail: framed on all four sides, its title with a 24px tile (visual-language.md, "Thẻ khối"). */
export function Block({
  icon,
  tone,
  title,
  count,
  action,
  children,
}: {
  readonly icon: Parameters<typeof IconTile>[0]['icon'];
  readonly tone: Parameters<typeof IconTile>[0]['tone'];
  readonly title: string;
  readonly count?: number;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-3 rounded-xl border p-3 sm:p-4'>
      <div className='flex items-center gap-2'>
        <IconTile icon={icon} tone={tone} size={24} />
        <h3 className='flex-1 text-sm font-semibold'>
          {title}
          {count !== undefined ? (
            <span className='ml-1.5 font-normal text-muted-foreground tabular-nums'>
              {count}
            </span>
          ) : null}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A head, a deputy or a dispatcher: avatar, name, what they are here. */
export function PersonCard({
  person,
  role,
}: {
  readonly person: OrgPerson;
  readonly role: string;
}): ReactElement {
  const canReadUsers = useCan({
    resource: { type: 'user', id: '*' },
    action: 'read',
  }).can;
  return (
    <div className='flex min-w-0 items-center gap-3 rounded-lg border p-3'>
      <PersonAvatar id={person.id} name={person.name} size={40} decorative />
      <span className='flex min-w-0 flex-col'>
        {canReadUsers ? (
          <RecordLink
            to={`/settings/users/${encodeURIComponent(person.id)}`}
            className='truncate'
          >
            {person.name}
          </RecordLink>
        ) : (
          <span className='truncate font-medium'>{person.name}</span>
        )}
        <span className='text-xs text-muted-foreground'>{role}</span>
      </span>
    </div>
  );
}
