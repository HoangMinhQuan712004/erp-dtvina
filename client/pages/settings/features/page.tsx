/**
 * System settings → Phân hệ và tính năng (docs/design/mockups/tat-phan-he.html): one card for each subsystem with the
 * small items inside it, each with its switch; "Nhật ký" lists who switched what. A save takes effect for everyone at
 * once: what this browser holds of the menus, the permissions and remembered answers is read again.
 */
import { useApiClient } from '@nocobase/app-client';
import {
  useAuthorizationClient,
  useCan,
} from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheck, Coins, Info, Link2, Lock } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { ScrollTabs } from '#components/scroll-tabs';
import { Switch } from '#components/ui/switch';
import { Tabs, TabsContent } from '#components/ui/tabs';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useFeatures } from '#lib/features';
import { moduleByKey, type ModuleKey } from '#lib/module-map';
import { forgetAnswers } from '#lib/remembered-answers';

import type { AuditEvent } from '../audit/model.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import {
  BlockedDialog,
  ItemGroupDialog,
  TurnOffDialog,
  TurnOnDialog,
  type SaveFailure,
} from './dialogs.js';
import {
  refusalOf,
  SETTINGS_PATH,
  titleKey,
  TONES_OF,
  turnOffBody,
  turnOnBody,
  type Blocker,
  type FeatureItem,
  type FeatureView,
  type SaveBody,
  type FeatureKey,
} from './model.js';
import { useDocumentsText } from './documents-text.js';

const LOG_PATH = 'audit/events?objectType=features&pageSize=50';

type Asking =
  | { readonly kind: 'off' | 'on' | 'itemGroup'; readonly key: FeatureKey }
  | {
      readonly kind: 'blocked';
      readonly key: FeatureKey;
      /** What a refused save named; the screen's own list otherwise. */
      readonly blockers?: readonly Blocker[];
    };

/** Blockers the item group's own dialog answers (it asks for the default group). */
const blocking = (blockers: readonly Blocker[]): readonly Blocker[] =>
  blockers.filter((blocker) => blocker.code !== 'NO_DEFAULT_ITEM_GROUP');

