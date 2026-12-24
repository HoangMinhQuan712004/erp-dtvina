/**
 * Vai trò as one table (mock `mo-vai-tro`, `fullEntry` off): a row per role, a cell per subsystem holding its level,
 * whose records it sees and which prices. A cell is changed where it stands, all of them saved by one Lưu through
 * `PUT /api/erp/permissions/roles/:key/levels`. Everything else a role has (grants by type, people, units, history,
 * duplicate, delete) stays on the full page, opened from the row.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import { Ellipsis, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { cn } from 'cn';

import {
  CellSaveBar,
  ChoiceList,
  EditCell,
  useCellEdits,
} from '#components/cell-edit/index';
import { DataTable } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { useFeatureOff } from '#lib/features';

import { useRolePermission } from '../hooks.js';
import { rolePath, useRoles, useTitle } from './data.js';
import type { RoleSummary } from './model.js';
import { barsFromLevels, ROLE_COLUMNS, roleLook } from './role-page/look.js';
import { RoleViewToggle } from './roles-cards.js';

const LEVELS = ['none', 'view', 'work', 'manage'] as const;
type Level = (typeof LEVELS)[number];
const COLUMNS = [
  'sales',
  'purchasing',
  'stock',
  'manufacturing',
  'assets',
  'collect',
  'pay',
] as const;
type Column = (typeof COLUMNS)[number];
type Subsystem = Exclude<Column, 'collect' | 'pay'> | 'money';
const SIDES = ['collect', 'pay'] as const;
type Side = (typeof SIDES)[number];
const SCOPES = ['erp.personal', 'erp.unit', 'erp.all'] as const;

interface Held {
  readonly level: Level | 'custom';
  readonly base: Level;
  readonly scope: string | null;
  readonly sides?: readonly Side[];
  /** Money only, when the two sides differ. */
  readonly sideLevels?: Partial<Record<Side, Level>>;
}
interface Levels {
  readonly prices: { readonly sell: boolean; readonly buy: boolean };
  readonly subsystems: Readonly<Partial<Record<Subsystem, Held>>>;
}
interface Detail {
  readonly revision: string | null;
  readonly levels?: Levels;
}
interface Row extends RoleSummary {
  readonly detail?: Detail;
}
/** A changed level cell. */
interface Pick {
  readonly level: Level;
}

const isSide = (column: Column): column is Side =>
  column === 'collect' || column === 'pay';

/** What a column of the board holds: a subsystem, or one side of the money. */
function heldOf(levels: Levels | undefined, column: Column): Held | undefined {
  if (!isSide(column)) return levels?.subsystems[column];
  const money = levels?.subsystems.money;
  if (!money) return undefined;
  if (money.level === 'custom') return money;
  const level = money.sides?.includes(column)
    ? (money.sideLevels?.[column] ?? money.base)
    : 'none';
  return { ...money, level, base: level };
}

// The same three colours as the chips on a role's card (mock `mo-vt-5-so-sanh`).
const TONE: Readonly<Record<Level | 'custom', string>> = {
  none: 'text-muted-foreground',
  view: 'bg-tone-teal-surface text-tone-teal-foreground',
  work: 'bg-tone-blue-surface text-tone-blue-foreground',
  manage: 'bg-tone-violet-surface text-tone-violet-foreground',
  custom: 'bg-status-warning-background text-foreground',
};

const priceKey = (prices: Levels['prices']): string =>
  prices.sell && prices.buy
    ? 'all'
    : prices.sell
      ? 'sell'
      : prices.buy
        ? 'buy'
        : 'none';
const pricesOf = (key: string): Levels['prices'] => ({
  sell: key === 'sell' || key === 'all',
  buy: key === 'buy' || key === 'all',
});

/** The scope every subsystem the role has shares; 'mixed' when they differ, null when it has none. */
function commonScope(levels: Levels): string | null {
  const held = [
    ...new Set(
      Object.values(levels.subsystems).flatMap((item) =>
        item && item.level !== 'none' && item.scope ? [item.scope] : [],
      ),
    ),
  ];
  return held.length > 1 ? 'mixed' : (held[0] ?? null);
}

