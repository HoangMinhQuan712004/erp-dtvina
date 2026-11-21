import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, FileText, Search, Workflow } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link, Outlet, useLocation } from 'react-router';

import { documentTypeTone } from '#components/command-palette-model';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { ToneChip } from '#components/tone-chip';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { Skeleton } from '#components/ui/skeleton';
import { foldSearchText } from '#lib/search-text';

import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';
import {
  PROCESS_TONE,
  useProcessTypes,
  type ProcessTypeSummary,
} from './data.js';

/**
 * Tab Quy trình: one row per document type with its process version, its parts and how many parameters it declares;
 * a row opens the type's page (its diagram, parameters, approval flows and parameter versions).
 */
export default function ProcessDefinitionsPage(): ReactElement {
  const { t } = useTranslation();
  const types = useProcessTypes();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const items = types.data?.data ?? [];
  const folded = foldSearchText(query.trim());
  const shown = folded
    ? items.filter((item) =>
        foldSearchText(
          `${t(item.title, { defaultValue: item.type })} ${item.type}`,
        ).includes(folded),
      )
    : items;
  return (
    <SettingsModulePage
      description={t('process.admin.definitions.description')}
    >
      <div className='grid gap-4'>
        {items.length > 6 ? (
          <InputGroup className='max-w-sm'>
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('process.admin.definitions.search')}
              aria-label={t('process.admin.definitions.search')}
            />
          </InputGroup>
        ) : null}
        {types.error && !types.data ? (
          <SettingsError error={types.error} retry={types.reload} />
        ) : !types.data ? (
          <div className='grid gap-2' aria-busy='true'>
            <Skeleton className='h-16 w-full' />
            <Skeleton className='h-16 w-full' />
            <Skeleton className='h-16 w-full' />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={Workflow}
            tone={PROCESS_TONE}
            title={t('process.admin.definitions.emptyTitle')}
            description={t('process.admin.definitions.emptyDescription')}
          />
        ) : shown.length === 0 ? (
          <EmptyState
            variant='filtered'
            icon={Workflow}
            tone={PROCESS_TONE}
            description={t('process.admin.definitions.noMatch', { query })}
            onClearFilters={() => setQuery('')}
          />
        ) : (
          <ul
            className='grid gap-2'
            aria-label={t('process.admin.tabs.definitions')}
          >
            {shown.map((item) => (
              <li key={item.type}>
                <TypeRow item={item} search={location.search} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <Outlet />
    </SettingsModulePage>
  );
}

function TypeRow({
  item,
  search,
}: {
  readonly item: ProcessTypeSummary;
  readonly search: string;
}): ReactElement {
  const { t } = useTranslation();
  const tone = documentTypeTone(item.type);
  return (
    <Link
      to={{ pathname: encodeURIComponent(item.type), search }}
      className='group flex min-h-16 min-w-0 items-center gap-3 rounded-lg border bg-card p-3 transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring'
    >
      <IconTile icon={FileText} tone={tone} size={40} />
      <span className='grid min-w-0 flex-1 gap-1'>
        <span className='text-sm font-semibold break-words'>
          {t(item.title, { defaultValue: item.type })}
        </span>
        <span className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground'>
          <span>
            {t('process.admin.definitions.version', {
              version: item.processVersion,
            })}
          </span>
          <span>
            {item.hasExecution
              ? t('process.admin.definitions.parts', {
                  count: item.parts.length,
                })
              : t('process.admin.definitions.approvalOnly')}
          </span>
          <span>
            {t('process.admin.definitions.parameters', {
              count: item.parameterCount,
            })}
          </span>
        </span>
      </span>
      {item.subsystem ? (
        <ToneChip tone={tone} className='max-sm:hidden'>
          {t(`docs.subsystems.${item.subsystem}`, {
            defaultValue: item.subsystem,
          })}
        </ToneChip>
      ) : null}
      <ChevronRight
        className='size-4 shrink-0 text-muted-foreground'
        aria-hidden
      />
    </Link>
  );
}