export default function FeaturesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const authorization = useAuthorizationClient();
  const features = useFeatures();
  const mayChange = useCan({
    resource: { type: 'settings', id: 'erp.features' },
    action: 'update',
  }).can;
  const readsLog = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;
  const read = useListData<{ data: FeatureView }>(SETTINGS_PATH);
  const log = useListData<{ data: readonly AuditEvent[] }>(LOG_PATH, {
    active: readsLog,
  });
  const view = read.data?.data;
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'log' && readsLog ? 'log' : 'switches';
  const [asking, setAsking] = useState<Asking>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<SaveFailure>();
  const title = t('features.page.title');

  const byKey = (key: FeatureKey): FeatureItem | undefined =>
    view?.items.find((item) => item.key === key);
  const close = (): void => {
    setAsking(undefined);
    setFailure(undefined);
  };
  const reload = (): void => {
    close();
    void read.reload();
  };
  const save = async (body: SaveBody, key: FeatureKey): Promise<void> => {
    setBusy(true);
    setFailure(undefined);
    try {
      const answer = await api.request<{ data: FeatureView }>({
        path: SETTINGS_PATH,
        method: 'PUT',
        json: body,
      });
      read.replaceData(answer);
      // Menus, routes, permissions and remembered lists of this browser follow the new answer.
      authorization.invalidate();
      forgetAnswers();
      await features.reload();
      if (readsLog) void log.reload();
      close();
    } catch (error) {
      const refusal = refusalOf(error);
      if (refusal.reason === 'FEATURE_BLOCKED')
        setAsking({ kind: 'blocked', key, blockers: refusal.blockers });
      else
        setFailure({
          kind: refusal.reason === 'FEATURES_STALE' ? 'stale' : 'other',
        });
    } finally {
      setBusy(false);
    }
  };

  /** A switch was pressed: what has to be asked before the save. */
  const ask = (item: FeatureItem): void => {
    if (!view) return;
    setFailure(undefined);
    if (item.enabled) {
      const found = blocking(item.blockers);
      if (found.length) setAsking({ kind: 'blocked', key: item.key });
      else
        setAsking({
          kind: item.key === 'itemGroup' ? 'itemGroup' : 'off',
          key: item.key,
        });
      return;
    }
    // Off because of what it needs: that is what is switched back on, and this comes back with it.
    const needed = item.needs.find((key) => byKey(key)?.enabled === false);
    const target =
      item.offBecause === 'requirement' && needed ? byKey(needed)! : item;
    if (target.turnsBackOnWith.length || (target.stockVouchersPosted ?? 0) > 0)
      setAsking({ kind: 'on', key: target.key });
    else void save(turnOnBody(view, target.key, []), target.key);
  };

  /** "Kiểm tra lại": the screen is read again, and the question follows when nothing blocks any more. */
  const check = async (key: FeatureKey): Promise<void> => {
    setBusy(true);
    try {
      const fresh = await api.request<{ data: FeatureView }>({
        path: SETTINGS_PATH,
      });
      read.replaceData(fresh);
      const found = blocking(
        fresh.data.items.find((item) => item.key === key)?.blockers ?? [],
      );
      setAsking(
        found.length
          ? { kind: 'blocked', key }
          : { kind: key === 'itemGroup' ? 'itemGroup' : 'off', key },
      );
    } catch {
      setFailure({ kind: 'other' });
    } finally {
      setBusy(false);
    }
  };

  const asked = asking ? byKey(asking.key) : undefined;
  const common =
    asked && view
      ? {
          item: asked,
          view,
          busy,
          failure,
          onClose: close,
          onReload: reload,
        }
      : undefined;

  const count = log.data?.data.length;
  return (
    <SettingsModulePage
      layout='form'
      ownPage
      title={title}
      description={view ? <Summary view={view} /> : undefined}
    >
      {!view ? (
        read.error ? (
          <SettingsError error={read.error} retry={() => void read.reload()} />
        ) : (
          <SettingsLoading />
        )
      ) : (
        <Tabs
          value={tab}
          onValueChange={(next) =>
            setParams(next === 'log' ? { tab: 'log' } : {}, { replace: true })
          }
          className='gap-4'
        >
          <ScrollTabs
            value={tab}
            label={title}
            tabs={[
              { value: 'switches', label: t('features.page.tabs.switches') },
              ...(readsLog
                ? [
                    {
                      value: 'log',
                      label: t('features.page.tabs.log'),
                      ...(count !== undefined
                        ? { count: count >= 50 ? '50+' : count }
                        : {}),
                    },
                  ]
                : []),
            ]}
          />
          <TabsContent value='switches' className='flex flex-col gap-3'>
            {!mayChange ? (
              <p className='flex items-center gap-2 rounded-lg border bg-muted px-3 py-2 text-13'>
                <Lock aria-hidden className='size-4 shrink-0' />
                {t('features.page.viewOnly')}
              </p>
            ) : null}
            {/* What the project was set up without is not there at all (owner, 2026-12-16): not a locked row. */}
            <div className='divide-y rounded-xl border bg-card'>
              {view.items
                .filter(
                  (item) => item.kind === 'subsystem' && !item.lockedByCeiling,
                )
                .map((item) => (
                  <Row
                    key={item.key}
                    item={item}
                    view={view}
                    mayChange={mayChange}
                    busy={busy}
                    onSwitch={ask}
                  />
                ))}
              {/* A small item of no one subsystem (foreign currencies): a line of its own, whatever is off. */}
              {view.items
                .filter(
                  (item) =>
                    item.kind === 'item' &&
                    !item.parent &&
                    !item.lockedByCeiling,
                )
                .map((item) => (
                  <section
                    key={item.key}
                    aria-label={t(titleKey(item.key))}
                    data-slot={`feature-${item.key}`}
                    className='grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 lg:grid-cols-[auto_minmax(0,1fr)_14rem_8rem]'
                  >
                    <IconTile
                      icon={Coins}
                      tone={TONES_OF[item.key]}
                      size={32}
                      className={item.enabled ? undefined : 'opacity-60'}
                    />
                    <div className='min-w-0'>
                      <h2 className='text-sm font-semibold'>
                        {t(titleKey(item.key))}
                      </h2>
                      <p className='text-13 text-muted-foreground'>
                        {t(`features.parts.${item.key}`)}
                      </p>
                    </div>
                    <span className='max-lg:hidden' />
                    <Control
                      item={item}
                      name={t(titleKey(item.key))}
                      mayChange={mayChange}
                      busy={busy}
                      onSwitch={ask}
                    />
                  </section>
                ))}
            </div>
          </TabsContent>
          {readsLog ? (
            <TabsContent value='log'>
              <Log
                rows={log.data?.data}
                error={log.error}
                retry={() => void log.reload()}
                language={i18n.language}
              />
            </TabsContent>
          ) : null}
        </Tabs>
      )}
      {asking?.kind === 'off' && common ? (
        <TurnOffDialog
          {...common}
          onConfirm={() =>
            void save(turnOffBody(common.view, asking.key), asking.key)
          }
        />
      ) : null}
      {asking?.kind === 'itemGroup' && common ? (
        <ItemGroupDialog
          {...common}
          onConfirm={(group) =>
            void save(turnOffBody(common.view, asking.key, group), asking.key)
          }
        />
      ) : null}
      {asking?.kind === 'on' && common ? (
        <TurnOnDialog
          {...common}
          onConfirm={(alsoEnable) =>
            void save(
              turnOnBody(common.view, asking.key, alsoEnable),
              asking.key,
            )
          }
        />
      ) : null}
      {asking?.kind === 'blocked' && asked ? (
        <BlockedDialog
          item={asked}
          blockers={asking.blockers ?? asked.blockers}
          busy={busy}
          onClose={close}
          onCheck={() => void check(asking.key)}
        />
      ) : null}
    </SettingsModulePage>
  );
}

