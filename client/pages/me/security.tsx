import { useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Check as CheckIcon,
  ChevronRight,
  KeyRound,
  Laptop,
  Link2,
  LogIn,
  ShieldAlert,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useSearchParams } from 'react-router';

import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { cn } from 'cn';

import { useListData } from '../../hooks/use-list-data.js';
import { justNow } from '#extensions/nocobase-inbox/model';
import { agoText } from '../settings/technical/format.js';
import { useKeysApi, type PersonalKey } from './api-keys/shared.js';
import {
  unwrap,
  type AccountItem,
  type MyDevice,
  type Provider,
} from './auth-util.js';
import {
  buildChecks,
  checkedCount,
  todoCount,
  type Check,
} from './check-model.js';
import { deviceName } from './device-text.js';
import { LinkedAccountsDialog } from './linked-accounts.js';
import { ScopeChip, TitleWithScope } from './parts.js';
import { ChangePasswordDialog } from './password-dialog.js';
import { useFigure } from './use-figure.js';

/**
 * Personal settings › Kiểm tra bảo mật (storage/ui-workflow/vong-3/ca-nhan-v4/ghi-chu.md). It takes the place of "Tài khoản và
 * bảo mật" at the same address (`/me/security`) and answers one question: is my account safe, and what do I need to do.
 * Five things are looked at every time the page opens (password, how I sign in, devices, API keys, wrong passwords);
 * the ones with something to do are amber and carry the button that does it, the fine ones carry a fact and a way in.
 * Changing the password is a dialog from its row. Linking Google and the other providers is the "Quản lý" dialog of
 * the sign-in row. What used to be here moved: who you are to Hồ sơ, the sessions to Thiết bị đăng nhập.
 */
