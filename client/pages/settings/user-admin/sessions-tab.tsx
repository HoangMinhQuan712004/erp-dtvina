import { midSentence } from '#lib/day-text';
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { UsersClient } from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Monitor, MonitorSmartphone, Smartphone } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { Button } from '#components/ui/button';

import { useSettingsData, useUserPermission } from '../hooks.js';
import { ConfirmAction, SettingsError, SettingsLoading } from '../shared.js';
import { useSelfId } from './hooks.js';
import {
  describeAgent,
  formatDate,
  refusalKey,
  relativeTime,
  type ErpUser,
  type UserSession,
} from './model.js';

/**
 * Phiên và đăng nhập: the devices this person is signed in on now (`GET /erp/users/:userId/sessions`, never the
 * token), newest use first, and one action that ends all of them. The latest sign-ins sit under it in the same tab.
 */
export function SessionsTab({
  user,
  onChanged,
}: {
  readonly user: ErpUser;
  /** Told after sessions were revoked, so the tab's count follows. */
  readonly onChanged?: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const client = useMemo(() => new UsersClient(api), [api]);
  const self = useSelfId() === user.id;
  const canRevoke = useUserPermission('revoke-sessions', user.id);
  const request = useSettingsData<{ data: readonly UserSession[] }>(
    `erp/users/${encodeURIComponent(user.id)}/sessions`,
  );
  const submission = useSubmission();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  if (request.error)
    return <SettingsError error={request.error} retry={request.reload} />;
  if (!request.data) return <SettingsLoading />;
  const sessions = [...request.data.data].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  const revoke = async () => {
    setBusy(true);
    setError(undefined);
    try {
      // Standard writes carry an operation key (the plugin answers 400 OPERATION_KEY_REQUIRED without one).
      const done = await submission.run(
        { action: 'revokeSessions', id: user.id },
        async (key) => {
          await client.revokeSessions(user.id, key);
          return true;
        },
      );
      if (!done) return;
      toaster.show({
        type: 'success',
        title: t('settings.userActionSaved.revokeSessions', {
          name: user.name,
        }),
      });
      setConfirm(false);
      request.reload();
      onChanged?.();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  const refusal = refusalKey(error);
  return (
    <div className='flex flex-col gap-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='text-sm text-muted-foreground'>
          {t('userAdmin.sessions.count', { count: sessions.length })}
        </p>
        {canRevoke && sessions.length ? (
          <Button variant='outline' onClick={() => setConfirm(true)}>
            {t('settings.revokeSessions')}
          </Button>
        ) : null}
      </div>
      {sessions.length ? (
        <ul className='flex flex-col divide-y rounded-lg border'>
          {sessions.map((item) => {
            const agent = describeAgent(item.userAgent);
            const phone = agent.os === 'iOS' || agent.os === 'Android';
            const device =
              agent.browser && agent.os
                ? t('userAdmin.sessions.device', {
                    browser: agent.browser,
                    os: agent.os,
                  })
                : (agent.browser ??
                  agent.os ??
                  t('userAdmin.sessions.unknown'));
            return (
              <li key={item.id} className='flex items-start gap-3 p-3'>
                <IconTile
                  icon={phone ? Smartphone : Monitor}
                  tone='slate'
                  size={32}
                />
                <div className='flex min-w-0 flex-1 flex-col gap-0.5 text-sm'>
                  <span className='font-medium'>{device}</span>
                  <span className='text-xs text-muted-foreground'>
                    {item.ipAddress ?? t('userAdmin.sessions.noIp')}
                  </span>
                  <span className='text-xs text-muted-foreground'>
                    {t('userAdmin.sessions.times', {
                      used: midSentence(relativeTime(item.updatedAt, i18n.language) ?? ''),
                      started: formatDate(item.createdAt, i18n.language, true),
                      expires: formatDate(item.expiresAt, i18n.language, true),
                    })}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={MonitorSmartphone}
          tone='slate'
          className='rounded-lg border py-8'
          title={t('userAdmin.sessions.emptyTitle')}
          description={t('userAdmin.sessions.emptyHint')}
        />
      )}
      <ConfirmAction
        open={confirm}
        title={t('settings.revokeTitle', { name: user.name })}
        description={t(
          self ? 'userAdmin.actions.revokeSelfHint' : 'settings.revokeHint',
        )}
        error={
          error ? (
            <p role='alert' className='text-sm text-destructive'>
              {refusal ? t(refusal) : t('settings.failed')}
            </p>
          ) : undefined
        }
        confirmLabel={t('settings.revokeSessions')}
        busy={busy}
        onCancel={() => {
          setConfirm(false);
          setError(undefined);
        }}
        onConfirm={() => void revoke()}
      />
    </div>
  );
}
