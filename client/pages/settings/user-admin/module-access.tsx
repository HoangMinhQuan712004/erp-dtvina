/**
 * "Làm được gì" of one person (mock `mo-ho-so`, `fullEntry` off): each subsystem at the highest level any of the
 * person's roles gives it, saying which role, then "Thử một phiếu". The full tab (roles of the person, rights by
 * document type) opens below on demand.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { TabBody } from '#components/list-detail';
import { Button } from '#components/ui/button';

import { useSettingsData } from '../hooks.js';
import { rolePath, useCatalog, useTitle } from '../permissions/data.js';
import { COLUMN_LOOK } from '../permissions/role-page/look.js';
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
  'collect',
  'pay',
] as const;
const LEVELS = ['none', 'view', 'work', 'manage'] as const;
type Level = (typeof LEVELS)[number];

/** Which subsystem the record that makes a task belongs to. */
const SOURCE_SUBSYSTEM: Readonly<Record<string, string>> = {
  quotation: 'sales',
  salesOrder: 'sales',
  materialRequest: 'purchasing',
  purchaseOrder: 'purchasing',
  workOrder: 'manufacturing',
};
/** The tasks whose record has words of its own ("đơn bán cần giao"). */
const NEEDS = ['deliveryNote', 'purchaseReceipt', 'manufactureTransfer'];

interface Modules {
  readonly modules: readonly {
    readonly type: string;
    readonly source: string;
    readonly title: string;
    readonly receiver: { readonly roleKey: string } | null;
  }[];
}

interface RoleLevels {
  readonly levels?: {
    readonly prices: { readonly sell: boolean; readonly buy: boolean };
    readonly subsystems: Readonly<
      Record<
        string,
        | {
            readonly level: Level | 'custom';
            readonly base: Level;
            /** Money: which of collecting and paying, and each level when they differ. */
            readonly sides?: readonly string[];
            readonly sideLevels?: Partial<Record<string, Level>>;
          }
        | undefined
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
  // Work comes to a role, and whoever holds it opens the record it came from.
  const receivers = useSettingsData<{ data: Modules }>('work/receivers', {
    active: canRead,
  });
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
      // Collecting and paying are two sides of one entry, the money.
      const side = subsystem === 'collect' || subsystem === 'pay';
      const held = detail.levels?.subsystems[side ? 'money' : subsystem];
      if (!held) continue;
      const at = side
        ? held.sides?.includes(subsystem)
          ? (held.sideLevels?.[subsystem] ?? held.base)
          : 'none'
        : held.level === 'custom'
          ? held.base
          : held.level;
      const rank = LEVELS.indexOf(at);
      if (rank < 1 || rank < LEVELS.indexOf(level)) continue;
      if (at !== level) from = [];
      level = at;
      own = own || held.level === 'custom';
      from.push(roleTitle(key));
    }
    const work = (receivers.data?.data.modules ?? []).filter(
      (module) =>
        SOURCE_SUBSYSTEM[module.source] === subsystem &&
        person?.roles.some((role) => role.key === module.receiver?.roleKey),
    );
    return { subsystem, level, own, from, work };
  });
  const text = (key: string) => String(t(key, { defaultValue: key }));
  const need = (module: Modules['modules'][number]): string => {
    if (NEEDS.includes(module.type)) return word(`need.${module.type}`);
    const source = catalog.data?.data.types.find(
      (type) => type.key === module.source,
    )?.title;
    return word('need.other', {
      record: text(source ?? module.source).toLocaleLowerCase(),
    });
  };
  const sees = (side: 'sell' | 'buy'): boolean =>
    Boolean(person?.unrestricted) ||
    [...(details?.values() ?? [])].some(
      (detail) => detail.levels?.prices[side],
    );

  return (
    <TabBody className='flex flex-col gap-4'>
      {!details ? (
        <p className='text-sm text-muted-foreground'>{word('reading')}</p>
      ) : !person?.unrestricted && rows.every((row) => row.level === 'none') ? (
        // Six identical "Không" rows say one thing.
        <p className='text-sm'>{word('nothing')}</p>
      ) : (
        <ul className='divide-y'>
          {rows.map((row) => (
            <li
              key={row.subsystem}
              className='flex items-start justify-between gap-3 py-3 first:pt-0'
            >
              <IconTile
                icon={COLUMN_LOOK[row.subsystem].icon}
                tone={COLUMN_LOOK[row.subsystem].tone}
                size={32}
              />
              <div className='min-w-0 flex-1'>
                <p className='text-sm font-semibold'>
                  {word(`subsystem.${row.subsystem}`)}
                </p>
                {/* A subsystem they neither enter nor get work from says only "Không vào", on its badge. */}
                {row.level === 'none' && !row.work.length ? null : (
                  <p className='text-sm'>
                    {row.level === 'none'
                      ? word('opens', { what: row.work.map(need).join(', ') })
                      : word(`hint.${row.level}`)}
                    {(row.subsystem === 'sales' && !sees('sell')) ||
                    (row.subsystem === 'purchasing' && !sees('buy'))
                      ? `, ${word('noPrice')}`
                      : ''}
                  </p>
                )}
                {person?.unrestricted ? (
                  <p className='text-xs text-muted-foreground'>
                    {word('everything')}
                  </p>
                ) : (
                  <>
                    {row.from.length ? (
                      <p className='text-xs text-muted-foreground'>
                        {word('because', { roles: row.from.join(', ') })}
                      </p>
                    ) : null}
                    {row.work.map((module) => (
                      <p
                        key={module.type}
                        className='text-xs text-muted-foreground'
                      >
                        {word('becauseWork', {
                          work: NEEDS.includes(module.type)
                            ? word(`task.${module.type}`)
                            : text(module.title).toLocaleLowerCase(),
                          role: roleTitle(module.receiver!.roleKey),
                        })}
                      </p>
                    ))}
                  </>
                )}
              </div>
              <span
                className={cn(
                  'shrink-0 rounded-md px-2.5 py-1 text-xs font-semibold',
                  TONE[row.level],
                )}
              >
                {word(row.level === 'none' ? 'notIn' : `level.${row.level}`)}
                {row.own ? ` (${word('level.custom')})` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      <DocumentCheckForm
        compact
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
