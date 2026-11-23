import { useTranslation } from '@nocobase/i18n/client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';

import { SettingsError, SettingsLoading } from '../shared.js';
import { rolePath, useViaLabel } from './data.js';
import type { RecipientPage } from './model.js';

const PAGE_SIZE = 50;

/**
 * Ai thực sự nhận (access-redesign.md, "Tab Người nhận"): one row per enabled person who receives the role, with every
 * way they receive it (Trực tiếp tại Phòng A, Qua đơn vị Phòng 1, Là trưởng Phòng 2…), searched and paged by
 * `GET /erp/permissions/roles/:key/recipients`, so a role every signed-in person holds still reads at once.
 */
export function RecipientsTable({
  roleKey,
  stamp,
}: {
  readonly roleKey: string;
  /** Changes after every assignment change, so the page is read again. */
  readonly stamp: number;
}): ReactElement {
  const { t } = useTranslation();
  const viaLabel = useViaLabel();
  const id = useId();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });
  if (query) params.set('search', query);
  const request = useListData<{ data: RecipientPage }>(
    `${rolePath(roleKey)}/recipients?${params}`,
    { keepPreviousData: true },
  );
  const { reload } = request;
  const seenRef = useRef(stamp);
  useEffect(() => {
    if (seenRef.current === stamp) return;
    seenRef.current = stamp;
    reload();
  }, [reload, stamp]);
  const data = request.data?.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className='flex flex-col gap-2'>
      <label htmlFor={`${id}-search`} className='sr-only'>
        {t('permissionAdmin.assignees.searchRecipients')}
      </label>
      <Input
        id={`${id}-search`}
        type='search'
        value={search}
        placeholder={t('permissionAdmin.assignees.searchRecipients')}
        className='w-full sm:w-72'
        onChange={(event) => setSearch(event.target.value)}
      />
      {request.error && !data ? (
        <SettingsError error={request.error} retry={request.reload} inline />
      ) : !data ? (
        <SettingsLoading />
      ) : data.items.length ? (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('permissionAdmin.assignees.person')}</TableHead>
                <TableHead>{t('permissionAdmin.assignees.source')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((person) => (
                <TableRow key={person.userId}>
                  <TableCell>
                    <span className='flex min-w-0 items-center gap-2'>
                      <PersonAvatar
                        id={person.userId}
                        name={person.name}
                        size={24}
                        decorative
                      />
                      <span className='flex min-w-0 flex-col'>
                        <span className='break-words'>{person.name}</span>
                        {person.email ? (
                          <span className='text-xs break-all text-muted-foreground'>
                            {person.email}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className='whitespace-normal'>
                    <ul className='flex flex-col gap-0.5'>
                      {person.via.map((via) => (
                        <li
                          key={
                            via.kind === 'unit'
                              ? `unit-${via.unitId}`
                              : via.kind
                          }
                          className='break-words'
                        >
                          {viaLabel(via)}
                        </li>
                      ))}
                    </ul>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {pages > 1 ? (
            <nav
              aria-label={t('permissionAdmin.assignees.pageOf', {
                page: data.page,
                pages,
              })}
              className='flex items-center justify-end gap-2 text-sm'
            >
              <span className='text-muted-foreground tabular-nums'>
                {t('permissionAdmin.assignees.pageOf', {
                  page: data.page,
                  pages,
                })}
              </span>
              <Button
                variant='outline'
                size='icon-sm'
                className='pointer-coarse:size-11'
                aria-label={t('permissionAdmin.assignees.previous')}
                disabled={page <= 1 || request.loading}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant='outline'
                size='icon-sm'
                className='pointer-coarse:size-11'
                aria-label={t('permissionAdmin.assignees.next')}
                disabled={page >= pages || request.loading}
                onClick={() => setPage((value) => Math.min(pages, value + 1))}
              >
                <ChevronRight />
              </Button>
            </nav>
          ) : null}
        </>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t(
            query
              ? 'permissionAdmin.assignees.noMatch'
              : 'permissionAdmin.assignees.noRecipients',
          )}
        </p>
      )}
    </div>
  );
}
