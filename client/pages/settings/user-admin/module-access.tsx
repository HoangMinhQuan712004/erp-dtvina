/**
 * "Làm được gì" of one person (mock `mo-ho-so`, `fullEntry` off): each subsystem at the highest level any of the
 * person's roles gives it, saying which role, then "Thử một phiếu". The full tab (roles of the person, rights by
 * document type) opens below on demand.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { TabBody } from '#components/list-detail';
import { Button } from '#components/ui/button';

import { useSettingsData } from '../hooks.js';
import { rolePath, useCatalog, useTitle } from '../permissions/data.js';
import {
  AccessPanel,
  DocumentCheckForm,
} from '../permissions/person-access.js';
import type { Effective } from './effective-access.js';
import type { ErpUser } from './model.js';

const SUBSYSTEMS = [
  'sales',
  'purchasing',
  'stock',
  'manufacturing',
  'assets',
  'money',
] as const;
const LEVELS = ['none', 'view', 'work', 'manage'] as const;
type Level = (typeof LEVELS)[number];

interface RoleLevels {
  readonly levels?: {
    readonly prices: { readonly sell: boolean; readonly buy: boolean };
    readonly subsystems: Readonly<
      Record<
        string,
        { readonly level: Level | 'custom'; readonly base: Level } | undefined
      >
    >;
  };
}

const TONE: Readonly<Record<Level, string>> = {
  none: 'text-muted-foreground',
  view: 'bg-success/10 text-success',
  work: 'bg-primary/10 text-primary',
  manage: 'bg-accent text-accent-foreground',
};

export function ModuleAccess({
  user,
  canRead,
  onSaved,
}: {
  readonly user: ErpUser;
  readonly canRead: boolean;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const title = useTitle();
  const catalog = useCatalog();
  const [full, setFull] = useState(false);
  const effective = useSettingsData<{ data: Effective }>(
    `erp/permissions/users/${encodeURIComponent(user.id)}/effective`,
    { active: canRead },
  );
  const person = effective.data?.data;
  const keys = (person?.roles ?? [])
    .filter((role) => !role.unrestricted)
    .map((role) => role.key)
    .join(',');
  const [details, setDetails] = useState<ReadonlyMap<string, RoleLevels>>();
  useEffect(() => {
    if (!person) return;
    const controller = new AbortController();
    void Promise.all(
      keys
        .split(',')
        .filter(Boolean)
        .map((key) =>
          api
            .request<{
              data: RoleLevels;
            }>({ path: rolePath(key), signal: controller.signal })
            .then((answer) => [key, answer.data] as const),
        ),
    )
      .then((found) => {
        if (!controller.signal.aborted) setDetails(new Map(found));
      })
      .catch(() => {
        // The levels cannot be read: the full view below still answers.
        if (!controller.signal.aborted) setFull(true);
      });
    return () => controller.abort();
  }, [api, keys, person]);

  if (!canRead || full)
    return <AccessPanel user={user} canRead={canRead} onSaved={onSaved} />;

  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.roleLevels.${key}`, values));
  const roleTitle = (key: string): string => {
    const role = person?.roles.find((item) => item.key === key);
    return role ? title(role.title, role.key) : key;
  };
  const rows = SUBSYSTEMS.map((subsystem) => {
    let level: Level = person?.unrestricted ? 'manage' : 'none';
    let own = false;
    let from: string[] = [];
    for (const [key, detail] of details ?? []) {
      const held = detail.levels?.subsystems[subsystem];
      if (!held) continue;
      const at = held.level === 'custom' ? held.base : held.level;
      const rank = LEVELS.indexOf(at);
      if (rank < 1 || rank < LEVELS.indexOf(level)) continue;
      if (at !== level) from = [];
      level = at;
      own = own || held.level === 'custom';
      from.push(roleTitle(key));
    }
    return { subsystem, level, own, from };
  });
  const sees = (side: 'sell' | 'buy'): boolean =>
    Boolean(person?.unrestricted) ||
    [...(details?.values() ?? [])].some(
      (detail) => detail.levels?.prices[side],
    );

  return (
    <TabBody className='flex flex-col gap-4'>
      {!details ? (
        <p className='text-sm text-muted-foreground'>{word('reading')}</p>
      ) : (
        <ul className='divide-y'>
          {rows.map((row) => (
            <li
              key={row.subsystem}
              className='flex items-start justify-between gap-3 py-3 first:pt-0'
            >
              <div className='min-w-0'>
                <p className='text-sm font-semibold'>
                  {word(`subsystem.${row.subsystem}`)}
                </p>
                <p className='text-sm'>
                  {word(`hint.${row.level}`)}
                  {(row.subsystem === 'sales' && !sees('sell')) ||
                  (row.subsystem === 'purchasing' && !sees('buy'))
                    ? `, ${word('noPrice')}`
                    : ''}
                </p>
                {person?.unrestricted ? (
                  <p className='text-xs text-muted-foreground'>
                    {word('everything')}
                  </p>
                ) : row.from.length ? (
                  <p className='text-xs text-muted-foreground'>
                    {word('because', { roles: row.from.join(', ') })}
                  </p>
                ) : null}
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold',
                  TONE[row.level],
                )}
              >
                {word(`level.${row.level}`)}
                {row.own ? ` (${word('level.custom')})` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      <DocumentCheckForm
        userId={user.id}
        rolesOf={(list) => list.map(roleTitle).join(', ')}
        typeTitle={(key) => {
          const value = catalog.data?.data.types.find(
            (type) => type.key === key,
          )?.title;
          return value ? t(value, { defaultValue: value }) : key;
        }}
      />
      <Button
        variant='outline'
        className='self-start'
        onClick={() => setFull(true)}
      >
        {word('byTypeAndRoles')}
      </Button>
    </TabBody>
  );
}
