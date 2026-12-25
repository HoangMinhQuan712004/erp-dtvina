import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';

import { givenName, type Profile } from './model.js';

/** "Trong công ty": who the person reports to, the person, then who else is in the unit. */
export function CompanyCard({
  data,
  me,
}: {
  readonly data: Profile;
  readonly me: {
    readonly id: string;
    readonly name: string;
    readonly image: string | null;
  };
}): ReactElement | null {
  const { t } = useTranslation();
  const { company, unit } = data;
  if (!company || !unit) return null;
  const { boss } = company;
  /** A job title, then the unit it is in unless the title already names it. */
  const titled = (jobTitle: string, unitTitle: string) =>
    jobTitle.toLocaleLowerCase('vi').includes(unitTitle.toLocaleLowerCase('vi'))
      ? jobTitle
      : `${jobTitle}, ${unitTitle}`;
  const ownLine =
    data.jobTitle ??
    (data.position === 'head' || data.position === 'deputy'
      ? titled(t(`personal.me.profile.position.${data.position}`), unit.title)
      : unit.title);
  return (
    <div className='bg-card overflow-hidden rounded-[14px] border'>
      <div className='px-4 pt-3.5 pb-3'>
        {boss ? (
          <Node
            person={boss}
            title={boss.name}
            sub={[
              titled(
                boss.jobTitle ?? t('personal.me.profile.position.head'),
                boss.unit,
              ),
              ...(boss.approves ? [t('personal.me.profile.approves')] : []),
            ].join(', ')}
          />
        ) : null}
        <div className={cn(boss && 'relative mt-3.5 ml-[34px]')}>
          {boss ? (
            <span
              aria-hidden
              className='border-border absolute -top-[13px] -left-[17px] h-[31px] w-3 rounded-bl-lg border-b-[1.5px] border-l-[1.5px]'
            />
          ) : null}
          <Node person={me} title={t('personal.me.profile.you')} sub={ownLine} />
        </div>
      </div>
      {company.colleagues.length ? (
        <div className='text-muted-foreground text-14 flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t px-4 py-2.5'>
          <span className='mr-auto'>{t('personal.me.profile.sameUnit')}</span>
          {company.colleagues.map((person) => (
            <span
              key={person.id}
              title={person.name}
              className='text-foreground flex items-center gap-[7px] font-medium'
            >
              <PersonAvatar
                id={person.id}
                name={person.name}
                src={person.image}
                decorative
                className='size-7 [&_[data-slot=avatar-fallback]]:text-[10.5px]'
              />
              {givenName(person.name)}
            </span>
          ))}
          {company.more ? (
            <span>{t('personal.me.profile.more', { n: company.more })}</span>
          ) : null}
        </div>
      ) : null}
      {data.alsoIn.length ? (
        <p className='text-muted-foreground text-14 border-t px-4 py-2.5'>
          {t('personal.me.profile.alsoIn', {
            units: data.alsoIn
              .map((item) =>
                item.jobTitle
                  ? `${item.title}, ${item.jobTitle}`
                  : item.title,
              )
              .join('; '),
          })}
        </p>
      ) : null}
    </div>
  );
}

function Node({
  person,
  title,
  sub,
}: {
  readonly person: {
    readonly id: string;
    readonly name: string;
    readonly image: string | null;
  };
  readonly title: string;
  readonly sub: string;
}): ReactElement {
  return (
    <div className='flex items-center gap-3'>
      <PersonAvatar
        id={person.id}
        name={person.name}
        src={person.image}
        decorative
        className='size-9 [&_[data-slot=avatar-fallback]]:text-[12.5px]'
      />
      <span className='flex min-w-0 flex-col'>
        <b className='text-14 font-semibold break-words'>{title}</b>
        <small className='text-muted-foreground text-[12.5px] leading-[1.4]'>
          {sub}
        </small>
      </span>
    </div>
  );
}