export default function RoleLevelsBoard(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const title = useTitle();
  const navigate = useNavigate();
  const { search } = useLocation();
  const roles = useRoles();
  const canCreate = useRolePermission('create');
  const canUpdate = useRolePermission('update');
  const off: Record<Column, boolean> = {
    sales: false,
    purchasing: false,
    stock: useFeatureOff('stock'),
    manufacturing: useFeatureOff('manufacturing'),
    assets: useFeatureOff('fixedAssets'),
    collect: false,
    pay: false,
  };
  const edits = useCellEdits();
  const [details, setDetails] = useState<ReadonlyMap<string, Detail>>(
    new Map(),
  );
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const list = useMemo(() => roles.data?.data ?? [], [roles.data]);

  useEffect(() => {
    if (!list.length) return;
    const controller = new AbortController();
    void Promise.all(
      list
        .filter((role) => !role.unrestricted)
        .map((role) =>
          api
            .request<{ data: Detail }>({
              path: rolePath(role.key),
              signal: controller.signal,
            })
            .then((answer) => [role.key, answer.data] as const)
            .catch(() => undefined),
        ),
    ).then((found) => {
      if (!controller.signal.aborted)
        setDetails(new Map(found.flatMap((item) => (item ? [item] : []))));
    });
    return () => controller.abort();
  }, [api, list, version]);

  const rows = useMemo<Row[]>(
    () => list.map((role) => ({ ...role, detail: details.get(role.key) })),
    [list, details],
  );
  const word = useCallback(
    (key: string, values?: Record<string, unknown>): string =>
      String(t(`shortForms.roleLevels.${key}`, values)),
    [t],
  );
  const locked = (row: Row): boolean =>
    !canUpdate || !row.editable || row.unrestricted || row.key === 'member';
  const full = (key: string, more = ''): string =>
    `?role=${encodeURIComponent(key)}${more}`;

  const lookOf = (role: Row) =>
    roleLook(
      role,
      ROLE_COLUMNS.filter((key) => !off[key]),
      (column) =>
        role.unrestricted
          ? 3
          : barsFromLevels(role.detail?.levels, column),
    );

  const columns: ColumnDef<Row>[] = [
    {
      id: 'role',
      header: word('role'),
      size: 240,
      enableHiding: false,
      // A role's name is what the row is read by: it is not squeezed with the level columns, and never runs into them.
      meta: { fitWidth: 232, minWidth: 216, wrap: true },
      cell: ({ row: { original: role } }) => (
        <Link to={full(role.key)} className='flex items-center gap-2 py-1'>
          <IconTile
            icon={lookOf(role)[0]}
            tone={lookOf(role)[1]}
            size={32}
          />
          <span className='grid min-w-0 gap-0.5'>
            <span
              className='text-14 leading-tight font-semibold break-words'
              title={title(role.title, role.key)}
            >
              {title(role.title, role.key)}
            </span>
            <span className='text-12 text-muted-foreground'>
              {role.unrestricted
                ? word('everything')
                : word('people', { count: role.recipientCount })}
            </span>
          </span>
        </Link>
      ),
    },
    ...COLUMNS.filter((key) => !off[key]).map((key): ColumnDef<Row> => ({
      id: key,
      header: word(`subsystem.${key}`),
      size: 104,
      meta: { fitWidth: 100, minWidth: 100 },
      cell: ({ row: { original: role } }) => {
        // Its levels are still on their way: a dash would say "none".
        if (!role.detail && !role.unrestricted)
          return <Skeleton className='mx-auto h-4 w-10' />;
        const held = heldOf(role.detail?.levels, key);
        if (!held)
          return role.unrestricted ? (
            <span className='block text-center text-13 text-muted-foreground'>
              {word('all')}
            </span>
          ) : (
            <span className='text-muted-foreground'>–</span>
          );
        const id = `${role.key}:${key}`;
        const saved: Pick = {
          level: held.level === 'custom' ? held.base : held.level,
        };
        const changed = edits.changed(id);
        const pick = edits.value<Pick>(id, saved);
        const shown: Level | 'custom' = changed ? pick.level : held.level;
        return (
          <EditCell
            label={`${word(`subsystem.${key}`)}, ${title(role.title, role.key)}`}
            changed={changed}
            readOnly={locked(role)}
            className='gap-0.5 px-0.5 text-13'
            content={
              <span
                className={cn(
                  'mx-auto rounded-md px-1 py-0.5 text-12 font-semibold whitespace-nowrap',
                  TONE[shown],
                )}
              >
                {shown === 'none' ? '–' : word(`level.${shown}`)}
              </span>
            }
          >
            {(close) => (
              <div className='grid gap-1'>
                <ChoiceList
                  value={shown === 'custom' ? null : shown}
                  options={LEVELS.map((level) => ({
                    value: level,
                    title: word(`level.${level}`),
                    hint: word(`hint.${level}`),
                  }))}
                  onPick={(next) => {
                    edits.set<Pick>(
                      id,
                      { level: next as Level },
                      held.level === 'custom' ? { level: 'none' } : saved,
                    );
                    close();
                  }}
                />
                <Link
                  to={full(role.key)}
                  className='border-t px-2.5 py-2.5 text-14 font-semibold text-primary'
                >
                  {word('byType')}
                </Link>
              </div>
            )}
          </EditCell>
        );
      },
    })),
    {
      id: 'scope',
      header: word('scope'),
      meta: { fitWidth: 120, minWidth: 116 },
      size: 130,
      cell: ({ row: { original: role } }) => {
        const levels = role.detail?.levels;
        if (!levels)
          return role.detail ? null : <Skeleton className='h-4 w-20' />;
        const saved = commonScope(levels);
        const id = `${role.key}:scope`;
        const value = edits.value<string | null>(id, saved);
        return (
          <EditCell
            label={`${word('scope')}, ${title(role.title, role.key)}`}
            changed={edits.changed(id)}
            readOnly={locked(role) || saved === null}
            className='gap-0.5 px-0.5 text-13'
            content={
              <span>
                {value ? word(`scopes.${value.replace('erp.', '')}`) : '–'}
              </span>
            }
          >
            {(close) => (
              <ChoiceList
                value={value}
                options={SCOPES.map((scope) => ({
                  value: scope,
                  title: word(`scopes.${scope.replace('erp.', '')}`),
                }))}
                onPick={(next) => {
                  edits.set<string | null>(id, next, saved);
                  close();
                }}
              />
            )}
          </EditCell>
        );
      },
    },
    {
      id: 'prices',
      header: word('prices'),
      meta: { fitWidth: 100, minWidth: 96 },
      size: 120,
      cell: ({ row: { original: role } }) => {
        const levels = role.detail?.levels;
        if (!levels) return null;
        const saved = priceKey(levels.prices);
        const id = `${role.key}:prices`;
        const value = edits.value(id, saved);
        return (
          <EditCell
            label={`${word('prices')}, ${title(role.title, role.key)}`}
            changed={edits.changed(id)}
            readOnly={locked(role)}
            className='gap-0.5 px-0.5 text-13'
            content={
              <span className={cn(value === 'none' && 'text-muted-foreground')}>
                {word(`price.${value}`)}
              </span>
            }
          >
            {(close) => (
              <ChoiceList
                value={value}
                options={['none', 'sell', 'buy', 'all'].map((key) => ({
                  value: key,
                  title: word(`price.${key}`),
                }))}
                onPick={(next) => {
                  edits.set(id, next, saved);
                  close();
                }}
              />
            )}
          </EditCell>
        );
      },
    },
    {
      id: 'actions',
      header: '',
      size: 56,
      enableHiding: false,
      cell: ({ row: { original: role } }) => (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant='ghost'
                size='icon'
                aria-label={word('more', { name: title(role.title, role.key) })}
              />
            }
          >
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end' className='w-52'>
            <DropdownMenuItem render={<Link to={full(role.key)} />}>
              {word('open')}
            </DropdownMenuItem>
            <DropdownMenuItem
              render={<Link to={full(role.key, '&tab=people')} />}
            >
              {word('holders')}
            </DropdownMenuItem>
            <DropdownMenuItem
              render={<Link to={full(role.key, '&tab=log')} />}
            >
              {word('history')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  /** The body for one role's changes, or nothing when none of them is its. */
  function changesOf(role: Row): Record<string, unknown> | undefined {
    const levels = role.detail?.levels;
    if (
      !levels ||
      !edits.entries.some(([key]) => key.startsWith(`${role.key}:`))
    )
      return undefined;
    const common = commonScope(levels);
    const scopeId = `${role.key}:scope`;
    const scope = edits.changed(scopeId)
      ? edits.value<string | null>(scopeId, common)
      : null;
    const subsystems: Record<string, unknown> = {};
    const scopeFor = (held: Held) =>
      scope ??
      held.scope ??
      (common === 'mixed' ? null : common) ??
      'erp.personal';
    const levelNow = (column: Column, held: Held): Level =>
      edits.value<Pick>(`${role.key}:${column}`, {
        level: held.level === 'custom' ? held.base : held.level,
      }).level;
    // A column picked by type is rewritten only when its own cell was changed.
    const rewritten = (column: Column, held: Held) =>
      edits.changed(`${role.key}:${column}`) ||
      Boolean(scope && held.level !== 'custom' && held.level !== 'none');
    for (const key of COLUMNS) {
      if (isSide(key)) continue;
      const held = levels.subsystems[key];
      if (!held || !rewritten(key, held)) continue;
      const level = levelNow(key, held);
      subsystems[key] = {
        level,
        scope: level === 'none' ? null : scopeFor(held),
      };
    }
    // The two sides of the money are one entry, each side with its own level.
    const money = levels.subsystems.money;
    if (money && SIDES.some((side) => rewritten(side, heldOf(levels, side)!))) {
      const picked = SIDES.map(
        (side) => [side, levelNow(side, heldOf(levels, side)!)] as const,
      ).filter(([, level]) => level !== 'none');
      const level = [...LEVELS]
        .reverse()
        .find((entry) => picked.some(([, held]) => held === entry));
      subsystems.money = level
        ? {
            level,
            scope: scopeFor(money),
            sides: picked.map(([side]) => side),
            sideLevels: Object.fromEntries(picked),
          }
        : { level: 'none', scope: null, sides: [] };
    }
    const priceId = `${role.key}:prices`;
    return {
      expectedRevision: role.detail?.revision,
      ...(Object.keys(subsystems).length ? { subsystems } : {}),
      ...(edits.changed(priceId)
        ? { prices: pricesOf(edits.value(priceId, priceKey(levels.prices))) }
        : {}),
    };
  }

  async function save(): Promise<void> {
    setSaving(true);
    setError(undefined);
    try {
      for (const role of rows) {
        const json = changesOf(role);
        if (json)
          await api.request({
            path: `${rolePath(role.key)}/levels`,
            method: 'PUT',
            json,
          });
      }
      edits.reset();
    } catch (failure) {
      const reason = (failure as { reason?: string }).reason;
      setError(word(reason === 'ROLE_CONFLICT' ? 'conflict' : 'failed'));
    }
    setSaving(false);
    roles.reload();
    setVersion((value) => value + 1);
  }

  return (
    <div className='laptop-zoom flex min-h-full min-w-0 flex-col gap-4 px-3 py-4 md:px-5'>
      <header className='flex flex-wrap items-center gap-3'>
        <h1 className='text-20 font-semibold'>{word('title')}</h1>
        <span className='text-14 text-muted-foreground'>
          {word('count', { count: list.length })}
        </span>
        <span className='ml-auto flex items-center gap-2'>
          <RoleViewToggle />
          {canCreate ? (
            <Button
              // The one dialog for a new role lives with the cards.
              onClick={() => {
                const query = new URLSearchParams(search);
                query.delete('view');
                query.set('add', '1');
                void navigate({ search: query.toString() });
              }}
            >
              <Plus data-icon='inline-start' />
              {word('add')}
            </Button>
          ) : null}
        </span>
      </header>
      <DataTable
        tableId='settings.roleLevels'
        tableLabel={word('title')}
        columns={columns}
        data={rows}
        loading={!roles.data && !roles.error}
        onRetry={roles.reload}
      />
      <div className='mt-auto'>
        <CellSaveBar
          count={edits.count}
          saving={saving}
          error={error}
          onDiscard={() => {
            edits.reset();
            setError(undefined);
          }}
          onSave={() => void save()}
        />
      </div>
      <Outlet />
    </div>
  );
}