export default function SecurityCheckPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const { client, session } = useAuthentication();
  const keysApi = useKeysApi();
  const toaster = useToaster();
  const [checkedAt] = useState(() => new Date());
  const passwordState = useFigure<{
    initialPassword: { setAt: string; setByName: string | null } | null;
  }>('me/passwordState');
  const devices = useFigure<MyDevice[]>('me/devices');
  const signIns = useFigure<{
    failed: { count: number; lastAt: string | null };
  }>('me/signIns');
  const providers = useListData<{ data: readonly Provider[] }>(
    'authentication/providers',
  );
  const [accounts, setAccounts] = useState<readonly AccountItem[] | null>();
  const [keys, setKeys] = useState<readonly PersonalKey[] | null>();
  const [passwordOpen, setPasswordOpen] = useState(false);
  // "Đổi mật khẩu" in the avatar menu lands here with `?change=password`: the dialog is open while the flag is there and the
  // person has a password (only a password account can change it); closing it drops the flag so a reload does not reopen it.
  const [params, setParams] = useSearchParams();
  const wantsChange = params.get('change') === 'password';
  const closePassword = useCallback(() => {
    setPasswordOpen(false);
    if (params.has('change'))
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete('change');
          return next;
        },
        { replace: true },
      );
  }, [params, setParams]);
  const [methodOpen, setMethodOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const reloadAccounts = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    unwrap(client.listAccounts()).then(
      (list) => {
        if (active) setAccounts(list);
      },
      () => {
        if (active) setAccounts(null);
      },
    );
    return () => {
      active = false;
    };
  }, [client, tick]);
  useEffect(() => {
    let active = true;
    keysApi.list().then(
      (reply) => {
        if (active) setKeys(reply.data);
      },
      () => {
        if (active) setKeys(null);
      },
    );
    return () => {
      active = false;
    };
  }, [keysApi]);

  // Read once per visit: the days left on a key do not need to tick while the page is open.
  const [now] = useState(Date.now);
  const checks = useMemo(
    () =>
      buildChecks({
        initialPassword: passwordState.data?.initialPassword ?? null,
        accounts: accounts ?? null,
        providers: providers.data?.data ?? null,
        devices: devices.data ?? null,
        keys: keys ?? null,
        failed: signIns.data?.failed ?? null,
      }),
    [
      passwordState.data,
      accounts,
      providers.data,
      devices.data,
      keys,
      signIns.data,
    ],
  );

  const user = session?.user as
    { name?: string; email?: string; username?: string } | undefined;
  const waiting =
    accounts === undefined ||
    devices.data === undefined ||
    keys === undefined ||
    signIns.data === undefined;
  if (!user || waiting) return <Loading />;

  const todo = todoCount(checks);
  const time = new Intl.DateTimeFormat(i18n.language, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(checkedAt);
  const others = (devices.data ?? []).filter((device) => !device.current);
  const otherSessions = others.reduce(
    (sum, device) => sum + device.sessions,
    0,
  );
  const passwordChanged = (at: string): string => {
    const ago = agoText(at, i18n.language);
    return ago === justNow(i18n.language)
      ? t('personal.me.check.password.changedJustNow')
      : t('personal.me.check.password.changed', { ago });
  };
  const when = (iso: string): string =>
    new Intl.DateTimeFormat(i18n.language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(iso));
  const dayAndTime = (iso: string): string =>
    new Intl.DateTimeFormat(i18n.language, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso));
  const credential = accounts?.find((item) => item.providerId === 'credential');
  const linked = (accounts ?? []).filter(
    (item) => item.providerId !== 'credential',
  );
  const providerName = (id: string): string => {
    const found = providers.data?.data.find((item) => item.id === id);
    return found?.title ?? found?.name ?? id;
  };
  // Only the first thing to do carries the page's one main button.
  const primaryId = checks.find((check) => check.tone === 'todo')?.id;

  const rowFor = (check: Check): ReactElement | null => {
    switch (check.id) {
      case 'password': {
        const initial = passwordState.data?.initialPassword;
        return (
          <Row
            key='password'
            tone={check.tone}
            icon={KeyRound}
            title={t('personal.me.check.password.title')}
            sub={
              check.tone === 'todo' && initial
                ? t(
                    initial.setByName
                      ? 'personal.me.check.password.initialBy'
                      : 'personal.me.check.password.initial',
                    { name: initial.setByName, date: when(initial.setAt) },
                  )
                : credential
                  ? passwordChanged(
                      typeof credential.updatedAt === 'string'
                        ? credential.updatedAt
                        : credential.updatedAt.toISOString(),
                    )
                  : t('personal.security.noPassword')
            }
            action={
              credential ? (
                <Button
                  variant={
                    check.tone === 'todo' && check.id === primaryId
                      ? 'default'
                      : 'outline'
                  }
                  size='sm'
                  className='pointer-coarse:min-h-11'
                  onClick={() => setPasswordOpen(true)}
                >
                  {t('personal.security.change')}
                </Button>
              ) : undefined
            }
          />
        );
      }
      case 'method':
        return (
          <Row
            key='method'
            tone='ok'
            icon={LogIn}
            title={t('personal.me.check.method.title')}
            sub={[
              credential ? t('personal.security.emailAndPassword') : undefined,
              ...linked.map(
                (item) =>
                  `${providerName(item.providerId)}${user.email ? ` (${user.email})` : ''}`,
              ),
            ]
              .filter(Boolean)
              .join(', ')}
            action={
              (providers.data?.data.length ?? 0) > 0 || linked.length > 0 ? (
                <Button
                  variant='link'
                  size='sm'
                  className='text-primary pointer-coarse:min-h-11'
                  onClick={() => setMethodOpen(true)}
                >
                  {t('personal.me.check.manage')}
                  <ChevronRight aria-hidden />
                </Button>
              ) : undefined
            }
          />
        );
      case 'devices': {
        const fresh = check.device;
        const known = (devices.data ?? []).filter((item) => !item.isNew);
        return (
          <Row
            key='devices'
            tone={check.tone}
            icon={Laptop}
            title={
              fresh
                ? t('personal.me.check.devices.titleNew')
                : t('personal.me.check.devices.title')
            }
            sub={
              fresh ? (
                <>
                  <strong className='text-foreground font-semibold'>
                    {deviceName(fresh, t('personal.me.devices.unknown'), t)}
                  </strong>
                  {', '}
                  {t('personal.me.check.devices.newAt', {
                    place: fresh.place ?? t('personal.me.devices.unknownPlace'),
                    time: dayAndTime(fresh.firstSeenAt),
                  })}
                </>
              ) : (
                t('personal.me.check.devices.known', { count: known.length })
              )
            }
            action={
              <GoButton
                to='/me/devices'
                primary={check.tone === 'todo' && check.id === primaryId}
                todo={check.tone === 'todo'}
                label={
                  check.tone === 'todo'
                    ? t('personal.me.check.devices.see')
                    : t('personal.me.check.see')
                }
              />
            }
          />
        );
      }
      case 'keys': {
        const key = check.key;
        const left = key?.expiresAt
          ? Math.max(
              0,
              Math.ceil((new Date(key.expiresAt).getTime() - now) / 86_400_000),
            )
          : 0;
        return (
          <Row
            key='keys'
            tone={check.tone}
            icon={KeyRound}
            title={
              key
                ? t(`personal.me.check.keys.title.${check.keyState}`, {
                    name: key.name ?? '',
                    days: left,
                  })
                : t('personal.me.check.keys.title.ok')
            }
            sub={
              key
                ? t(`personal.me.check.keys.sub.${check.keyState}`, {
                    date: key.expiresAt ? when(key.expiresAt) : '',
                    app: key.name ?? '',
                  })
                : t('personal.me.check.keys.allFine', {
                    count: keys?.length ?? 0,
                  })
            }
            action={
              <GoButton
                to='/me/api-keys'
                primary={check.tone === 'todo' && check.id === primaryId}
                todo={check.tone === 'todo'}
                label={
                  check.tone === 'todo'
                    ? t('personal.me.check.keys.reissue')
                    : t('personal.me.check.see')
                }
              />
            }
          />
        );
      }
      case 'failed': {
        const failed = signIns.data?.failed;
        return (
          <Row
            key='failed'
            tone={check.tone}
            icon={ShieldAlert}
            title={t('personal.me.check.failed.title')}
            sub={
              failed && failed.count > 0
                ? t('personal.me.check.failed.some', {
                    count: failed.count,
                    ago: failed.lastAt
                      ? agoText(failed.lastAt, i18n.language)
                      : '',
                  })
                : t('personal.me.check.failed.none')
            }
            action={
              check.tone === 'todo' && credential ? (
                <Button
                  variant={check.id === primaryId ? 'default' : 'outline'}
                  size='sm'
                  className='pointer-coarse:min-h-11'
                  onClick={() => setPasswordOpen(true)}
                >
                  {t('personal.security.change')}
                </Button>
              ) : undefined
            }
          />
        );
      }
      case 'link':
        return (
          <Row
            key='link'
            tone='tip'
            icon={Link2}
            title={t('personal.me.check.link.title')}
            sub={t('personal.me.check.link.sub')}
            action={
              <Button
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() => setMethodOpen(true)}
              >
                {t('personal.security.link')}
              </Button>
            }
          />
        );
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title={
          <TitleWithScope
            title={t('personal.me.check.title')}
            scope={
              <ScopeChip
                rule={t('personal.me.check.scopeRule')}
                admin={{
                  path: '/settings/authentication',
                  label: t('personal.me.check.scopeAdmin'),
                }}
              />
            }
          />
        }
        description={t('personal.me.check.lead')}
      />
      <div className='flex items-center gap-3'>
        <IconTile
          icon={todo > 0 ? ShieldAlert : ShieldCheck}
          tone={todo > 0 ? 'amber' : 'green'}
          size={48}
        />
        <div className='flex flex-col'>
          <p data-testid='check-headline' className='text-20 font-semibold'>
            {todo > 0
              ? t('personal.me.check.todoCount', { count: todo })
              : t('personal.me.check.allFine')}
          </p>
          <p className='text-13 text-muted-foreground'>
            {todo > 0
              ? t('personal.me.check.checkedAt', { time })
              : t('personal.me.check.checkedAllAt', {
                  count: checkedCount(checks),
                  time,
                })}
          </p>
        </div>
      </div>
      <ul className='bg-card overflow-hidden rounded-lg border'>
        {checks.map((check) => rowFor(check))}
      </ul>
      <ChangePasswordDialog
        open={passwordOpen || (wantsChange && Boolean(credential))}
        otherDevices={otherSessions}
        otherNames={others.map((device) =>
          deviceName(device, t('personal.me.devices.unknown'), t),
        )}
        onClose={closePassword}
        onChanged={() => {
          reloadAccounts();
          passwordState.reload();
          devices.reload();
          toaster.show({
            type: 'success',
            title: t('personal.security.changed'),
          });
        }}
      />
      <LinkedAccountsDialog
        open={methodOpen}
        onClose={() => setMethodOpen(false)}
        providers={providers.data?.data ?? []}
        accounts={accounts ?? []}
        reload={reloadAccounts}
      />
    </PageContainer>
  );
}

