/**
 * Vai trò as cards (mock `mo-vt-1-chinh`, `fullEntry` off): each role's level in the seven columns as three bars, the
 * prices it sees and how many kinds of work come to it. "So sánh" (`?view=compare`) is the table of levels.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Eye,
  EyeOff,
  LayoutGrid,
  ListChecks,
  Lock,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { toneOf, type Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { useFeatureOff } from '#lib/features';

import { useSettingsData } from '../hooks.js';
import { rolePath, useRoles, useTitle } from './data.js';
import AddRoleDialog from './role-page/add-role.js';
import type { RoleSummary } from './model.js';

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
const BARS: Readonly<Record<string, number>> = {
  none: 0,
  view: 1,
  work: 2,
  manage: 3,
};
const COLOR: Readonly<Record<Column, string>> = {
  sales: 'bg-tone-orange',
  purchasing: 'bg-tone-blue',
  stock: 'bg-tone-teal',
  manufacturing: 'bg-tone-amber',
  assets: 'bg-tone-violet',
  collect: 'bg-tone-green',
  pay: 'bg-tone-rose',
};

interface Detail {
  readonly levels?: {
    readonly prices: { readonly sell: boolean; readonly buy: boolean };
    readonly subsystems: Readonly<
      Record<
        string,
        | {
            readonly base: string;
            readonly level: string;
            readonly sides?: readonly string[];
          }
        | undefined
      >
    >;
  };
}

interface Receivers {
  readonly modules: readonly {
    readonly receiver: { readonly roleKey: string } | null;
  }[];
}

/** "Thẻ" or "So sánh", kept in the address. */
export function RoleViewToggle(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const compare = params.get('view') === 'compare';
  const pick = (next: boolean) => {
    const query = new URLSearchParams(params);
    if (next) query.set('view', 'compare');
    else query.delete('view');
    setParams(query, { replace: true });
  };
  return (
    <div
      role='group'
      aria-label={String(t('shortForms.roleCards.view'))}
      className='flex rounded-lg bg-muted p-1'
    >
      {(
        [
          [false, LayoutGrid, 'cards'],
          [true, Table2, 'compare'],
        ] as const
      ).map(([value, Icon, key]) => (
        <Button
          key={key}
          size='sm'
          variant={compare === value ? 'outline' : 'ghost'}
          aria-pressed={compare === value}
          onClick={() => pick(value)}
        >
          <Icon aria-hidden />
          {String(t(`shortForms.roleCards.${key}`))}
        </Button>
      ))}
    </div>
  );
}

/** The seven columns of a role as three bars each. */
function RoleBars({
  columns,
  barsOf,
}: {
  readonly columns: readonly Column[];
  readonly barsOf: (column: Column) => number;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex gap-1.5'>
      {columns.map((column) => {
        const bars = barsOf(column);
        return (
          <span key={column} className='flex min-w-0 flex-1 flex-col gap-1'>
            {[3, 2, 1].map((step) => (
              <span
                key={step}
                className={cn(
                  'h-3 rounded-sm',
                  step <= bars ? COLOR[column] : 'bg-muted',
                )}
              />
            ))}
            <span
              className={cn(
                'text-center text-11 whitespace-nowrap xl:text-12',
                bars ? 'font-semibold' : 'text-muted-foreground',
              )}
            >
              {String(t(`shortForms.roleCards.short.${column}`))}
              <span className='sr-only'>
                {': '}
                {String(
                  t(
                    `shortForms.roleLevels.level.${(['none', 'view', 'work', 'manage'] as const)[bars]}`,
                  ),
                )}
              </span>
            </span>
          </span>
        );
      })}
    </span>
  );
}