/** The sentence under the title: what is in use and what is off. */
function Summary({ view }: { readonly view: FeatureView }): ReactElement {
  const { t, i18n } = useTranslation();
  const list = new Intl.ListFormat(i18n.language, {
    style: 'long',
    type: 'conjunction',
  });
  const own = view.items.filter((item) => !item.lockedByCeiling);
  const subsystems = own.filter((item) => item.kind === 'subsystem');
  const locked = view.items.some((item) => item.lockedByCeiling);
  const off = subsystems.filter((item) => !item.enabled);
  const items = own.filter((item) => item.kind === 'item' && !item.enabled);
  const names = (of: readonly FeatureItem[]): string =>
    list.format(of.map((item) => t(titleKey(item.key))));
  const quiet = off.length === 0 && items.length === 0;
  const text = off.length
    ? t('features.page.summary.only', {
        on: names(subsystems.filter((item) => item.enabled)),
        off: names(off),
      })
    : items.length
      ? t('features.page.summary.items', {
          count: subsystems.length,
          items: names(items),
        })
      : t(
          locked ? 'features.page.summary.allOwn' : 'features.page.summary.all',
          { count: subsystems.length },
        );
  const Icon = quiet ? CircleCheck : Info;
  return (
    <span className='flex items-center gap-2 text-foreground'>
      <Icon
        aria-hidden
        className={cn(
          'size-4 shrink-0',
          quiet ? 'text-(--status-success)' : 'text-muted-foreground',
        )}
      />
      {text}
    </span>
  );
}