const ROW_TONE: Record<Check['tone'], Tone> = {
  todo: 'amber',
  ok: 'green',
  tip: 'blue',
};

function Row({
  tone,
  icon,
  title,
  sub,
  action,
}: {
  readonly tone: Check['tone'];
  readonly icon: LucideIcon;
  readonly title: string;
  readonly sub: ReactNode;
  readonly action?: ReactElement;
}): ReactElement {
  return (
    <li
      data-testid={`check-${tone}`}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-3 last:border-b-0',
        tone === 'todo' && 'bg-tone-amber-surface',
        tone === 'tip' && 'bg-tone-blue-surface',
      )}
    >
      <IconTile
        icon={tone === 'ok' ? CheckIcon : icon}
        tone={ROW_TONE[tone]}
        size={32}
      />
      <div className='flex min-w-0 flex-1 basis-60 flex-col'>
        <span className='text-14 font-semibold wrap-anywhere'>{title}</span>
        <span className='text-13 text-muted-foreground wrap-anywhere'>
          {sub}
        </span>
      </div>
      {action}
    </li>
  );
}

function GoButton({
  to,
  label,
  primary,
  todo,
}: {
  readonly to: string;
  readonly label: string;
  readonly primary: boolean;
  readonly todo: boolean;
}): ReactElement {
  return (
    <Button
      variant={primary ? 'default' : todo ? 'outline' : 'link'}
      size='sm'
      className={cn('pointer-coarse:min-h-11', !todo && 'text-primary')}
      nativeButton={false}
      render={<Link to={to} />}
    >
      {label}
      {todo ? null : <ChevronRight aria-hidden />}
    </Button>
  );
}