export default function RoleCards(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const title = useTitle();
  const roles = useRoles();
  const receivers = useSettingsData<{ data: Receivers }>('work/receivers');
  const off: Partial<Record<Column, boolean>> = {
    stock: useFeatureOff('stock'),
    manufacturing: useFeatureOff('manufacturing'),
    assets: useFeatureOff('fixedAssets'),
  };
  const columns = COLUMNS.filter((key) => !off[key]);
  const [details, setDetails] = useState<ReadonlyMap<string, Detail>>(
    new Map(),
  );
  const list: readonly RoleSummary[] = roles.data?.data ?? [];
  const keys = list
    .filter((role) => !role.unrestricted)
    .map((role) => role.key)
    .join(',');
  useEffect(() => {
    if (!keys) return;
    const controller = new AbortController();
    void Promise.all(
      keys.split(',').map((key) =>
        api
          .request<{
            data: Detail;
          }>({ path: rolePath(key), signal: controller.signal })
          .then((answer) => [key, answer.data] as const)
          .catch(() => undefined),
      ),
    ).then((found) => {
      if (!controller.signal.aborted)
        setDetails(new Map(found.flatMap((item) => (item ? [item] : []))));
    });
    return () => controller.abort();
  }, [api, keys]);

  const [adding, setAdding] = useState(false);
  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.roleCards.${key}`, values));
  const barsOf = (role: RoleSummary, column: Column): number => {
    if (role.unrestricted) return 3;
    const levels = details.get(role.key)?.levels;
    if (!levels) return 0;
    const side = column === 'collect' || column === 'pay';
    const held = levels.subsystems[side ? 'money' : column];
    if (!held || (side && !held.sides?.includes(column))) return 0;
    return BARS[held.level === 'custom' ? held.base : held.level] ?? 0;
  };
  const prices = (role: RoleSummary): string => {
    const seen = details.get(role.key)?.levels?.prices;
    if (!seen || (!seen.sell && !seen.buy)) return 'none';
    return seen.sell && seen.buy ? 'all' : seen.sell ? 'sell' : 'buy';
  };
  const incoming = (key: string): number =>
    receivers.data?.data.modules.filter(
      (module) => module.receiver?.roleKey === key,
    ).length ?? 0;

  return (
    <div className='flex h-full min-h-0 flex-col gap-4 p-4 sm:p-6'>
      <header className='flex flex-wrap items-center justify-between gap-2'>
        <h1 className='text-20 font-semibold'>
          {word('title')}{' '}
          <span className='text-14 font-normal text-muted-foreground'>
            {word('count', { count: list.length })}
          </span>
        </h1>
        <span className='flex flex-wrap items-center gap-2'>
          <RoleViewToggle />
          <Button onClick={() => setAdding(true)}>{word('add')}</Button>
        </span>
      </header>
      <ul className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
        {list.map((role) => (
          <li key={role.key}>
            <Link
              to={`?role=${encodeURIComponent(role.key)}`}
              className='flex h-full flex-col gap-3 rounded-xl border bg-card p-4'
            >
              <span className='flex items-center gap-3'>
                <IconTile
                  icon={role.unrestricted ? Lock : ShieldCheck}
                  tone={
                    role.unrestricted
                      ? 'slate'
                      : ((role.tone as Tone | null) ?? toneOf(role.key))
                  }
                  size={48}
                />
                <span>
                  <span className='block text-16 font-semibold'>
                    {title(role.title, role.key)}
                  </span>
                  <span className='text-13 text-muted-foreground'>
                    {word('people', { count: role.recipientCount })}
                  </span>
                </span>
              </span>
              <RoleBars
                columns={columns}
                barsOf={(column) => barsOf(role, column)}
              />
              <span className='mt-auto flex justify-between gap-2 border-t pt-3 text-13'>
                {role.unrestricted ? (
                  <span className='flex items-center gap-1.5 text-muted-foreground'>
                    <Lock aria-hidden className='size-4' />
                    {word('everything')}
                  </span>
                ) : (
                  <span className='flex items-center gap-1.5'>
                    {prices(role) === 'none' ? (
                      <EyeOff
                        aria-hidden
                        className='size-4 text-muted-foreground'
                      />
                    ) : (
                      <Eye aria-hidden className='size-4' />
                    )}
                    {word(`price.${prices(role)}`)}
                  </span>
                )}
                {incoming(role.key) ? (
                  <span className='flex items-center gap-1.5 text-muted-foreground'>
                    <ListChecks aria-hidden className='size-4' />
                    {word('incoming', { count: incoming(role.key) })}
                  </span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className='text-12 text-muted-foreground'>{word('legend')}</p>
      {adding ? (
        <AddRoleDialog
          roles={list.filter(
            (role) => !role.unrestricted && role.key !== 'member',
          )}
          bars={(role) => (
            <RoleBars
              columns={columns}
              barsOf={(column) => barsOf(role, column)}
            />
          )}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </div>
  );
}
