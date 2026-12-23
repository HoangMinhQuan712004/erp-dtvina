/**
 * "Đang giữ" of one person (mock `mo-ho-so`, `fullEntry` off): the work assigned to them now, each with the record it
 * came from and when it is due: what "Cho nghỉ" would ask somebody to take over.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { useWorkLinks } from '#components/assignment/use-work-links';
import type { WorkItem } from '#components/assignment/model';
import { EmptyLine, TabBody } from '#components/list-detail';

import { SettingsError, SettingsLoading } from '../shared.js';

export function HeldTab({
  items,
  loading,
  error,
  onRetry,
}: {
  readonly items: readonly WorkItem[] | undefined;
  readonly loading: boolean;
  readonly error: unknown;
  readonly onRetry: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const links = useWorkLinks();
  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.held.${key}`, values));
  const text = (key: string) => String(t(key, { defaultValue: key }));
  const day = new Intl.DateTimeFormat(i18n.language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return (
    <TabBody>
      {error ? (
        <SettingsError error={error} retry={onRetry} />
      ) : loading && !items ? (
        <SettingsLoading />
      ) : !items?.length ? (
        <EmptyLine>{word('none')}</EmptyLine>
      ) : (
        <ul className='divide-y'>
          {items.map((item) => (
            <li
              key={item.id}
              className='flex items-start justify-between gap-3 py-3 first:pt-0'
            >
              <div className='min-w-0'>
                <p className='text-14 font-semibold'>
                  {item.title ? text(item.title) : text(item.target.typeTitle)}
                </p>
                <p className='text-14'>
                  <Link
                    className='text-primary hover:underline'
                    to={links.record(
                      item.source.type,
                      item.source.id,
                      item.source.number,
                    )}
                  >
                    {item.source.number ?? text(item.source.typeTitle)}
                  </Link>
                  {item.summary?.party ? (
                    <span className='ml-2 text-muted-foreground'>
                      {item.summary.party}
                    </span>
                  ) : null}
                </p>
              </div>
              {item.dueAt ? (
                <span
                  className={cn(
                    'shrink-0 text-13 tabular-nums',
                    item.overdue
                      ? 'font-semibold text-destructive'
                      : 'text-muted-foreground',
                  )}
                >
                  {word(item.overdue ? 'late' : 'due', {
                    date: day.format(new Date(item.dueAt)),
                  })}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </TabBody>
  );
}
