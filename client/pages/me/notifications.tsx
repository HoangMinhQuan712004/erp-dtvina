import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Bell, Lock } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Switch } from '#components/ui/switch';

/**
 * Personal settings › Thông báo (docs/design/vong-2-ca-nhan.md). It replaces the notification plugin's preferences page
 * at the same route (`NOTIFICATION_ROUTE_IDS.preferences`). The plugin's list only holds kinds registered with its own
 * channel policies, which the application's kinds are not (they go through `NotificationSettingsService`), so this page
 * reads and saves `/api/notificationSettings/mine` instead: each kind with the channels the administrator lets
 * through, and the person's own switch on each.
 * The plugin page also drew the browser's push devices under the table; that block lives only on Thông báo trình
 * duyệt now, so a person finds it in one place. What a person does here: decide, for each kind of notice, where it
 * reaches them (in the app, in the browser, by email), and see where email goes.
 */

type ChannelKey = 'inbox' | 'push' | 'email';
const CHANNELS: readonly ChannelKey[] = ['inbox', 'push', 'email'];
type Text =
  | string
  | {
      readonly ns: string;
      readonly key: string;
      readonly defaultValue?: string;
    };
interface Kind {
  readonly id: string;
  readonly category: Text;
  readonly name: Text;
  readonly trigger: Text;
  readonly channels: Partial<
    Record<
      ChannelKey,
      { readonly required: boolean; readonly enabled: boolean }
    >
  >;
}

export default function NotificationPreferencesPage(): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const toaster = useToaster();
  const [kinds, setKinds] = useState<readonly Kind[]>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState<string>();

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

  const text = (value: Text): string =>
    typeof value === 'string'
      ? value
      : t(value.key, {
          ns: value.ns,
          defaultValue: value.defaultValue ?? value.key,
        });

  const toggle = (
    kind: string,
    channel: ChannelKey,
    enabled: boolean,
  ): void => {
    setSaving(`${kind}:${channel}`);
    client
      .request<{ data: Kind }>({
        path: `notificationSettings/mine/${encodeURIComponent(kind)}/channels/${channel}`,
        method: 'PUT',
        json: { enabled },
      })
      .then(
        (reply) => {
          setKinds((now) =>
            now?.map((item) => (item.id === kind ? reply.data : item)),
          );
          setSaving(undefined);
        },
        () => {
          setSaving(undefined);
          toaster.show({
            type: 'error',
            title: t('personal.notifications.saveFailed'),
          });
        },
      );
  };

  if (failed)
    return (
      <PageContainer className='max-w-4xl'>
        <PageHeader title={t('personal.notifications.title')} />
        <EmptyState
          icon={Bell}
          tone='slate'
          title={t('personal.notifications.loadFailed')}
        />
      </PageContainer>
    );
  if (!kinds) return <Loading />;

  const groups = [
    ...new Map(
      kinds.map((kind) => [text(kind.category), text(kind.category)]),
    ).values(),
  ].map((label) => ({
    key: label,
    label,
    kinds: kinds.filter((kind) => text(kind.category) === label),
  }));
  const channelName = (type: ChannelKey): string =>
    t(`personal.notifications.channel.${type}`);

  return (
    <PageContainer className='max-w-4xl'>
      <PageHeader title={t('personal.notifications.title')} />
      {groups.length === 0 ? (
        <EmptyState
          icon={Bell}
          tone='blue'
          title={t('personal.notifications.empty')}
          action={
            kinds.some((kind) => kind.channels.push) ? (
              <Link
                to='../push-devices'
                relative='path'
                className='text-sm font-medium text-primary hover:underline'
              >
                {t('personal.notifications.toBrowser')}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className='flex flex-col gap-5'>
          {groups.map((group) => (
            <section
              key={group.key}
              aria-label={group.label}
              className='overflow-hidden rounded-lg border bg-card'
            >
              <header className='flex items-center gap-3 border-b bg-muted/40 px-4 py-2.5'>
                <IconTile icon={Bell} tone='blue' size={24} />
                <h2 className='text-sm font-semibold'>{group.label}</h2>
              </header>
              <ul>
                {group.kinds.map((kind) => (
                  <li
                    key={kind.id}
                    data-testid='notification-kind'
                    className='flex flex-wrap items-center gap-x-6 gap-y-3 border-b px-4 py-3 last:border-b-0'
                  >
                    <div className='flex min-w-48 flex-1 flex-col'>
                      <span className='text-sm font-medium'>
                        {text(kind.name)}
                      </span>
                      {kind.trigger ? (
                        <span className='text-xs text-muted-foreground'>
                          {text(kind.trigger)}
                        </span>
                      ) : null}
                    </div>
                    <div className='flex flex-wrap items-center gap-x-5 gap-y-2 max-sm:w-full'>
                      {CHANNELS.map((type) => {
                        const channel = kind.channels[type];
                        if (!channel) return null;
                        const label = `${text(kind.name)}: ${channelName(type)}`;
                        return (
                          <label
                            key={type}
                            className='flex items-center gap-2 text-sm pointer-coarse:min-h-11'
                          >
                            {!channel.required ? (
                              <Switch
                                aria-label={label}
                                checked={channel.enabled}
                                disabled={saving !== undefined}
                                onCheckedChange={(checked) =>
                                  toggle(kind.id, type, checked)
                                }
                              />
                            ) : (
                              <span
                                title={t('personal.notifications.required')}
                                className='flex size-5 items-center justify-center text-muted-foreground'
                              >
                                <Lock aria-hidden className='size-4' />
                              </span>
                            )}
                            <span>{channelName(type)}</span>
                          </label>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
