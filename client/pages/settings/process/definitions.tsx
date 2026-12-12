import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, Search, Workflow } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router';

import { EmptyState } from '#components/empty-state';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { SegmentedButtons } from '#components/segmented-buttons';
import { StatusBadge } from '#components/status-badge';
import { Skeleton } from '#components/ui/skeleton';
import { cn } from '#lib/utils';
import { foldSearchText } from '#lib/search-text';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import {
  PROCESS_TONE,
  useProcessTypes,
  type ProcessTypeSummary,
} from './data.js';

/** What a type's page reads from the list around it: how to refresh the "n bước" labels after a change. */
export interface TypesOutlet {
  readonly reloadTypes: () => void;
}

/** The type the address names: `/process/definitions/:type[/…]`. */
function selectedType(pathname: string): string | undefined {
  const match = /\/process\/definitions\/([^/]+)/u.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
}

/**
 * Tab "Theo loại chứng từ" (docs/design/lam-lai-chung-tu.md, mục 2.1; lam-lai-5-module.md): the document types in a
 * searchable list grouped by subsystem on the left, "n bước" on the right of a type that has approval steps and nothing
 * on the others, and the chosen type on the right. Under 768 px the list and the type are two screens, the type's page
 * with a way back.
 */
export default function ProcessDefinitionsPage(): ReactElement {
  const { t } = useTranslation();
  const types = useProcessTypes();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState<'all' | 'active'>('all');
  const [wide, setWide] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 768px)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const update = () => setWide(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const items = types.data?.data;
  const current = selectedType(location.pathname);
  const folded = foldSearchText(query.trim());
  const groups = useMemo(() => {
    const shown = (items ?? []).filter(
      (item) =>
        (only === 'all' || Boolean(item.stepCount)) &&
        (!folded ||
        foldSearchText(
          `${t(item.title, { defaultValue: item.type })} ${item.type}`,
        ).includes(folded)),
    );
    const bySubsystem = new Map<string, ProcessTypeSummary[]>();
    for (const item of shown) {
      const key = item.subsystem || '-';
      bySubsystem.set(key, [...(bySubsystem.get(key) ?? []), item]);
    }
    return [...bySubsystem.entries()];
  }, [items, folded, only, t]);
  const activeCount = (items ?? []).filter((item) => item.stepCount).length;

  // On a wide screen the right column is never empty: the first type opens when none is named.
  if (wide && !current && items?.length)
    return <Navigate replace to={encodeURIComponent(items[0].type)} />;

  return (
    <SettingsModulePage>
      {types.error && !items ? (
        <SettingsError error={types.error} retry={types.reload} />
      ) : !items ? (
        <div
          className='grid gap-3 md:grid-cols-[17.5rem_minmax(0,1fr)]'
          aria-busy='true'
        >
          <Skeleton className='h-96 w-full' />
          <Skeleton className='h-96 w-full max-md:hidden' />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Workflow}
          tone={PROCESS_TONE}
          title={t('process.admin.definitions.emptyTitle')}
          description={t('process.admin.definitions.emptyDescription')}
        />
      ) : (
        <div className='grid items-start gap-4 md:grid-cols-[17.5rem_minmax(0,1fr)]'>
          <nav
            aria-label={t('process.admin.tabs.definitions')}
            className={cn(
              'grid min-w-0 gap-3 md:sticky md:top-2',
              current && 'max-md:hidden',
            )}
          >
            <InputGroup>
              <InputGroupAddon>
                <Search aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('chungTu.process.search')}
                aria-label={t('chungTu.process.search')}
              />
            </InputGroup>
            <SegmentedButtons
              value={only}
              ariaLabel={t('quyTrinh6.filter.label')}
              options={[
                { value: 'all', label: t('quyTrinh6.filter.all') },
                {
                  value: 'active',
                  label: (
                    <span className='inline-flex items-baseline gap-1.5'>
                      {t('quyTrinh6.filter.active')}
                      <span className='tabular-nums opacity-70'>
                        {activeCount}
                      </span>
                    </span>
                  ),
                },
              ]}
              onChange={setOnly}
            />
            {groups.length === 0 ? (
              <p className='text-sm text-muted-foreground'>
                {t('process.admin.definitions.noMatch', { query })}
              </p>
            ) : (
              <div className='grid gap-3 md:max-h-[calc(100dvh-14rem)] md:overflow-y-auto'>
                {groups.map(([subsystem, list]) => (
                  <section key={subsystem} className='grid gap-1'>
                    <h2 className='px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase'>
                      {t(`docs.subsystems.${subsystem}`, {
                        defaultValue: subsystem === '-' ? '' : subsystem,
                      })}
                    </h2>
                    <ul className='grid gap-0.5'>
                      {list.map((item) => (
                        <li key={item.type}>
                          <Link
                            to={{
                              pathname: encodeURIComponent(item.type),
                              search: location.search,
                            }}
                            aria-current={
                              item.type === current ? 'page' : undefined
                            }
                            className={cn(
                              'flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring',
                              item.type === current &&
                                'bg-accent font-semibold text-accent-foreground',
                            )}
                          >
                            <span className='grid min-w-0 flex-1'>
                              <span className='break-words'>
                                {t(item.title, { defaultValue: item.type })}
                              </span>
                              {item.approvers?.length ? (
                                <span
                                  className='truncate text-xs font-normal text-muted-foreground'
                                  title={item.approvers.join(' > ')}
                                >
                                  {item.approvers.join(' > ')}
                                </span>
                              ) : null}
                            </span>
                            {item.stepCount ? (
                              <StatusBadge
                                tone='success'
                                size='sm'
                                dot={false}
                                className='shrink-0'
                              >
                                {t('quyTrinh5.steps', {
                                  count: item.stepCount,
                                })}
                              </StatusBadge>
                            ) : null}
                            <ChevronRight
                              className='size-4 shrink-0 text-muted-foreground md:hidden'
                              aria-hidden
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </nav>
          <div className={cn('min-w-0', !current && 'max-md:hidden')}>
            <Outlet context={{ reloadTypes: types.reload } satisfies TypesOutlet} />
          </div>
        </div>
      )}
    </SettingsModulePage>
  );
}
