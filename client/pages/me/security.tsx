import { useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  AtSign,
  KeyRound,
  Laptop,
  LogOut,
  Mail,
  Smartphone,
  Terminal,
  UserRound,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useState,
  type ReactElement,
} from 'react';

import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import type { Tone } from '#components/tone';
import { cn } from 'cn';

import { useListData } from '../../hooks/use-list-data.js';
import { agoText } from '../settings/technical/format.js';

/**
 * Personal settings › Tài khoản và bảo mật (docs/design/vong-2-ca-nhan.md). It replaces the authentication plugin's page
 * at the same route (`ACCOUNT_SECURITY_ROUTE_ID`, `client/route-overrides.ts`) and calls the same Better Auth requests,
 * which act only on the signed-in session's user. Three blocks: who you are, the password, and where you are signed in.
 */

interface SessionItem {
  readonly id: string;
  readonly token: string;
  readonly userAgent?: string | null;
  readonly updatedAt: string | Date;
}
interface AccountItem {
  readonly id: string;
  readonly providerId: string;
  readonly accountId: string;
  readonly updatedAt: string | Date;
}
interface Provider {
  readonly id: string;
  readonly name?: string;
  readonly title?: string;
}

const isoOf = (value: string | Date): string =>
  value instanceof Date ? value.toISOString() : value;

/** The error of a Better Auth call, or its data. */
async function unwrap<T>(
  request: Promise<{ data: T | null; error: unknown }>,
): Promise<T> {
  const result = await request;
  if (result.error) throw new Error('Authentication request failed.');
  return result.data as T;
}

function useList<T>(load: () => Promise<T[]>) {
  const [items, setItems] = useState<T[] | undefined>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    load().then(
      (next) => {
        if (active) setItems(next);
      },
      () => {
        if (active) setItems((old) => old ?? []);
      },
    );
    return () => {
      active = false;
    };
    // `load` is stable for a client; `attempt` reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return { items, reload };
}

interface Device {
  readonly label: string;
  readonly kind: 'browser' | 'commandLine' | 'unknown';
  readonly mobile: boolean;
}

