import { useTranslation } from '@nocobase/i18n/client';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { DataTableSearch } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { cn } from '#lib/utils';
import { matchesSearch } from '#lib/search-text';

import { roleTone } from './data.js';
import type { RoleSummary } from './model.js';

/** Who holds a role: a role every privileged administrator holds is flagged in the list and in the detail (F16). */
export function PrivilegedLabel(): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-(--status-warning)/20 bg-(--status-warning-background) px-2 text-xs font-medium text-(--status-warning)'>
      <ShieldAlert aria-hidden className='size-3' />
      {t('permissionAdmin.role.privileged')}
    </span>
  );
}

/**
 * The role list of the Vai trò tab on a wide screen (design.md §3.4): each role in its own tone with its description,
 * how many people hold it and whether it is privileged, searchable without accents. The selected role is in the URL
 * (`?role=`); a phone shows a role picker above the detail instead, so no back button of its own is needed.
 */
export function RoleNav({
  roles,
  selected,
  title,
  onSelect,
  filter,
}: {
  readonly roles: readonly RoleSummary[];
  readonly selected: string | undefined;
  readonly title: (role: RoleSummary) => string;
  readonly onSelect: (key: string) => void;
  /** The "Filter" button, beside the search (docs/design/table.md, "Lọc nâng cao"). */
  readonly filter?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const shown = roles.filter((role) =>
    matchesSearch(
      [title(role), role.key, role.description ?? ''].join(' '),
      query,
    ),
  );
  return (
    <nav
      aria-label={t('permissionAdmin.role.listLabel')}
      // 12px between the search row and the roles, as between every list's toolbar and its rows (table.md, 2026-11-22).
      className='flex flex-col gap-3'
    >
      {/* The filter's chips follow "Filter" on this row, 6px apart (table.md, light chips, 2026-11-22). */}
      <div className='flex flex-wrap items-center gap-1.5 pointer-coarse:gap-y-4'>
        <div className='min-w-0 flex-1 basis-40'>
          <DataTableSearch
            value={query}
            onSearch={setQuery}
            label={t('permissionAdmin.role.search')}
            placeholder={t('permissionAdmin.role.search')}
            debounceMs={0}
          />
        </div>
        {filter}
      </div>
      {shown.length ? (
        <ul className='flex flex-col gap-0.5'>
          {shown.map((role) => {
            const active = role.key === selected;
            return (
              <li key={role.key}>
                <button
                  type='button'
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelect(role.key)}
                  className={cn(
                    'flex w-full items-start gap-2.5 rounded-md px-2 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                    active && 'bg-muted',
                  )}
                >
                  <IconTile
                    icon={ShieldCheck}
                    tone={roleTone(role)}
                    size={32}
                  />
                  <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
                    <span className='flex flex-wrap items-center gap-1.5'>
                      <span
                        className={cn(
                          'min-w-0 text-sm break-words',
                          active ? 'font-semibold' : 'font-medium',
                        )}
                      >
                        {title(role)}
                      </span>
                      {role.unrestricted ? <PrivilegedLabel /> : null}
                    </span>
                    {role.description ? (
                      <span className='line-clamp-2 text-xs text-muted-foreground'>
                        {role.description}
                      </span>
                    ) : null}
                    <span className='text-xs text-muted-foreground tabular-nums'>
                      {role.recipientCount
                        ? t('permissionAdmin.role.peopleCount', {
                            count: role.recipientCount,
                          })
                        : t('permissionAdmin.role.noHolders')}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className='px-2 py-4 text-sm text-muted-foreground'>
          {t('permissionAdmin.role.noMatch')}
        </p>
      )}
    </nav>
  );
}
