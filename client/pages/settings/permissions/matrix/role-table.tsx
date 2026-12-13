import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { ChevronDown, ChevronRight, ShieldAlert } from 'lucide-react';
import { memo, useCallback, useMemo, useState, type ReactElement } from 'react';

import { DataTable, type DataTableCardParts } from '#components/data-table';
import { ToneChip } from '#components/tone-chip';

import type { Draft, VisibleSection } from './modules.js';
import { Overview } from './overview.js';
import { ScopeMeter } from './parts.js';
import { rowsOf, type RoleTableRow } from './role-table-rows.js';

/**
 * Tổng quan of a role (04-vai-tro): the table "Module / Mức / Được làm / Phạm vi", one row per subsystem, in the
 * application's DataTable. A row opens its modules below the table, each of which opens its drawer.
 */
export const RoleTable = memo(function RoleTable({
  sections,
  draft,
  changed,
  selected,
  onOpen,
  empty,
}: {
  readonly sections: readonly VisibleSection[];
  readonly draft: Draft;
  readonly changed: ReadonlySet<string>;
  readonly selected: string | undefined;
  readonly onOpen: (key: string) => void;
  readonly empty: ReactElement;
}): ReactElement {
  const { t } = useTranslation();
  const [openKey, setOpenKey] = useState<string>();
  const columnLabel = useCallback(
    (column: string) => t(`permissionMatrix.columns.short.${column}`),
    [t],
  );
  const rows = useMemo(
    () => rowsOf(sections, draft, columnLabel),
    [sections, draft, columnLabel],
  );
  const open = rows.find((row) => row.key === openKey);
  const toggle = useCallback(
    (key: string) =>
      setOpenKey((current) => (current === key ? undefined : key)),
    [],
  );
  const columns = useMemo<ColumnDef<RoleTableRow>[]>(
    () => [
      {
        id: 'module',
        accessorFn: (row) => row.title,
        header: t('permissionMatrix.table.module'),
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <span className='font-medium break-words'>{row.original.title}</span>
        ),
      },
      {
        id: 'level',
        accessorFn: (row) => row.level,
        header: t('permissionMatrix.table.level'),
        enableSorting: false,
        cell: ({ row }) => (
          <div className='flex flex-col'>
            <span
              className={
                row.original.level === 'none'
                  ? 'text-muted-foreground'
                  : undefined
              }
            >
              {t(`permissionMatrix.table.levels.${row.original.level}`)}
            </span>
            <span className='text-xs text-muted-foreground'>
              {t('permissionMatrix.table.objects', {
                count: row.original.objects,
              })}
            </span>
          </div>
        ),
      },
      {
        id: 'can',
        accessorFn: (row) => row.chips.map((chip) => chip.label).join(','),
        header: t('permissionMatrix.table.can'),
        enableSorting: false,
        // The chips wrap inside the cell (rule 22: never cut with "…"); the column keeps room for a whole chip.
        meta: { plain: true, wrap: true, minWidth: 200, fitWidth: 320 },
        cell: ({ row }) =>
          row.original.chips.length || row.original.risky.length ? (
            <div className='flex flex-wrap gap-1'>
              {row.original.chips.map((chip) => (
                <ToneChip key={chip.key} tone='teal' wrap>
                  {chip.label}
                </ToneChip>
              ))}
              {row.original.risky.map((chip) => (
                <ToneChip key={chip.key} tone='rose' icon={ShieldAlert} wrap>
                  {chip.label}
                </ToneChip>
              ))}
            </div>
          ) : (
            <span className='text-muted-foreground'>—</span>
          ),
      },
      {
        id: 'scope',
        accessorFn: (row) => row.scopes.join(','),
        header: t('permissionMatrix.table.scope'),
        enableSorting: false,
        cell: ({ row }) =>
          row.original.scopes.length ? (
            <span className='flex flex-col gap-0.5'>
              {row.original.scopes.map((scope) => (
                <span key={scope} className='inline-flex items-center gap-1.5'>
                  <ScopeMeter scope={scope} className='w-3.5' />
                  {t(`docs.scopes.${scope.slice(4)}`)}
                </span>
              ))}
            </span>
          ) : (
            <span className='text-muted-foreground'>—</span>
          ),
      },
      {
        // The row's own press, in the column that holds the table's gear (it is pinned to the right edge, so the gear
        // never lands on a heading as the columns scroll, kc4). 44px under a finger.
        id: 'actions',
        header: () => (
          <span className='sr-only'>{t('permissionMatrix.table.toggle')}</span>
        ),
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => {
          const Chevron =
            row.original.key === openKey ? ChevronDown : ChevronRight;
          return (
            <button
              type='button'
              aria-expanded={row.original.key === openKey}
              aria-label={`${t('permissionMatrix.table.toggle')}: ${row.original.title}`}
              title={t('permissionMatrix.table.toggle')}
              onClick={(event) => {
                event.stopPropagation();
                toggle(row.original.key);
              }}
              className='flex size-8 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11'
            >
              <Chevron aria-hidden className='size-4' />
            </button>
          );
        },
      },
    ],
    [openKey, t, toggle],
  );
  // A phone shows each module row as a card: the name and the open button in the title row, the level, the granted
  // actions as words, then the scopes (components.md, "Phone lists give renderCard").
  const renderCard = useCallback(
    (row: { readonly original: RoleTableRow }, card: DataTableCardParts) => (
      <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
        <div className='flex items-center gap-2'>
          <span className='min-w-0 flex-1 text-16 font-semibold break-words'>
            {row.original.title}
          </span>
          {card.actions}
        </div>
        <span className='flex flex-wrap items-baseline gap-x-2'>
          <span
            className={
              row.original.level === 'none'
                ? 'text-muted-foreground'
                : undefined
            }
          >
            {t(`permissionMatrix.table.levels.${row.original.level}`)}
          </span>
          <span className='text-xs text-muted-foreground'>
            {t('permissionMatrix.table.objects', {
              count: row.original.objects,
            })}
          </span>
        </span>
        {row.original.chips.length || row.original.risky.length ? (
          <span className='flex flex-wrap gap-1'>
            {row.original.chips.map((chip) => (
              <ToneChip key={chip.key} tone='teal' wrap>
                {chip.label}
              </ToneChip>
            ))}
            {row.original.risky.map((chip) => (
              <ToneChip key={chip.key} tone='rose' icon={ShieldAlert} wrap>
                {chip.label}
              </ToneChip>
            ))}
          </span>
        ) : null}
        {row.original.scopes.length ? (
          <span className='flex flex-col gap-0.5'>
            {row.original.scopes.map((scope) => (
              <span key={scope} className='inline-flex items-center gap-1.5'>
                <ScopeMeter scope={scope} className='w-3.5' />
                {t(`docs.scopes.${scope.slice(4)}`)}
              </span>
            ))}
          </span>
        ) : null}
      </div>
    ),
    [t],
  );
  return (
    <div className='flex flex-col gap-3'>
      <DataTable<RoleTableRow>
        tableId='settings.permissions.roleOverview'
        tableLabel={t('permissionMatrix.table.label')}
        columns={columns}
        data={rows}
        getRowId={(row) => row.key}
        pagination={false}
        renderCard={renderCard}
        onRowClick={(row) => toggle(row.original.key)}
        emptyMessage={t('permissionMatrix.filter.noMatch')}
        emptyState={rows.length ? undefined : empty}
        noResultsState={empty}
      />
      {open ? (
        <Overview
          sections={[open.section]}
          draft={draft}
          changed={changed}
          editing={false}
          selected={selected}
          riskMode={false}
          onOpen={onOpen}
        />
      ) : null}
    </div>
  );
});