const BROWSERS: readonly [RegExp, string][] = [
  [/\bEdg(?:e|A|iOS)?\//u, 'Edge'],
  [/\bOPR\//u, 'Opera'],
  [/\bFirefox\/|\bFxiOS\//u, 'Firefox'],
  [/Chrome\/|\bCriOS\//u, 'Chrome'],
  [/\bSafari\//u, 'Safari'],
];
const SYSTEMS: readonly [RegExp, string][] = [
  [/\biPhone|\biPad|\biPod/u, 'iOS'],
  [/\bAndroid/u, 'Android'],
  [/\bWindows/u, 'Windows'],
  [/\bMac OS X|\bMacintosh/u, 'macOS'],
  [/\bCrOS/u, 'ChromeOS'],
  [/\bLinux/u, 'Linux'],
];

/** The browser and system of a user agent; the command-line client signs in through `/device` with `<bin>/<version> node/<v>`. */
function describe(agent: string | null | undefined): Device {
  const text = agent?.trim() ?? '';
  if (!text) return { label: '', kind: 'unknown', mobile: false };
  const os = SYSTEMS.find(([pattern]) => pattern.test(text))?.[1];
  if (/\bnode\/\d/u.test(text) && !/Mozilla\//u.test(text))
    return {
      label: text.split('/')[0] || 'CLI',
      kind: 'commandLine',
      mobile: false,
    };
  const browser = BROWSERS.find(([pattern]) => pattern.test(text))?.[1];
  if (!browser) return { label: os ?? '', kind: 'unknown', mobile: false };
  return {
    label: os ? `${browser} ${os}` : browser,
    kind: 'browser',
    mobile: /\bMobile\b|\biPhone|\bAndroid/u.test(text),
  };
}

export default function SecurityPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const { client, session } = useAuthentication();
  const toaster = useToaster();
  const sessions = useList<SessionItem>(
    () =>
      unwrap(client.listSessions()) as Promise<
        readonly SessionItem[]
      > as Promise<SessionItem[]>,
  );
  const accounts = useList<AccountItem>(
    () =>
      unwrap(client.listAccounts()) as Promise<
        readonly AccountItem[]
      > as Promise<AccountItem[]>,
  );
  const [renewedToken, setRenewedToken] = useState<string | undefined>();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<string | undefined>();
  const user = session?.user as
    | { id: string; name?: string; email?: string; username?: string }
    | undefined;
  const currentToken = renewedToken ?? session?.session.token;
  if (!user || !sessions.items) return <Loading />;

  const credential = accounts.items?.find(
    (account) => account.providerId === 'credential',
  );
  const all = [...sessions.items].sort((a, b) =>
    a.token === currentToken
      ? -1
      : b.token === currentToken
        ? 1
        : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  const others = all.filter((item) => item.token !== currentToken).length;
  const VISIBLE = 4;
  const shown = showAll ? all : all.slice(0, VISIBLE);

  const run = async (
    key: string,
    action: () => Promise<unknown>,
    done: string,
  ): Promise<void> => {
    setBusy(key);
    try {
      await action();
      toaster.show({ type: 'success', title: done });
      sessions.reload();
    } catch {
      toaster.show({ type: 'error', title: t('personal.security.failed') });
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <PageContainer className='max-w-4xl'>
      <PageHeader title={t('personal.security.title')} />
      <div className='flex flex-col gap-5'>
        <section
          aria-label={t('personal.security.who')}
          className='flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border bg-card p-4'
        >
          <PersonAvatar id={user.id} name={user.name} size={48} decorative />
          <div className='flex min-w-0 flex-col gap-1.5'>
            <span className='truncate text-base font-semibold'>
              {user.name || user.username}
            </span>
            <span className='flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground'>
              {user.username ? (
                <span className='inline-flex items-center gap-1.5'>
                  <AtSign aria-hidden className='size-4' />
                  {user.username}
                </span>
              ) : null}
              {user.email ? (
                <span className='inline-flex items-center gap-1.5'>
                  <Mail aria-hidden className='size-4' />
                  {user.email}
                </span>
              ) : null}
            </span>
          </div>
        </section>

        <section className='flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4'>
          <IconTile icon={KeyRound} tone='amber' size={40} />
          <div className='flex min-w-0 flex-1 flex-col'>
            <h2 className='text-sm font-semibold'>
              {t('personal.security.password')}
            </h2>
            <span className='text-sm text-muted-foreground'>
              {credential
                ? t('personal.security.changedAgo', {
                    ago: agoText(isoOf(credential.updatedAt), i18n.language),
                  })
                : t('personal.security.noPassword')}
            </span>
          </div>
          {credential ? (
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              onClick={() => setPasswordOpen(true)}
            >
              {t('personal.security.change')}
            </Button>
          ) : null}
        </section>

        <section className='overflow-hidden rounded-lg border bg-card'>
          <header className='flex flex-wrap items-center gap-3 border-b p-4'>
            <IconTile icon={Laptop} tone='blue' size={40} />
            <div className='flex min-w-40 flex-1 flex-col'>
              <h2 className='text-sm font-semibold'>
                {t('personal.security.devices')}
              </h2>
              <span className='text-sm text-muted-foreground'>
                {t('personal.security.deviceCount', { count: all.length })}
              </span>
            </div>
            {others ? (
              <Button
                variant='outline'
                className='text-destructive max-sm:w-full pointer-coarse:min-h-11'
                disabled={busy !== undefined}
                onClick={() =>
                  void run(
                    'others',
                    () => unwrap(client.revokeOtherSessions()),
                    t('personal.security.signedOutOthers'),
                  )
                }
              >
                <LogOut aria-hidden />
                {t('personal.security.signOutOthers')}
              </Button>
            ) : null}
          </header>
          <ul>
            {shown.map((item) => (
              <DeviceRow
                key={item.id}
                item={item}
                current={item.token === currentToken}
                busy={busy !== undefined}
                language={i18n.language}
                onSignOut={() =>
                  void run(
                    item.id,
                    () => unwrap(client.revokeSession({ token: item.token })),
                    t('personal.security.signedOut'),
                  )
                }
              />
            ))}
          </ul>
          {all.length > VISIBLE ? (
            <button
              type='button'
              className='w-full border-t px-4 py-3 text-sm font-medium text-primary hover:bg-hover/60 pointer-coarse:min-h-11'
              onClick={() => setShowAll((old) => !old)}
            >
              {showAll
                ? t('personal.security.fewer')
                : t('personal.security.more', { count: all.length - VISIBLE })}
            </button>
          ) : null}
        </section>

        <LinkedAccounts
          accounts={accounts.items ?? []}
          reload={accounts.reload}
        />
      </div>
      <ChangePasswordDialog
        open={passwordOpen}
        otherDevices={others}
        onClose={() => setPasswordOpen(false)}
        onChanged={(token) => {
          if (token) setRenewedToken(token);
          sessions.reload();
          accounts.reload();
        }}
      />
    </PageContainer>
  );
}

function DeviceRow({
  item,
  current,
  busy,
  language,
  onSignOut,
}: {
  readonly item: SessionItem;
  readonly current: boolean;
  readonly busy: boolean;
  readonly language: string;
  readonly onSignOut: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const device = describe(item.userAgent);
  const Icon =
    device.kind === 'commandLine'
      ? Terminal
      : device.mobile
        ? Smartphone
        : Laptop;
  const name =
    device.kind === 'commandLine'
      ? t('personal.security.cli', { client: device.label })
      : device.label || t('personal.security.unknownDevice');
  return (
    <li
      data-testid='device-session'
      className='flex items-center gap-3 border-b px-4 py-3 last:border-b-0'
    >
      <IconTile icon={Icon} tone={current ? 'green' : 'slate'} size={32} />
      <div className='flex min-w-0 flex-1 flex-col'>
        <span className='flex items-center gap-2 text-sm font-medium'>
          <span className='truncate'>{name}</span>
          {current ? (
            <span className='shrink-0 text-xs font-semibold text-tone-green-foreground'>
              {t('personal.security.thisDevice')}
            </span>
          ) : null}
        </span>
        <span className='text-xs text-muted-foreground'>
          {agoText(isoOf(item.updatedAt), language)}
        </span>
      </div>
      {current ? null : (
        <Button
          variant='outline'
          size='sm'
          disabled={busy}
          className='pointer-coarse:min-h-11'
          onClick={onSignOut}
        >
          {t('personal.security.signOut')}
        </Button>
      )}
    </li>
  );
}

/** Sign-in providers the person can link, only when the administrator turned any on. */
function LinkedAccounts({
  accounts,
  reload,
}: {
  readonly accounts: readonly AccountItem[];
  readonly reload: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { client } = useAuthentication();
  const toaster = useToaster();
  const providers = useListData<{ data: readonly Provider[] }>(
    'authentication/providers',
  );
  const [busy, setBusy] = useState<string | undefined>();
  const list = providers.data?.data ?? [];
  if (!list.length) return null;
  const others = accounts.filter(
    (account) => account.providerId !== 'credential',
  );
  const toneOf = (index: number): Tone =>
    (['violet', 'cyan', 'magenta', 'teal'] as const)[index % 4];
  const act = async (id: string, action: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await action();
      reload();
    } catch {
      toaster.show({ type: 'error', title: t('personal.security.failed') });
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <section className='overflow-hidden rounded-lg border bg-card'>
      <header className='flex items-center gap-3 border-b p-4'>
        <IconTile icon={UserRound} tone='violet' size={40} />
        <h2 className='text-sm font-semibold'>
          {t('personal.security.linked')}
        </h2>
      </header>
      <ul>
        {list.map((provider, index) => {
          const account = others.find(
            (item) => item.providerId === provider.id,
          );
          return (
            <li
              key={provider.id}
              data-testid={`linked-account-${provider.id}`}
              className='flex items-center gap-3 border-b px-4 py-3 last:border-b-0'
            >
              <IconTile icon={UserRound} tone={toneOf(index)} size={32} />
              <span className='min-w-0 flex-1 truncate text-sm font-medium'>
                {provider.title ?? provider.name ?? provider.id}
              </span>
              <Button
                variant='outline'
                size='sm'
                disabled={busy !== undefined}
                className={cn(
                  'pointer-coarse:min-h-11',
                  account && 'text-destructive',
                )}
                onClick={() =>
                  void act(provider.id, () =>
                    account
                      ? unwrap(client.unlinkAccount({ accountId: account.id }))
                      : unwrap(
                          client.linkSocial({
                            provider: provider.id,
                            callbackURL: window.location.href,
                          }),
                        ).then((result) => {
                          const url = (result as { url?: string } | null)?.url;
                          if (url) window.location.assign(url);
                        }),
                  )
                }
              >
                {account
                  ? t('personal.security.unlink')
                  : t('personal.security.link')}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ChangePasswordDialog({
  open,
  otherDevices,
  onClose,
  onChanged,
}: {
  readonly open: boolean;
  readonly otherDevices: number;
  readonly onClose: () => void;
  readonly onChanged: (token: string | undefined) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { client } = useAuthentication();
  const toaster = useToaster();
  const formId = useId();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const mismatch = confirm.length > 0 && next !== confirm;
  const close = () => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setError(undefined);
    setRevokeOthers(true);
    onClose();
  };
  const submit = async () => {
    if (next !== confirm) {
      setError(t('personal.security.mismatch'));
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      const result = await unwrap(
        client.changePassword({
          currentPassword: current,
          newPassword: next,
          revokeOtherSessions: revokeOthers,
        }),
      );
      toaster.show({ type: 'success', title: t('personal.security.changed') });
      onChanged(
        (result as { token?: string | null } | null)?.token ?? undefined,
      );
      close();
    } catch {
      setError(t('personal.security.wrongPassword'));
    } finally {
      setPending(false);
    }
  };
  return (
    <FormDialog
      open={open}
      onClose={close}
      dirty={Boolean(current || next || confirm)}
      busy={pending}
      header={
        <OverlayHeader
          lead={<TileLead icon={KeyRound} tone='amber' />}
          title={t('personal.security.change')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('personal.security.save'),
            form: formId,
            busy: pending,
            pendingLabel: t('personal.security.saving'),
            disabled: !current || !next || !confirm || mismatch,
          }}
          errorCount={error ? 1 : 0}
        />
      }
    >
      <form
        id={formId}
        className='flex flex-col gap-4 p-4 sm:p-(--overlay-pad)'
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field
          label={t('personal.security.current')}
          value={current}
          autoComplete='current-password'
          onChange={setCurrent}
        />
        <Field
          label={t('personal.security.new')}
          value={next}
          autoComplete='new-password'
          onChange={setNext}
        />
        <Field
          label={t('personal.security.confirm')}
          value={confirm}
          autoComplete='new-password'
          onChange={setConfirm}
          error={mismatch ? t('personal.security.mismatch') : error}
        />
        <label className='flex items-center gap-2 text-sm'>
          <Checkbox
            checked={revokeOthers}
            onCheckedChange={(value) => setRevokeOthers(value === true)}
          />
          {otherDevices
            ? t('personal.security.revokeCount', { count: otherDevices })
            : t('personal.security.revoke')}
        </label>
      </form>
    </FormDialog>
  );
}

function Field({
  label,
  value,
  autoComplete,
  onChange,
  error,
}: {
  readonly label: string;
  readonly value: string;
  readonly autoComplete: string;
  readonly onChange: (value: string) => void;
  readonly error?: string;
}): ReactElement {
  const id = useId();
  return (
    <div className='flex flex-col gap-1.5'>
      <Label htmlFor={id} className='text-[13px] leading-5'>
        {label}
      </Label>
      <Input
        id={id}
        type='password'
        value={value}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error) || undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? (
        <p role='alert' className='text-xs text-destructive'>
          {error}
        </p>
      ) : null}
    </div>
  );
}
