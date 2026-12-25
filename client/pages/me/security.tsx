import { midSentence } from '#lib/day-text';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Link2, LockKeyhole, LogIn, LogOut } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useState,
  type ReactElement,
} from 'react';
import { useSearchParams } from 'react-router';

import { Loading } from '#components/loading';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';

import { useListData } from '../../hooks/use-list-data.js';
import { justNow } from '#extensions/nocobase-inbox/model';
import { agoText } from '../settings/technical/format.js';
import { useKeysApi, type PersonalKey } from './api-keys/shared.js';
import {
  isoOf,
  unwrap,
  type AccountItem,
  type MyDevice,
  type Provider,
} from './auth-util.js';
import { deviceName } from './device-text.js';
import { LinkedAccountsDialog } from './linked-accounts.js';
import { ChangePasswordDialog } from './password-dialog.js';
import { Banner } from './security-parts/banner.js';
import { HistorySheet } from './security-parts/history-sheet.js';
import { MachinesCard } from './security-parts/machines-card.js';
import { tasksOf, type Attempt } from './security-parts/model.js';
import { Block, ROW_BUTTON, Row } from './security-parts/pieces.js';
import { RecentCard } from './security-parts/recent-card.js';
import { useFigure } from './use-figure.js';
import { personalWorkChanged } from './use-personal-work.js';

/**
 * Personal settings › Bảo mật (mock `storage/ui-workflow/qt-bo-o/mau-ca-nhan/cn-3`, approved 25/12/2026): one page for
 * "is my account safe". The banner asks for the most pressing thing; under it how the person signs in and the last
 * attempts, beside it the machines the account is open on. It took over "Thiết bị đăng nhập" (`/me/devices` forwards
 * here). "Đổi mật khẩu" in the avatar menu lands here with `?change=password`.
 */
