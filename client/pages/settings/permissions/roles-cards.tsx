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
  Plus,
  Search,
  Table2,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { AvatarStack } from '#components/person-avatar';
import { Input } from '#components/ui/input';
import { Button } from '#components/ui/button';
import { useMediaQuery } from '#components/list-detail';
import { useFeatureOff } from '#lib/features';

import { useSettingsData } from '../hooks.js';
import { rolePath, useRoles, useTitle } from './data.js';
import AddRoleDialog from './role-page/add-role.js';
import type { RoleSummary } from './model.js';
import { barsFromLevels, roleLook } from './role-page/look.js';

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
const COLOR: Readonly<Record<Column, string>> = {
  sales: 'bg-tone-orange',
  purchasing: 'bg-tone-blue',
  stock: 'bg-tone-teal',
  manufacturing: 'bg-tone-amber',
  assets: 'bg-tone-violet',
  collect: 'bg-tone-green',
  pay: 'bg-tone-rose',
};

interface Holders {
  readonly items: readonly {
    readonly userId: string;
    readonly name: string;
  }[];
}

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
      className='flex rounded-lg bg-border/60 p-1'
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
          variant='ghost'
          className={cn(
            compare === value
              ? 'bg-card font-semibold shadow-xs hover:bg-card'
              : 'text-muted-foreground',
          )}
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
  small,
}: {
  /** The narrower cards of the new-role dialog keep the smaller words. */
  readonly small?: boolean;
  readonly columns: readonly Column[];
  readonly barsOf: (column: Column) => number;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex gap-1'>
      {columns.map((column) => {
        const bars = barsOf(column);
        return (
          <span key={column} className={cn(
              'flex min-w-0 flex-1 flex-col',
              small ? 'gap-1' : 'gap-0.5',
            )}
          >
            {[3, 2, 1].map((step) => (
              <span
                key={step}
                className={cn(
                  'rounded-sm',
                  small ? 'h-3' : 'h-2',
                  step <= bars ? COLOR[column] : 'bg-muted',
                )}
              />
            ))}
            <span
              className={cn(
                'text-center whitespace-nowrap',
                // The dialog's cards are narrow: "Xưởng" and "Máy" must not touch.
                small ? 'text-[0.625rem]' : 'mt-0.5 text-12',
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

/** Up to four faces in the card's corner and "+n" for the rest; the card itself is the link. */
function Faces({
  holders,
  total,
}: {
  readonly holders: Holders | undefined;
  readonly total: number;
}): ReactElement | null {
  const shown = holders?.items.slice(0, 4) ?? [];
  if (!shown.length) return null;
  return (
    <span aria-hidden className='flex shrink-0 items-center gap-1'>
      <AvatarStack
        label=''
        size={24}
        people={shown.map((one) => ({ id: one.userId, name: one.name }))}
      />
      {total > shown.length ? (
        <span className='text-12 text-muted-foreground'>
          +{total - shown.length}
        </span>
      ) : null}
    </span>
  );
}

const LEVEL_CHIP = [
  '',
  'bg-tone-teal-surface text-tone-teal-foreground',
  'bg-tone-blue-surface text-tone-blue-foreground',
  'bg-tone-violet-surface text-tone-violet-foreground',
] as const;

/** "Kho: Làm" for each module the role reaches; one chip when it manages them all. */
function LevelChips({
  columns,
  barsOf,
}: {
  readonly columns: readonly Column[];
  readonly barsOf: (column: Column) => number;
}): ReactElement | null {
  const { t } = useTranslation();
  const modules = columns.filter(
    (column) => column !== 'collect' && column !== 'pay',
  );
  const level = (bars: number): string =>
    String(
      t(
        `shortForms.roleLevels.level.${(['none', 'view', 'work', 'manage'] as const)[bars]}`,
      ),
    );
  const chips = modules.every((column) => barsOf(column) === 3)
    ? [
        {
          key: 'all',
          bars: 3,
          name: String(
            t('shortForms.roleCards.allModules', { count: modules.length }),
          ),
        },
      ]
    : modules.map((column) => ({
        key: column,
        bars: barsOf(column),
        name: String(t(`shortForms.userCells.about.module.${column}`)),
      }));
  return (
    <span className='flex flex-wrap gap-1.5 empty:hidden'>
      {chips
        .filter((chip) => chip.bars > 0)
        .map((chip) => (
          <span
            key={chip.key}
            className={cn(
              'rounded-md px-2 py-1 text-12 font-semibold',
              LEVEL_CHIP[chip.bars],
            )}
          >
            {chip.name}: {level(chip.bars)}
          </span>
        ))}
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

  // The first few who hold each role, for the faces on its card.
  const held = list
    .filter((role) => role.recipientCount > 0)
    .map((role) => role.key)
    .join(',');
  const [holders, setHolders] = useState<ReadonlyMap<string, Holders>>(
    new Map(),
  );
  useEffect(() => {
    if (!held) return;
    const controller = new AbortController();
    void Promise.all(
      held.split(',').map((key) =>
        api
          .request<{ data: Holders }>({
            path: `${rolePath(key)}/recipients?pageSize=4`,
            signal: controller.signal,
          })
          .then((answer) => [key, answer.data] as const)
          .catch(() => undefined),
      ),
    ).then((found) => {
      if (!controller.signal.aborted)
        setHolders(new Map(found.flatMap((item) => (item ? [item] : []))));
    });
    return () => controller.abort();
  }, [api, held]);

  const [params, setParams] = useSearchParams();
  // `?add=1` is how "So sánh" asks for the dialog.
  const [adding, setAdding] = useState(params.get('add') === '1');
  // A phone finds a role by name and reads its levels in words (mockup `mo-dt-nguoi-vai-tro`).
  const phone = useMediaQuery('(max-width: 767px)');
  const [search, setSearch] = useState('');
  const shown = phone
    ? list.filter((role) =>
        title(role.title, role.key)
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase()),
      )
    : list;
  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.roleCards.${key}`, values));
  const barsOf = (role: RoleSummary, column: Column): number =>
    role.unrestricted
      ? 3
      : barsFromLevels(details.get(role.key)?.levels, column);
  const prices = (role: RoleSummary): string => {
    const seen = details.get(role.key)?.levels?.prices;
    if (!seen || (!seen.sell && !seen.buy)) return 'none';
    return seen.sell && seen.buy ? 'all' : seen.sell ? 'sell' : 'buy';
  };
  const look = (role: RoleSummary) =>
    roleLook(role, columns, (column) => barsOf(role, column));
  const incoming = (key: string): number =>
    receivers.data?.data.modules.filter(
      (module) => module.receiver?.roleKey === key,
    ).length ?? 0;

  return (
    <div className='laptop-zoom relative flex min-h-full flex-col gap-3 p-4 md:px-5'>
      <header className='flex flex-wrap items-center justify-between gap-2 max-md:min-h-11'>
        <h1 className='text-20 font-semibold'>
          {word('title')}{' '}
          <span className='text-14 font-normal text-muted-foreground'>
            {word('count', { count: list.length })}
          </span>
        </h1>
        <span className='flex flex-wrap items-center gap-2'>
          {phone ? null : <RoleViewToggle />}
          <Button
            className='h-9 pointer-coarse:min-h-11 max-md:absolute max-md:top-4 max-md:right-4'
            aria-label={word('add')}
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden />
            <span className='max-md:hidden'>{word('add')}</span>
          </Button>
        </span>
      </header>
      {phone ? (
        <label className='relative block'>
          <Search
            aria-hidden
            className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground'
          />
          <Input
            className='h-11 pl-9'
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={word('search')}
            aria-label={word('search')}
          />
        </label>
      ) : null}
      <ul className='grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(18.5rem,1fr))]'>
        {shown.map((role) => (
          <li key={role.key}>
            <Link
              to={`?role=${encodeURIComponent(role.key)}`}
              className={cn(
                'flex h-full flex-col gap-3 rounded-xl border p-4 md:gap-2.5 md:p-3',
                role.unrestricted ? 'bg-muted/40' : 'bg-card',
              )}
            >
              <span className='flex items-center gap-3 md:gap-2.5'>
                <IconTile
                  icon={look(role)[0]}
                  tone={look(role)[1]}
                  size={phone ? 48 : 32}
                />
                <span className='min-w-0 flex-1'>
                  <span className='block text-16 leading-tight font-semibold md:text-14'>
                    {title(role.title, role.key)}
                  </span>
                  <span className='text-13 text-muted-foreground md:text-12'>
                    {word('people', { count: role.recipientCount })}
                  </span>
                </span>
                {phone ? null : (
                  <Faces
                    holders={holders.get(role.key)}
                    total={role.recipientCount}
                  />
                )}
              </span>
              {phone ? (
                <LevelChips
                  columns={columns}
                  barsOf={(column) => barsOf(role, column)}
                />
              ) : (
                <RoleBars
                  columns={columns}
                  barsOf={(column) => barsOf(role, column)}
                />
              )}
              <span className='mt-auto flex justify-between gap-2 border-t pt-2 text-12 max-md:hidden'>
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
      <ul className='flex flex-wrap gap-x-6 gap-y-2 text-12 text-muted-foreground max-md:hidden'>
        {([3, 2, 1, 0] as const).map((level) => (
          <li key={level} className='flex items-center gap-2'>
            <span aria-hidden className='flex w-6 flex-col gap-0.5'>
              {[3, 2, 1].map((step) => (
                <span
                  key={step}
                  className={cn(
                    'h-1 rounded-sm',
                    step <= level ? 'bg-muted-foreground' : 'bg-border',
                  )}
                />
              ))}
            </span>
            {word(`legendLevel.${level}`)}
          </li>
        ))}
      </ul>
      {adding ? (
        <AddRoleDialog
          roles={list.filter(
            (role) => !role.unrestricted && role.key !== 'member',
          )}
          look={look}
          bars={(role) => (
            <RoleBars
              small
              columns={columns}
              barsOf={(column) => barsOf(role, column)}
            />
          )}
          onClose={() => {
            setAdding(false);
            if (!params.has('add')) return;
            const query = new URLSearchParams(params);
            query.delete('add');
            setParams(query, { replace: true });
          }}
        />
      ) : null}
    </div>
  );
}