/** "Đang dùng" and the switch; the word alone for whoever may only look. */
function Control({
  item,
  name,
  mayChange,
  busy,
  onSwitch,
}: {
  readonly item: FeatureItem;
  readonly name: string;
  readonly mayChange: boolean;
  readonly busy: boolean;
  readonly onSwitch: (item: FeatureItem) => void;
}): ReactElement {
  const { t } = useTranslation();
  const word = t(item.enabled ? 'features.page.on' : 'features.page.off');
  if (!mayChange)
    return (
      <span className='text-right text-13 text-muted-foreground'>{word}</span>
    );
  return (
    <span className='flex min-h-8 items-center justify-end gap-2 pointer-coarse:min-h-11'>
      <span className='text-13 text-muted-foreground max-sm:sr-only'>
        {word}
      </span>
      <Switch
        aria-label={name}
        checked={item.enabled}
        disabled={busy}
        onCheckedChange={() => onSwitch(item)}
      />
    </span>
  );
}

/** One subsystem as a line of the list; its small items follow it, indented under its name. */
/**
 * The words that list what a subsystem holds. Tài sản names depreciation only while Kế toán is on, and repairs and upkeep only while
 * their switch is on: a project that left them out is not shown a word of them.
 */
function partsKey(key: string, view: FeatureView): string {
  if (key !== 'fixedAssets') return key;
  const on = (name: string): boolean =>
    view.items.find((one) => one.key === name)?.enabled ?? true;
  if (on('accounting')) return key;
  return on('assetMaintenance') ? 'fixedAssetsNoBooks' : 'fixedAssetsPlain';
}