export default function SecurityPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const { client, session } = useAuthentication();
  const api = useApiClient();
  const keysApi = useKeysApi();
  const toaster = useToaster();
  const passwordState = useFigure<{
    initialPassword: { setAt: string; setByName: string | null } | null;
  }>('me/passwordState');
  const devices = useFigure<MyDevice[]>('me/devices');
  const signIns = useFigure<{
    failed: { count: number };
    recent: readonly Attempt[];
  }>('me/signIns');
  const providers = useListData<{ data: readonly Provider[] }>(
    'authentication/providers',
  );
  const [accounts, setAccounts] = useState<readonly AccountItem[] | null>();
  const [keys, setKeys] = useState<readonly PersonalKey[] | null>();
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [methodOpen, setMethodOpen] = useState(false);
  const [history, setHistory] = useState(false);
  const [signOutOnly, setSignOutOnly] = useState<MyDevice>();
  const [confirming, setConfirming] = useState(false);
  const [resetAfter, setResetAfter] = useState(false);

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

  const reloadDevices = devices.reload;
  const run = useCallback(
    async (work: () => Promise<void>, done: string): Promise<boolean> => {
      setBusy(true);
      try {
        await work();
        toaster.show({ type: 'success', title: done });
        reloadDevices();
        // The warning beside Bảo mật in the menu goes as soon as the thing is done.
        personalWorkChanged();
        return true;
      } catch {
        toaster.show({ type: 'error', title: t('personal.security.failed') });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toaster, t, reloadDevices],
  );

  const user = session?.user as
    { email?: string; username?: string } | undefined;
  if (
    !user ||
    accounts === undefined ||
    keys === undefined ||
    devices.data === undefined ||
    signIns.data === undefined ||
    passwordState.data === undefined
  )
    return <Loading />;

  const list = devices.data ?? [];
  const others = list.filter((device) => !device.current);
  const name = (device: MyDevice) =>
    deviceName(device, t('personal.me.devices.unknown'), t);
  const credential = accounts?.find((item) => item.providerId === 'credential');
  const linked = (accounts ?? []).filter(
    (item) => item.providerId !== 'credential',
  );
  const providerList = providers.data?.data ?? [];
  const tasks = tasksOf({
    devices: list,
    initialPassword: passwordState.data?.initialPassword ?? null,
    hasPassword: Boolean(credential),
    failed: signIns.data?.failed.count ?? 0,
    keys,
  });
  const passwordLine = (): string => {
    if (!credential) return t('personal.security.noPassword');
    const ago = agoText(isoOf(credential.updatedAt), i18n.language);
    return ago === justNow(i18n.language)
      ? t('personal.me.check.password.changedJustNow')
      : t('personal.me.check.password.changed', { ago: midSentence(ago) });
  };
  const logins = [user.username, user.email]
    .filter(Boolean)
    .join(` ${t('personal.me.safety.or')} `);

  return (
    <div className='@container flex w-full flex-col gap-[18px] p-3.5 @[640px]:px-[29px] @[640px]:py-[22px]'>
      <h1 className='sr-only'>{t('personal.me.check.title')}</h1>
      <Banner
        tasks={tasks}
        busy={busy}
        onAnswer={(task, answer) =>
          void run(
            async () => {
              await api.request({
                path: 'me/devices/answer',
                method: 'POST',
                json: { deviceKey: task.device.key, answer },
              });
              if (answer === 'notMine' && credential) setPasswordOpen(true);
            },
            t(
              answer === 'mine'
                ? 'personal.me.devices.kept'
                : 'personal.me.devices.signedOutDevice',
            ),
          )
        }
        onChangePassword={
          credential ? () => setPasswordOpen(true) : undefined
        }
      />
      <div className='grid items-start gap-[18px] @[900px]:grid-cols-2 @[900px]:gap-x-5'>
        <div className='flex min-w-0 flex-col gap-[18px]'>
          <Block title={t('personal.me.safety.signIn')}>
            <ul className='bg-card divide-y overflow-hidden rounded-[14px] border'>
              <Row
                icon={LockKeyhole}
                tone='violet'
                title={t('personal.me.check.password.title')}
                sub={passwordLine()}
              >
                {credential ? (
                  <Button
                    type='button'
                    variant='outline'
                    className={ROW_BUTTON}
                    onClick={() => setPasswordOpen(true)}
                  >
                    {t('personal.security.change')}
                  </Button>
                ) : null}
              </Row>
              <Row
                icon={LogIn}
                tone='teal'
                title={t('personal.me.safety.loginName')}
                sub={logins}
              />
              {providerList.length > 0 || linked.length > 0 ? (
                <Row
                  icon={Link2}
                  tone='blue'
                  title={t('personal.me.safety.otherWays')}
                  sub={
                    linked.length
                      ? linked
                          .map((item) => {
                            const found = providerList.find(
                              (provider) => provider.id === item.providerId,
                            );
                            return (
                              found?.title ?? found?.name ?? item.providerId
                            );
                          })
                          .join(', ')
                      : t('personal.me.safety.notLinked')
                  }
                >
                  <Button
                    type='button'
                    variant='outline'
                    className={ROW_BUTTON}
                    onClick={() => setMethodOpen(true)}
                  >
                    {t('personal.me.check.manage')}
                  </Button>
                </Row>
              ) : null}
            </ul>
          </Block>
          <RecentCard
            attempts={signIns.data?.recent ?? []}
            onHistory={() => setHistory(true)}
          />
        </div>
        <div className='min-w-0'>
          <MachinesCard
            devices={list}
            busy={busy}
            onSignOut={setSignOutOnly}
            onSignOutOthers={() => {
              setResetAfter(others.some((device) => device.isNew));
              setConfirming(true);
            }}
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t('personal.me.devices.confirmTitle', { count: others.length })}
        lead={<TileLead icon={LogOut} tone='rose' />}
        description={t('personal.me.safety.confirmText', {
          count: others.length,
        })}
        confirmLabel={t('personal.me.devices.confirmDo', {
          count: others.length,
        })}
        pendingLabel={t('personal.push.removing')}
        busy={busy}
        onConfirm={() =>
          void run(async () => {
            await api.request({
              path: 'me/sessions/revokeOthers',
              method: 'POST',
            });
            setConfirming(false);
            if (resetAfter && credential) setPasswordOpen(true);
          }, t('personal.security.signedOutOthers'))
        }
      >
        {credential ? (
          <label className='text-14 flex items-start gap-2 pointer-coarse:min-h-11'>
            <Checkbox
              checked={resetAfter}
              onCheckedChange={(value) => setResetAfter(value === true)}
            />
            <span className='flex flex-col'>
              {t('personal.me.devices.resetAfter')}
              <span className='text-13 text-muted-foreground'>
                {others.some((device) => device.isNew)
                  ? t('personal.me.devices.resetWhy')
                  : t('personal.me.devices.resetOptional')}
              </span>
            </span>
          </label>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={signOutOnly !== undefined}
        onClose={() => setSignOutOnly(undefined)}
        title={t('personal.me.devices.signOutTitle', {
          device: signOutOnly ? name(signOutOnly) : '',
        })}
        lead={<TileLead icon={LogOut} tone='rose' />}
        description={t('personal.me.safety.signOutText')}
        confirmLabel={t('personal.security.signOut')}
        pendingLabel={t('personal.push.removing')}
        busy={busy}
        onConfirm={() => {
          const device = signOutOnly;
          if (!device) return;
          void run(async () => {
            for (const id of device.sessionIds)
              await api.request({
                path: `me/sessions/${encodeURIComponent(id)}/revoke`,
                method: 'POST',
              });
          }, t('personal.security.signedOut')).then(() =>
            setSignOutOnly(undefined),
          );
        }}
      />
      <ChangePasswordDialog
        open={passwordOpen || (wantsChange && Boolean(credential))}
        otherDevices={others.reduce((sum, device) => sum + device.sessions, 0)}
        otherNames={others.map(name)}
        onClose={closePassword}
        onChanged={() => {
          setTick((value) => value + 1);
          passwordState.reload();
          devices.reload();
          personalWorkChanged();
          toaster.show({
            type: 'success',
            title: t('personal.security.changed'),
          });
        }}
      />
      <LinkedAccountsDialog
        open={methodOpen}
        onClose={() => setMethodOpen(false)}
        providers={providerList}
        accounts={accounts ?? []}
        reload={() => setTick((value) => value + 1)}
      />
      {history ? <HistorySheet onClose={() => setHistory(false)} /> : null}
    </div>
  );
}
