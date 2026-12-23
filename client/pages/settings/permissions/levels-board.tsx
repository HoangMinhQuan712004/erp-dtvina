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
import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { cn } from 'cn';

import { CellSaveBar, CheckList, ChoiceList, EditCell, useCellEdits } from '#components/cell-edit/index';
import { DataTable } from '#components/data-table';
import { Button } from '#components/ui/button';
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

const LEVELS = ['none', 'view', 'work', 'manage'] as const;
type Level = (typeof LEVELS)[number];
const COLUMNS = ['sales', 'purchasing', 'stock', 'manufacturing', 'assets', 'money'] as const;
type Subsystem = (typeof COLUMNS)[number];
const SIDES = ['collect', 'pay'] as const;
type Side = (typeof SIDES)[number];
const SCOPES = ['erp.personal', 'erp.unit', 'erp.all'] as const;

interface Held {
  readonly level: Level | 'custom';
  readonly base: Level;
  readonly scope: string | null;
  readonly sides?: readonly Side[];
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
  readonly sides?: readonly Side[];
}

const TONE: Readonly<Record<Level | 'custom', string>> = {
  none: 'text-muted-foreground',
  view: 'bg-success/10 text-success',
  work: 'bg-primary/10 text-primary',
  manage: 'bg-accent text-accent-foreground',
  custom: 'bg-status-warning-background text-foreground',
};

const priceKey = (prices: Levels['prices']): string =>
  prices.sell && prices.buy ? 'all' : prices.sell ? 'sell' : prices.buy ? 'buy' : 'none';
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
  const off: Record<Subsystem, boolean> = {
    sales: false,
    purchasing: false,
    stock: useFeatureOff('stock'),
    manufacturing: useFeatureOff('manufacturing'),
    assets: useFeatureOff('fixedAssets'),
    money: false,
  };
  const edits = useCellEdits();
  const [details, setDetails] = useState<ReadonlyMap<string, Detail>>(new Map());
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
            .request<{ data: Detail }>({ path: rolePath(role.key), signal: controller.signal })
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
    `?full=1&role=${encodeURIComponent(key)}${more}`;

  const columns: ColumnDef<Row>[] = [
    {
      id: 'role',
      header: word('role'),
      size: 250,
      enableHiding: false,
      cell: ({ row: { original: role } }) => (
        <Link to={full(role.key)} className='grid gap-0.5 py-1'>
          <span className='text-14 font-semibold'>{title(role.title, role.key)}</span>
          <span className='text-12 text-muted-foreground'>
            {role.unrestricted
              ? word('everything')
              : word('people', { count: role.recipientCount })}
          </span>
        </Link>
      ),
    },
    ...COLUMNS.filter((key) => !off[key]).map(
      (key): ColumnDef<Row> => ({
        id: key,
        header: word(`subsystem.${key}`),
        size: 130,
        cell: ({ row: { original: role } }) => {
          const held = role.detail?.levels?.subsystems[key];
          if (!held)
            return role.unrestricted ? (
              <span className='block text-center text-13 text-muted-foreground'>{word('all')}</span>
            ) : (
              <span className='text-muted-foreground'>–</span>
            );
          const id = `${role.key}:${key}`;
          const saved: Pick = {
            level: held.level === 'custom' ? held.base : held.level,
            sides: held.sides,
          };
          const changed = edits.changed(id);
          const pick = edits.value<Pick>(id, saved);
          const shown: Level | 'custom' = changed ? pick.level : held.level;
          return (
            <EditCell
              label={`${word(`subsystem.${key}`)}, ${title(role.title, role.key)}`}
              changed={changed}
              readOnly={locked(role)}
              content={
                <span
                  className={cn(
                    'mx-auto rounded-md px-2 py-0.5 text-13 font-semibold whitespace-nowrap',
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
                      const level = next as Level;
                      edits.set<Pick>(
                        id,
                        {
                          level,
                          sides:
                            key === 'money' && level !== 'none'
                              ? pick.sides?.length
                                ? pick.sides
                                : SIDES
                              : saved.sides,
                        },
                        held.level === 'custom' ? { level: 'none' } : saved,
                      );
                      if (key !== 'money') close();
                    }}
                  />
                  {key === 'money' && pick.level !== 'none' ? (
                    <CheckList
                      groups={[SIDES.map((side) => ({ value: side, title: word(`side.${side}`) }))]}
                      values={new Set(pick.sides ?? [])}
                      onToggle={(side, on) => {
                        const sides = SIDES.filter((item) =>
                          item === side ? on : (pick.sides ?? []).includes(item),
                        );
                        if (sides.length)
                          edits.set<Pick>(id, { level: pick.level, sides }, saved);
                      }}
                    />
                  ) : null}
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
      }),
    ),
    {
      id: 'scope',
      header: word('scope'),
      size: 160,
      cell: ({ row: { original: role } }) => {
        const levels = role.detail?.levels;
        if (!levels) return null;
        const saved = commonScope(levels);
        const id = `${role.key}:scope`;
        const value = edits.value<string | null>(id, saved);
        return (
          <EditCell
            label={`${word('scope')}, ${title(role.title, role.key)}`}
            changed={edits.changed(id)}
            readOnly={locked(role) || saved === null}
            content={<span>{value ? word(`scopes.${value.replace('erp.', '')}`) : '–'}</span>}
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
      size: 200,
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
            <DropdownMenuItem render={<Link to={full(role.key, '&sub=recipients')} />}>
              {word('holders')}
            </DropdownMenuItem>
            <DropdownMenuItem render={<Link to={full(role.key, '&sub=history')} />}>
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
    if (!levels || !edits.entries.some(([key]) => key.startsWith(`${role.key}:`)))
      return undefined;
    const common = commonScope(levels);
    const scopeId = `${role.key}:scope`;
    const scope = edits.changed(scopeId) ? edits.value<string | null>(scopeId, common) : null;
    const subsystems: Record<string, unknown> = {};
    for (const key of COLUMNS) {
      const held = levels.subsystems[key];
      if (!held) continue;
      const id = `${role.key}:${key}`;
      const changed = edits.changed(id);
      // A subsystem picked by type is rewritten only when its own cell was changed.
      if (!changed && (!scope || held.level === 'custom' || held.level === 'none')) continue;
      const pick = edits.value<Pick>(id, {
        level: held.level === 'custom' ? held.base : held.level,
        sides: held.sides,
      });
      subsystems[key] = {
        level: pick.level,
        scope:
          pick.level === 'none'
            ? null
            : (scope ?? held.scope ?? (common === 'mixed' ? null : common) ?? 'erp.personal'),
        ...(key === 'money' && pick.level !== 'none' ? { sides: pick.sides ?? SIDES } : {}),
      };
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
          await api.request({ path: `${rolePath(role.key)}/levels`, method: 'PUT', json });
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
    <div className='flex min-h-full min-w-0 flex-col gap-4 px-3 py-4 md:px-5'>
      <header className='flex flex-wrap items-center gap-3'>
        <h1 className='text-20 font-semibold'>{word('title')}</h1>
        <span className='text-14 text-muted-foreground'>{word('count', { count: list.length })}</span>
        <span className='ml-auto flex items-center gap-2'>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant='outline' size='icon' aria-label={word('moreAll')} />}
            >
              <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-52'>
              <DropdownMenuItem render={<Link to='?full=1&tab=byModule' />}>
                {word('byModule')}
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link to='?full=1&tab=log' />}>
                {word('log')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {canCreate ? (
            <Button onClick={() => void navigate({ pathname: 'roles/new', search })}>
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
