import { useTranslation } from '@nocobase/i18n/client';
import { History, LayoutGrid, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { IconTile } from '#components/icon-tile';
import {
  ListNoMatch,
  ListPane,
  ListRow,
  ListSkeleton,
} from '#components/list-detail';
import { Button } from '#components/ui/button';
import { matchesSearch } from '#lib/search-text';
import { cn } from 'cn';

import { roleTone } from './data.js';
import type { RoleSummary } from './model.js';

/**
 * The tile of a role that skips every check (mục 5): a shield on the warning ground, named "Toàn quyền hệ thống" in
 * its tooltip, with no word beside it in the list.
 */
export function PrivilegedTile({
  size = 24,
}: {
  readonly size?: 24 | 32;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span
      role='img'
      aria-label={t('permissionAdmin.role.privileged')}
      title={t('permissionAdmin.role.privileged')}
      className={cn(
        'inline-flex shrink-0 items-center justify-center bg-(--status-warning-background) text-(--status-warning)',
        size === 24
          ? 'size-6 rounded-sm [&_svg]:size-3.5'
          : 'size-8 rounded-md [&_svg]:size-4',
      )}
    >
      <ShieldAlert aria-hidden='true' />
    </span>
  );
}

/** A role's identity tile, or the privileged one. */
export function RoleTile({
  role,
  size = 24,
}: {
  readonly role: Pick<RoleSummary, 'key' | 'tone' | 'unrestricted'>;
  readonly size?: 24 | 32;
}): ReactElement {
  return role.unrestricted ? (
    <PrivilegedTile size={size} />
  ) : (
    <IconTile icon={ShieldCheck} tone={roleTone(role)} size={size} />
  );
}

/** The state label beside a privileged role's name in its header (mục 5, "Vai trò toàn quyền"). */
export function PrivilegedLabel(): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='inline-flex h-5 shrink-0 items-center rounded-full bg-(--status-warning-background) px-2 text-xs font-medium text-(--status-warning)'>
      {t('permissionAdmin.role.privileged')}
    </span>
  );
}

/**
 * The role list (mục 5): one line per role with its tile, name and how many people receive it; the Filter button
 * (Số người nhận) and "+" (Vai trò mới) beside the search; then "Theo module" and "Lịch sử chung" after a rule. The
 * search ignores accents and matches the name, code and description.
 */
export function RoleListPane({
  roles,
  selected,
  view,
  title,
  filter,
  filtered,
  onClearFilter,
  onSelect,
  onCreate,
  onByModule,
  onLog,
}: {
  /** The roles the filter keeps; undefined while loading. */
  readonly roles: readonly RoleSummary[] | undefined;
  readonly selected: string | undefined;
  /** Which entry of the foot is open, if any. */
  readonly view: 'roles' | 'byModule' | 'log';
  readonly title: (role: RoleSummary) => string;
  readonly filter: ReactNode;
  readonly filtered: boolean;
  readonly onClearFilter: () => void;
  readonly onSelect: (key: string) => void;
  readonly onCreate?: () => void;
  readonly onByModule: () => void;
  /** Left out without "Lịch sử quyền: xem", so the entry does not show. */
  readonly onLog?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const shown = (roles ?? []).filter((role) =>
    matchesSearch(
      [title(role), role.key, role.description ?? ''].join(' '),
      query,
    ),
  );
  return (
    <ListPane
      label={t('permissionAdmin.role.listLabel')}
      search={{
        value: query,
        onSearch: setQuery,
        label: t('permissionAdmin.role.search'),
      }}
      filter={filter}
      create={
        onCreate
          ? { label: t('permissionAdmin.role.create'), onClick: onCreate }
          : undefined
      }
      footer={
        <>
          <ListRow
            asItem={false}
            tile={<IconTile icon={LayoutGrid} tone='slate' size={24} />}
            label={t('permissionAdmin.page.byModule')}
            active={view === 'byModule'}
            onSelect={onByModule}
          />
          {onLog ? (
            <ListRow
              asItem={false}
              tile={<IconTile icon={History} tone='slate' size={24} />}
              label={t('permissionAdmin.page.log')}
              active={view === 'log'}
              onSelect={onLog}
            />
          ) : null}
        </>
      }
    >
      {!roles ? (
        <li>
          <ListSkeleton />
        </li>
      ) : shown.length ? (
        shown.map((role) => (
          <ListRow
            key={role.key}
            tile={<RoleTile role={role} />}
            label={title(role)}
            count={role.recipientCount}
            countLabel={t('permissionAdmin.role.peopleCount', {
              count: role.recipientCount,
            })}
            active={view === 'roles' && role.key === selected}
            onSelect={() => onSelect(role.key)}
          />
        ))
      ) : (
        <ListNoMatch
          action={
            query || filtered ? (
              <Button
                variant='link'
                size='sm'
                className='h-auto px-0'
                onClick={() => {
                  setQuery('');
                  onClearFilter();
                }}
              >
                {t('permissionAdmin.trail.clear')}
              </Button>
            ) : undefined
          }
        >
          {t(
            roles.length || filtered
              ? 'permissionAdmin.role.noMatch'
              : 'permissionAdmin.role.emptyTitle',
          )}
        </ListNoMatch>
      )}
    </ListPane>
  );
}
