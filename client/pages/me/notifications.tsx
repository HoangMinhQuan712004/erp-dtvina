import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Bell,
  BellRing,
  Calculator,
  ClipboardList,
  Factory,
  FileSpreadsheet,
  Inbox,
  Layers,
  ListTodo,
  Mail,
  MessageSquare,
  Settings,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { toneOf } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { cn } from 'cn';

import {
  NotificationMatrix,
  type MatrixChange,
  type MatrixGroup,
} from './notification-matrix.js';
import {
  approx,
  channelSummary,
  changesFor,
  currentMode,
  noisiest,
  perDayNow,
  type ChannelKey,
  type Kind,
  type KindFigure,
  type Mode,
  type Text,
} from './notification-model.js';
import { NotificationPlaces } from './notification-places.js';
import {
  ScopeChip,
  SectionTitle,
  Suggestion,
  TitleWithScope,
} from './parts.js';
import { useFigure } from './use-figure.js';
import { usePushDevices } from './use-push-devices.js';

/**
 * Personal settings › Thông báo (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md, "Thông báo"). It replaces the notification
 * plugin's preferences page at the same route. The plugin's list only holds kinds registered with its own channel
 * policies, which the application's kinds are not (they go through `NotificationSettingsService`), so the page reads
 * and saves `/api/notificationSettings/mine`: each kind with the channels the administrator lets through and the
 * person's own switch on each.
 *
 * What a person does here: choose how much reaches the phone and email (four ways of receiving, each with a forecast of
 * notices a day from their own last 30 days), see which group sends what, and open the full table of kinds only when
 * they want one kind different. The Inbox always keeps every kind. One suggestion at most, chosen by the machine: the
 * kind that pushed most and was opened least, or, for a person with no push browser yet, turning it on here.
 */

interface Stats {
  readonly kinds: readonly KindFigure[];
  readonly forecast: {
    readonly perDay: Readonly<Record<Exclude<Mode, 'custom'>, number>>;
    readonly basis: 'own' | 'peers' | 'none';
  };
}

