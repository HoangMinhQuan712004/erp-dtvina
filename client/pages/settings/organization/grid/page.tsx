/**
 * System settings › Tổ chức as one table edited cell by cell (storage/ui-workflow/qt-bo-o/de-bai-ba-man.md, mẫu
 * `mo-to-chuc*`). What the table does not carry (a unit's log, overview, how its automatic dealing is set up, archived
 * units, the chart) stays on the screen it already had, reached from ⋯ and the head.
 */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowLeftIcon,
  Building2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  CornerDownRightIcon,
  NetworkIcon,
  PlusIcon,
  SearchIcon,
} from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';
import { Link, Outlet, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { CellSaveBar, useCellEdits } from '#components/cell-edit/index';
import { DataTable } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import {
  EmptyLine,
  ListSkeleton,
  useMediaQuery,
} from '#components/list-detail';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';

import { useSettingsData } from '../../hooks.js';
import {
  buildTree,
  unitTone,
  type OrgTree,
  type OrgUnitRow,
} from '../model.js';
import { useUnitActions } from '../unit-actions.js';
import type { OrganizationOutlet } from '../unit-form.js';
import { UnitMenu } from '../unit-menu.js';
import {
  HeadCell,
  MemberCards,
  RolesCell,
} from './cells.js';
import {
  draftOf,
  inTreeOrder,
  savePayload,
  type Grid,
  type GridUnit,
} from './data.js';

interface Line {
  readonly grid: Grid;
  readonly unit: GridUnit;
  readonly depth: number;
  readonly edits: ReturnType<typeof useCellEdits>;
  readonly tree: OrgTree;
  readonly open: boolean;
  readonly menu: ReturnType<ReturnType<typeof useUnitActions>['menuFor']>;
  readonly toggle: (id: string) => void;
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/giu, 'd')
    .toLocaleLowerCase();

function UnitName({ line }: { readonly line: Line }): ReactElement {
  const { unit, depth, tree } = line;
  return (
    <div
      className='flex min-h-11 min-w-0 items-center gap-3'
      style={{ paddingLeft: `${Math.max(0, depth - 1) * 1.5}rem` }}
    >
      {depth === 0 ? (
        <IconTile
          icon={Building2Icon}
          tone={unitTone(tree, unit.id)}
          size={32}
        />
      ) : (
        <span className='grid size-8 shrink-0 place-items-center text-muted-foreground/50'>
          <CornerDownRightIcon aria-hidden className='size-4' />
        </span>
      )}
      <span className='min-w-0 truncate font-semibold' title={unit.title}>
        {unit.title}
      </span>
    </div>
  );
}

function PeopleToggle({ line }: { readonly line: Line }): ReactElement {
  const { t } = useTranslation();
  const members = draftOf(line.unit, line.edits).members;
  const Icon = line.open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <button
      type='button'
      aria-expanded={line.open}
      aria-label={t('orgGrid.peopleOf', {
        unit: line.unit.title,
        count: members.length,
      })}
      onClick={() => line.toggle(line.unit.id)}
      className={cn(
        'flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
        line.edits.changed(`${line.unit.id}:members`) &&
          'bg-(--status-warning-background)',
      )}
    >
      <span className='flex -space-x-1'>
        {members.slice(0, 3).map((person) => (
          <PersonAvatar
            key={person.id}
            id={person.id}
            name={person.name}
            size={24}
            decorative
          />
        ))}
      </span>
      <span className='tabular-nums'>{members.length}</span>
      <Icon aria-hidden className='ml-auto size-4 text-muted-foreground' />
    </button>
  );
}