function Row({
  item,
  view,
  mayChange,
  busy,
  onSwitch,
}: {
  readonly item: FeatureItem;
  readonly view: FeatureView;
  readonly mayChange: boolean;
  readonly busy: boolean;
  readonly onSwitch: (item: FeatureItem) => void;
}): ReactElement {
  const { t } = useTranslation();
  const documents = useDocumentsText();
  const module = moduleByKey(item.key as ModuleKey);
  const name = t(titleKey(item.key));
  const items = view.items.filter(
    (part) => part.parent === item.key && !part.lockedByCeiling,
  );
  const needs = item.needs.map((key) => t(titleKey(key))).join(', ');
  const followed = !item.enabled && item.offBecause === 'requirement';
  const description =
    !item.enabled && item.key === 'accounting'
      ? t('features.page.accountingOff')
      : t(`features.parts.${partsKey(item.key, view)}`);
  return (
    <section aria-label={name} data-slot={`feature-${item.key}`}>
      <div className='grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2 lg:grid-cols-[auto_minmax(0,1fr)_14rem_8rem]'>
        <IconTile
          icon={module.icon}
          tone={TONES_OF[item.key]}
          size={32}
          className={item.enabled ? undefined : 'opacity-60'}
        />
        <div className='min-w-0'>
          <div className='flex flex-wrap items-baseline gap-x-3'>
            <h2 className='text-sm font-semibold'>{name}</h2>
            {needs ? (
              <span className='inline-flex items-center gap-1 text-12 text-muted-foreground'>
                <Link2 aria-hidden className='size-3' />
                {t(
                  followed ? 'features.page.followed' : 'features.page.needs',
                  { names: needs },
                )}
              </span>
            ) : null}
          </div>
          <p className='text-13 text-muted-foreground'>{description}</p>
        </div>
        <div className='order-last col-span-2 col-start-2 text-13 lg:order-none lg:col-span-1 lg:col-start-auto'>
          {item.documents ? (
            <span className='flex flex-wrap items-baseline gap-x-2'>
              <span className='font-medium tabular-nums'>
                {documents(item)}
              </span>
              {item.documents.lastAt ? (
                <span className='text-12 text-muted-foreground'>
                  {latestText(item.documents.lastAt, t)}
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
        <Control
          item={item}
          name={name}
          mayChange={mayChange}
          busy={busy}
          onSwitch={onSwitch}
        />
      </div>
      {items.length && item.enabled ? (
        <ul
          aria-label={t('features.page.itemsIn', { name })}
          className='ml-[3.75rem] divide-y border-t'
        >
          {items.map((part) => (
            <li
              key={part.key}
              className='grid grid-cols-[minmax(0,1fr)_auto] min-h-9 items-center gap-x-3 py-1 pr-4'
            >
              <span className='flex min-w-0 flex-wrap items-baseline gap-x-3'>
                <span className='text-13 font-medium'>
                  {t(titleKey(part.key))}
                </span>
                <ItemLine part={part} />
              </span>
              <Control
                item={part}
                name={t(titleKey(part.key))}
                mayChange={mayChange}
                busy={busy}
                onSwitch={onSwitch}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** A small item's own figure, or where new records go while it is off. */
function ItemLine({
  part,
}: {
  readonly part: FeatureItem;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const figures = part.itemGroups;
  if (!figures) return null;
  const num = (value: number): string =>
    new Intl.NumberFormat(i18n.language).format(value);
  return (
    <span className='text-12 text-muted-foreground'>
      {part.enabled
        ? t('features.page.groups', {
            groups: num(figures.groups),
            items: num(figures.items),
          })
        : figures.defaultGroup
          ? t('features.page.groupsOff', { name: figures.defaultGroup.name })
          : null}
    </span>
  );
}

const DAY = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function latestText(
  at: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const day = DAY(new Date(at));
  const now = new Date();
  if (day === DAY(now)) return t('features.page.latest.today');
  now.setDate(now.getDate() - 1);
  if (day === DAY(now)) return t('features.page.latest.yesterday');
  return t('features.page.latest.day', { day: dayText(day) });
}

/** The keys of a saved list, as an audit row holds them. */
const listOf = (value: unknown): FeatureKey[] =>
  Array.isArray(value) ? (value as FeatureKey[]) : [];

function Log({
  rows,
  error,
  retry,
  language,
}: {
  readonly rows: readonly AuditEvent[] | undefined;
  readonly error: unknown;
  readonly retry: () => void;
  readonly language: string;
}): ReactElement {
  const { t } = useTranslation();
  if (!rows)
    return error ? (
      <SettingsError error={error} retry={retry} />
    ) : (
      <SettingsLoading />
    );
  if (!rows.length)
    return (
      <p className='text-13 text-muted-foreground'>{t('features.log.empty')}</p>
    );
  const when = new Intl.DateTimeFormat(language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const list = new Intl.ListFormat(language, {
    style: 'long',
    type: 'conjunction',
  });
  const sentence = (row: AuditEvent): string => {
    const change = (
      row.changes as {
        fields?: { disabled?: { from?: unknown; to?: unknown } };
      } | null
    )?.fields?.disabled;
    const from = listOf(change?.from);
    const to = listOf(change?.to);
    const names = (keys: readonly FeatureKey[]): string =>
      list.format(keys.map((key) => t(titleKey(key))));
    const off = to.filter((key) => !from.includes(key));
    const on = from.filter((key) => !to.includes(key));
    return [
      off.length ? t('features.log.off', { names: names(off) }) : '',
      on.length ? t('features.log.on', { names: names(on) }) : '',
    ]
      .filter(Boolean)
      .join('; ');
  };
  return (
    <ul className='divide-y rounded-xl border bg-card' data-slot='feature-log'>
      {rows.map((row) => (
        <li
          key={row.id}
          className='grid gap-x-4 gap-y-0.5 px-4 py-2.5 text-13 md:grid-cols-[11rem_12rem_minmax(0,1fr)]'
        >
          <span className='text-muted-foreground tabular-nums'>
            {when.format(new Date(row.occurredAt))}
          </span>
          <span>{row.actorName ?? row.actorAccount ?? ''}</span>
          <span>{sentence(row)}</span>
        </li>
      ))}
    </ul>
  );
}