export default function NotificationPreferencesPage(): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const email = (session?.user as { email?: string } | undefined)?.email;
  const [kinds, setKinds] = useState<readonly Kind[]>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [matrix, setMatrix] = useState<string | true>();
  const stats = useFigure<Stats>('me/notificationStats');
  const push = usePushDevices();

  useEffect(() => {
    let active = true;
    client
      .request<{ data: Kind[] }>({ path: 'notificationSettings/mine' })
      .then(
        (reply) => {
          if (active) setKinds(reply.data);
        },
        () => {
          if (active) setFailed(true);
        },
      );
    return () => {
      active = false;
    };
  }, [client]);

  const text = useCallback(
    (value: Text): string =>
      typeof value === 'string'
        ? value
        : t(value.key, {
            ns: value.ns,
            defaultValue: value.defaultValue ?? value.key,
          }),
    [t],
  );

  const apply = useCallback(
    async (
      changes: readonly MatrixChange[],
    ): Promise<{ readonly ok: boolean }> => {
      setSaving(true);
      let ok = true;
      try {
        // A few at a time: each is one small write, and a tap on a mode may change dozens.
        for (let at = 0; at < changes.length; at += 4)
          await Promise.all(
            changes.slice(at, at + 4).map(async (change) => {
              try {
                const reply = await client.request<{ data: Kind }>({
                  path: `notificationSettings/mine/${encodeURIComponent(change.kind)}/channels/${change.channel}`,
                  method: 'PUT',
                  json: { enabled: change.enabled },
                });
                setKinds((now) =>
                  now?.map((item) =>
                    item.id === change.kind ? reply.data : item,
                  ),
                );
              } catch {
                ok = false;
              }
            }),
          );
      } finally {
        setSaving(false);
      }
      if (!ok)
        toaster.show({
          type: 'error',
          title: t('personal.notifications.saveFailed'),
        });
      return { ok };
    },
    [client, toaster, t],
  );

  const figures = stats.data?.kinds ?? null;
  const mode = useMemo<Mode | undefined>(
    () => (kinds ? currentMode(kinds) : undefined),
    [kinds],
  );
  const noisy = useMemo(
    () => (kinds && figures ? noisiest(kinds, figures) : null),
    [kinds, figures],
  );

  if (failed)
    return (
      <PageContainer>
        <PageHeader title={t('personal.notifications.title')} />
        <EmptyState
          icon={Bell}
          tone='slate'
          title={t('personal.notifications.loadFailed')}
        />
      </PageContainer>
    );
  if (!kinds || mode === undefined) return <Loading />;

  const groups: MatrixGroup[] = [
    ...new Set(kinds.map((kind) => text(kind.category))),
  ].map((label) => ({
    key: label,
    label,
    kinds: kinds.filter((kind) => text(kind.category) === label),
  }));
  const forecast = stats.data?.forecast;
  // A forecast of nothing says nothing: with no history to judge by, no number is shown for a mode.
  const showForecast =
    forecast !== undefined &&
    forecast.basis !== 'none' &&
    forecast.perDay.everything > 0;

  // The one suggestion: quiet the noisiest kind; with nothing noisy, a person with no push browser is offered this one.
  const noPush =
    push.devices !== undefined &&
    push.devices.length === 0 &&
    push.blocked === null &&
    kinds.some((kind) => kind.channels.push);
  const suggestion = noisy
    ? ({ type: 'quiet', noisy } as const)
    : noPush
      ? ({ type: 'enable' } as const)
      : null;

  const chooseMode = async (next: Mode): Promise<void> => {
    if (next === 'custom') {
      setMatrix(true);
      return;
    }
    const result = await apply(changesFor(next, kinds));
    if (result.ok)
      toaster.show({
        type: 'success',
        title: t('personal.me.notify.modeSaved', {
          mode: t(`personal.me.notify.mode.${next}.name`),
        }),
      });
  };

  return (
    <PageContainer>
      <PageHeader
        title={
          <TitleWithScope
            title={t('personal.notifications.title')}
            scope={
              <ScopeChip
                rule={t('personal.me.notify.scopeRule')}
                admin={{
                  path: '/settings/notifications',
                  label: t('personal.me.notify.scopeAdmin'),
                }}
              />
            }
          />
        }
        description={t('personal.me.notify.lead')}
      />
      {suggestion?.type === 'quiet' ? (
        <Suggestion
          id={`notify.quiet.${suggestion.noisy.kind.id}`}
          headline={t('personal.me.notify.quietHeadline', {
            kind: text(suggestion.noisy.kind.name),
            sent: suggestion.noisy.sent,
            opened: suggestion.noisy.opened,
          })}
          effect={t('personal.me.notify.quietEffect', {
            n: approx(suggestion.noisy.after),
          })}
          primary={{
            label: t('personal.me.notify.quietDo'),
            busy: saving,
            onClick: () => void apply(suggestion.noisy.changes),
          }}
        />
      ) : suggestion?.type === 'enable' ? (
        <Suggestion
          id='notify.enablePush'
          headline={t('personal.me.notify.enableHeadline')}
          effect={t('personal.me.notify.enableEffect')}
          primary={{
            label: t('personal.push.enable'),
            busy: push.busy,
            onClick: () => void push.subscribe(),
          }}
        />
      ) : null}
      <div className='grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]'>
        <div className='flex min-w-0 flex-col gap-6'>
          <section
            aria-label={t('personal.me.notify.modes')}
            className='flex flex-col gap-2'
          >
            <SectionTitle
              aside={
                showForecast
                  ? t(
                      forecast.basis === 'own'
                        ? 'personal.me.notify.forecastOwn'
                        : 'personal.me.notify.forecastPeers',
                    )
                  : undefined
              }
            >
              {t('personal.me.notify.modes')}
            </SectionTitle>
            <div
              role='radiogroup'
              aria-label={t('personal.me.notify.modes')}
              className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'
            >
              {(['everything', 'mine', 'minimal', 'custom'] as const).map(
                (item) => {
                  const selected = mode === item;
                  const perDay =
                    showForecast && item !== 'custom'
                      ? forecast.perDay[item]
                      : undefined;
                  return (
                    <button
                      key={item}
                      type='button'
                      role='radio'
                      aria-checked={selected}
                      data-testid={`notify-mode-${item}`}
                      disabled={saving}
                      onClick={() => void chooseMode(item)}
                      className={cn(
                        'bg-card flex min-h-24 flex-col gap-1 rounded-lg border p-3 text-left transition-colors pointer-coarse:min-h-11',
                        selected
                          ? 'border-primary ring-primary/30 ring-2'
                          : 'hover:bg-muted/50',
                      )}
                    >
                      <span className='flex items-center gap-2'>
                        <span
                          aria-hidden
                          className={cn(
                            'flex size-4 shrink-0 items-center justify-center rounded-full border',
                            selected && 'border-primary',
                          )}
                        >
                          {selected ? (
                            <span className='bg-primary size-2 rounded-full' />
                          ) : null}
                        </span>
                        <span className='text-14 font-semibold'>
                          {t(`personal.me.notify.mode.${item}.name`)}
                        </span>
                      </span>
                      <span className='text-13'>
                        {perDay !== undefined ? (
                          <>
                            {t('personal.me.notify.aboutPrefix')}{' '}
                            <strong className='text-18'>
                              {approx(perDay)}
                            </strong>{' '}
                            {t('personal.me.notify.perDay')}
                          </>
                        ) : item === 'custom' ? (
                          t('personal.me.notify.byKind')
                        ) : null}
                      </span>
                      <span className='text-12 text-muted-foreground'>
                        {t(`personal.me.notify.mode.${item}.text`)}
                      </span>
                    </button>
                  );
                },
              )}
            </div>
            <p className='text-12 text-muted-foreground'>
              {t('personal.me.notify.inboxAlwaysFull')}
            </p>
          </section>
          <section
            aria-label={t('personal.me.notify.byGroup')}
            className='flex flex-col gap-2'
          >
            <SectionTitle>{t('personal.me.notify.byGroup')}</SectionTitle>
            {groups.length === 0 ? (
              <EmptyState
                icon={Bell}
                tone='blue'
                title={t('personal.notifications.empty')}
              />
            ) : (
              <ul className='bg-card overflow-hidden rounded-lg border'>
                {groups.map((group) => (
                  <GroupRow
                    key={group.key}
                    group={group}
                    figures={figures}
                    onOpen={() => setMatrix(group.key)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
        <NotificationPlaces push={push} email={email} />
      </div>
      <NotificationMatrix
        open={matrix !== undefined}
        onClose={() => setMatrix(undefined)}
        groups={groups}
        figures={figures}
        startGroup={typeof matrix === 'string' ? matrix : undefined}
        text={text}
        busy={saving}
        onSave={async (changes) => {
          const result = await apply(changes);
          if (result.ok) {
            toaster.show({
              type: 'success',
              title: t('personal.me.notify.matrixSaved'),
            });
            setMatrix(undefined);
          }
        }}
      />
    </PageContainer>
  );
}

const CHANNEL_ICON: Record<ChannelKey, typeof Inbox> = {
  inbox: Inbox,
  push: BellRing,
  email: Mail,
};

/**
 * Each group has its own picture, by the first word of its category's key: the server's `group` puts manufacturing with
 * work assignment and comments with hand-made assignments, which would draw two groups alike.
 */
const GROUP_ICONS: Readonly<Record<string, LucideIcon>> = {
  meNotices: UserRound,
  notificationSettings: UserRound,
  approval: ShieldCheck,
  assignment: ClipboardList,
  manufacturingShort: Factory,
  recordComments: MessageSquare,
  todo: ListTodo,
  submissionQueue: Layers,
  excel: FileSpreadsheet,
  systemStatus: Settings,
  accounting: Calculator,
};

function groupIcon(kind: Kind | undefined): LucideIcon {
  const category = kind?.category;
  if (!category || typeof category === 'string') return Bell;
  if (category.key.startsWith('notificationSettings.pushReminder'))
    return Settings;
  return GROUP_ICONS[category.key.split('.')[0] ?? ''] ?? Bell;
}

/** One group on a line: its name, how many kinds, the state of each channel, a forecast and the button to the table. */
function GroupRow({
  group,
  figures,
  onOpen,
}: {
  readonly group: MatrixGroup;
  readonly figures: readonly KindFigure[] | null;
  readonly onOpen: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const perDay = figures ? perDayNow(group.kinds, figures) : undefined;
  return (
    <li
      data-testid='notification-group'
      className='flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-3 py-3 last:border-b-0'
    >
      <IconTile
        icon={groupIcon(group.kinds[0])}
        tone={toneOf(group.label)}
        size={32}
      />
      <div className='flex min-w-0 flex-1 basis-56 flex-col gap-1.5'>
        <span className='text-14 flex flex-wrap items-baseline gap-x-2 font-semibold'>
          {group.label}
          <span className='text-12 text-muted-foreground font-normal'>
            {t('personal.notifications.kindCount', {
              count: group.kinds.length,
            })}
          </span>
        </span>
        <span className='flex flex-wrap gap-1.5'>
          {(['inbox', 'push', 'email'] as const).map((channel) => {
            const summary = channelSummary(group.kinds, channel);
            const off = summary.total === 0 || summary.on === 0;
            const partial = !off && summary.on < summary.total;
            return (
              <ToneChip
                key={channel}
                tone={off ? 'slate' : partial ? 'amber' : 'blue'}
                icon={CHANNEL_ICON[channel]}
                className={off ? 'line-through' : undefined}
              >
                {t(`personal.me.notify.chip.${channel}`)}
                {partial ? ` ${summary.on}/${summary.total}` : ''}
              </ToneChip>
            );
          })}
        </span>
      </div>
      {perDay !== undefined ? (
        <span className='text-13 text-muted-foreground'>
          {t('personal.me.notify.aboutPrefix')}{' '}
          <strong className='text-foreground'>{approx(perDay)}</strong>
          {t('personal.me.notify.perDaySlash')}
        </span>
      ) : null}
      <Button
        variant='outline'
        size='sm'
        className='pointer-coarse:min-h-11'
        onClick={onOpen}
      >
        {t('personal.me.notify.editKinds')}
      </Button>
    </li>
  );
}