export default function OrganizationGridPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [params, setParams] = useSearchParams();
  const grid = useListData<{ data: Grid }>('org/grid', {
    keepPreviousData: true,
  });
  // The unit menu and the add and edit dialogs read the tree the way the unit screen does.
  const units = useSettingsData<{ data: OrgUnitRow[] }>('org/units', true);
  const data = grid.data?.data;
  const tree = useMemo(
    () => buildTree(units.data?.data ?? []),
    [units.data?.data],
  );
  const reloadGrid = grid.reload;
  const reloadUnits = units.reload;
  const reload = useCallback(() => {
    reloadGrid();
    reloadUnits();
  }, [reloadGrid, reloadUnits]);
  const edits = useCellEdits();
  const phone = useMediaQuery('(max-width: 767px)');
  const [search, setSearch] = useState('');
  const [openRows, setOpenRows] = useState<ReadonlySet<string>>(new Set());
  const toggle = useCallback(
    (id: string) =>
      setOpenRows((old) => {
        const next = new Set(old);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const show = useCallback(
    (patch: Record<string, string>) => setParams(patch),
    [setParams],
  );
  const select = useCallback(
    (id: string | undefined) => {
      if (id) show({ u: id });
    },
    [show],
  );
  const actions = useUnitActions({
    tree,
    canUpdate: Boolean(data?.can.edit),
    reload,
    select,
    onChart: (unitId) => show({ v: 'chart', hl: unitId }),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const save = async () => {
    if (!data) return;
    setSaving(true);
    setError(undefined);
    try {
      await api.request({
        path: 'org/grid',
        method: 'PUT',
        json: savePayload(data, edits),
      });
      edits.reset();
      reload();
      toaster.show({ type: 'success', title: t('orgGrid.saved') });
    } catch (refused) {
      const status = (refused as { status?: number }).status;
      setError(t(status === 409 ? 'orgGrid.conflict' : 'cellEdit.failed'));
      // Someone else saved: read theirs, keep the cells changed here so nothing typed is lost.
      if (status === 409) reload();
    } finally {
      setSaving(false);
    }
  };

  const needle = fold(search.trim());
  const lines: Line[] = data
    ? inTreeOrder(data.units)
        .filter(
          ({ unit }) =>
            !needle ||
            [unit.title, ...unit.members.map((person) => person.name)].some(
              (word) => fold(word).includes(needle),
            ),
        )
        .map(({ unit, depth }) => {
          const row = tree.byId.get(unit.id);
          return {
            grid: data,
            unit,
            depth,
            edits,
            tree,
            open: openRows.has(unit.id),
            menu: row
              ? [
                  ...actions.menuFor(row, { open: () => show({ u: unit.id }) }),
                  {
                    key: 'log',
                    label: t('orgGrid.log'),
                    onClick: () => show({ u: unit.id, t: 'log' }),
                  },
                ]
              : [],
            toggle,
          };
        })
    : [];

  const columns = useMemo<ColumnDef<Line>[]>(
    () => [
      {
        id: 'unit',
        header: t('orgGrid.columns.unit'),
        enableSorting: false,
        enableHiding: false,
        meta: {
          label: t('orgGrid.columns.unit'),
          minWidth: 220,
          plain: true,
          defaultPinned: true,
        },
        cell: ({ row }) => <UnitName line={row.original} />,
      },
      {
        id: 'head',
        header: t('orgGrid.columns.head'),
        enableSorting: false,
        meta: { label: t('orgGrid.columns.head'), minWidth: 210 },
        cell: ({ row }) => <HeadCell {...row.original} />,
      },
      {
        id: 'people',
        header: t('orgGrid.columns.people'),
        enableSorting: false,
        meta: { label: t('orgGrid.columns.people'), minWidth: 160 },
        cell: ({ row }) => <PeopleToggle line={row.original} />,
      },
      {
        id: 'roles',
        header: t('orgGrid.columns.roles'),
        enableSorting: false,
        meta: { label: t('orgGrid.columns.roles'), minWidth: 160 },
        cell: ({ row }) => <RolesCell {...row.original} />,
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <UnitMenu
            label={t('orgGrid.moreOf', { unit: row.original.unit.title })}
            actions={row.original.menu}
          />
        ),
      },
    ],
    [t],
  );

  const outlet: OrganizationOutlet = {
    tree: units.data ? tree : undefined,
    reload,
    select: (id) => select(id),
  };

  const phoneUnit = data?.units.find((unit) => unit.id === params.get('p'));

  if (!data)
    return grid.error ? (
      <EmptyLine
        tone='error'
        action={
          <Button variant='outline' size='sm' onClick={grid.reload}>
            {t('orgGrid.retry')}
          </Button>
        }
      >
        {t('orgGrid.failed')}
      </EmptyLine>
    ) : (
      <ListSkeleton />
    );

  const bar = (
    <CellSaveBar
      count={edits.count}
      saving={saving}
      error={error}
      onDiscard={() => {
        setError(undefined);
        edits.reset();
      }}
      onSave={() => void save()}
    />
  );

  return (
    <div
      className='flex min-h-full flex-col gap-3 p-3 md:p-5'
      data-testid='org-grid'
    >
      {phoneUnit ? (
        <div className='md:hidden'>
          <PhoneUnit
            line={lines.find((line) => line.unit.id === phoneUnit.id)}
            onBack={() => setParams({})}
          />
        </div>
      ) : null}
      <div
        className={cn('flex flex-col gap-3', phoneUnit && 'hidden md:flex')}
      >
        <header className='flex flex-wrap items-center gap-2'>
          <h1 className='text-xl font-bold'>{t('org.title')}</h1>
          <span className='text-sm text-muted-foreground max-md:hidden'>
            {t('orgGrid.figures', {
              units: data.units.length,
              people: data.people,
            })}
          </span>
          <span className='ml-auto' />
          {data.noUnit > 0 ? (
            <Button
              variant='outline'
              className='!border-(--status-warning)/40 bg-(--status-warning-background) !text-(--status-warning)'
              render={<Link to='?v=nounit' />}
              nativeButton={false}
            >
              {t('orgGrid.noUnit', { count: data.noUnit })}
            </Button>
          ) : null}
          <Button
            variant='outline'
            className='!border-border !text-foreground'
            render={<Link to='?v=chart' />}
            nativeButton={false}
          >
            <NetworkIcon aria-hidden />
            {t('orgGrid.chart')}
          </Button>
          {data.can.edit ? (
            <Button onClick={() => actions.create(null)}>
              <PlusIcon aria-hidden />
              {t('orgGrid.add')}
            </Button>
          ) : null}
        </header>
        <label className='relative block max-w-sm'>
          <SearchIcon
            aria-hidden
            className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
          />
          <Input
            className='pl-9'
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('orgGrid.search')}
            aria-label={t('orgGrid.search')}
          />
        </label>
        <DataTable
          tableId='settings.orgGrid'
          tableLabel={t('org.title')}
          columns={columns}
          data={lines}
          getRowId={(line) => line.unit.id}
          pagination={false}
          groups={{
            by: (line) => line.unit.id,
            foot: (key, rows) =>
              rows[0]?.open && !phone
                ? [
                    {
                      key: `people-${key}`,
                      label: <MemberCards {...rows[0]} />,
                    },
                  ]
                : [],
          }}
          renderCard={(row) => <UnitCard line={row.original} />}
          actionsColumnId={null}
          emptyMessage={t('orgGrid.none')}
        />
      </div>
      {bar}
      {actions.dialog}
      <span className='sr-only' aria-live='polite'>
        {actions.announcement}
      </span>
      <Outlet context={outlet} />
    </div>
  );
}

function UnitCard({ line }: { readonly line: Line }): ReactElement {
  const { t } = useTranslation();
  const draft = draftOf(line.unit, line.edits);
  return (
    <Link
      to={`?p=${encodeURIComponent(line.unit.id)}`}
      className='flex min-h-16 items-center gap-3 rounded-lg border bg-card p-2'
    >
      <div className='min-w-0 flex-1'>
        <UnitName line={line} />
        <div
          className={cn(
            'truncate pl-11 text-sm text-muted-foreground',
            !draft.head && 'font-medium text-(--status-warning)',
          )}
        >
          {draft.head?.name ?? t('orgGrid.pickHead')}
        </div>
      </div>
      <span className='shrink-0 text-sm text-muted-foreground'>
        {t('orgGrid.count', { count: draft.members.length })}
      </span>
    </Link>
  );
}

/** The phone's screen of one unit: its four settings as rows, then its people. */
function PhoneUnit({
  line,
  onBack,
}: {
  readonly line: Line | undefined;
  readonly onBack: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!line) return null;
  const rows: (readonly [string, ReactElement])[] = [
    ['head', <HeadCell key='h' {...line} />],
    ['roles', <RolesCell key='r' {...line} />],
  ];
  return (
    <div className='grid gap-3'>
      <header className='flex items-center gap-2'>
        <Button
          variant='ghost'
          size='icon'
          className='size-11'
          aria-label={t('orgGrid.back')}
          onClick={onBack}
        >
          <ArrowLeftIcon aria-hidden />
        </Button>
        <h1 className='min-w-0 flex-1 truncate text-lg font-bold'>
          {line.unit.title}
        </h1>
        <UnitMenu
          label={t('orgGrid.moreOf', { unit: line.unit.title })}
          actions={line.menu}
        />
      </header>
      <div className='divide-y rounded-lg border bg-card px-2'>
        {rows.map(([key, cell]) => (
          <div key={key} className='flex items-center gap-2 py-1'>
            <span className='w-28 shrink-0 text-sm text-muted-foreground'>
              {t(`orgGrid.columns.${key}`)}
            </span>
            <div className='min-w-0 flex-1'>{cell}</div>
          </div>
        ))}
      </div>
      <h2 className='font-semibold'>
        {t('orgGrid.count', {
          count: draftOf(line.unit, line.edits).members.length,
        })}
      </h2>
      <div className='rounded-lg border bg-card p-1'>
        <MemberCards {...line} layout='rows' />
      </div>
    </div>
  );
}
