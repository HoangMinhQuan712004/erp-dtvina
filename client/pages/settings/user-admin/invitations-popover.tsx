/**
 * "Lời mời N" beside "Thêm người" (mock `mo-loi-moi`, `fullEntry` off): the invitations still open, under their button,
 * with "Gửi lại" and revoke on each. The closed ones and "Tạo link mới" stay on the invitations page, linked below.
 */
import { useApiClient, useToaster } from '@nocobase/app-client';
import { UsersClient } from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { X } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, type To } from 'react-router';
import { cn } from 'cn';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '#components/ui/popover';

import { useUserPermission } from '../hooks.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import { useRoleCatalog, useSelfId } from './hooks.js';
import { InviteLink } from './invite-dialog.js';
import { invitationRoles, type InvitationRow } from './invitations-model.js';

const DAY = 86_400_000;
/** Whole days from today to a date, by the calendar of the reader. */
const daysUntil = (date: string): number => {
  const day = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  return Math.round((day(new Date(date)) - day(new Date())) / DAY);
};

export function InvitationsPopover({
  rows,
  allPath,
  onChanged,
}: {
  /** The open invitations: waiting and expired. */
  readonly rows: readonly InvitationRow[];
  /** The page with every invitation. */
  readonly allPath: To;
  readonly onChanged: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const client = useMemo(() => new UsersClient(api), [api]);
  const selfId = useSelfId();
  const canAssign = useUserPermission('assign-role');
  const roles = useRoleCatalog();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<unknown>();
  const [link, setLink] = useState<{ email: string; url: string }>();
  const [revoking, setRevoking] = useState<InvitationRow>();
  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.invites.${key}`, values));

  const left = (row: InvitationRow): string => {
    const days = daysUntil(row.expiresAt);
    if (row.status !== 'expired')
      return days > 0 ? word('left', { count: days }) : word('today');
    if (days >= 0) return word('expiredToday');
    if (days === -1) return word('expiredYesterday');
    return word('expiredOn', {
      date: new Intl.DateTimeFormat(i18n.language, {
        day: '2-digit',
        month: '2-digit',
      }).format(new Date(row.expiresAt)),
    });
  };

  const resend = async (row: InvitationRow) => {
    setBusy(row.id);
    setError(undefined);
    try {
      const result = await client.resendInvitation(row.id, true);
      const sent = result.outcome === 'invited' && result.emailSent;
      toaster.show({
        type: sent ? 'success' : 'warning',
        title: t(
          sent
            ? 'userAdmin.invitations.resent'
            : 'userAdmin.invitations.resendFailed',
          { email: row.email },
        ),
      });
      // The mail did not go: the link may be handed over, as after the first send.
      if (!sent && result.outcome === 'invited' && result.inviteUrl)
        setLink({ email: row.email, url: result.inviteUrl });
      onChanged();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(undefined);
    }
  };

  const revoke = async (row: InvitationRow) => {
    setBusy(row.id);
    setError(undefined);
    try {
      await client.revokeInvitation(row.id);
      toaster.show({
        type: 'success',
        title: t('userAdmin.invitations.revoked', { email: row.email }),
      });
      onChanged();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(undefined);
      setRevoking(undefined);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant='outline' />}>
        {word('button')}
        {rows.length ? (
          <span className='font-bold text-primary tabular-nums'>
            {rows.length}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align='end'
        className='w-[min(24rem,calc(100vw-2rem))] gap-0 p-4'
      >
        <PopoverTitle className='pb-2 text-14 font-bold'>
          {rows.length ? word('title', { count: rows.length }) : word('none')}
        </PopoverTitle>
        <ul className='max-h-80 divide-y overflow-y-auto border-y empty:hidden'>
          {rows.map((row) => {
            const named = invitationRoles(row).map(roles.title).join(', ');
            // The plugin asks the original inviter for `assign-role` again when the invitation carries roles.
            const sendable =
              row.invitedBy.id !== selfId ||
              canAssign ||
              Object.keys(row.roleScopes).length === 0;
            return (
              <li key={row.id} className='flex items-center gap-2 py-2.5'>
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span className='text-14 font-semibold break-all'>
                    {row.email}
                  </span>
                  <span
                    className={cn(
                      'text-13',
                      row.status === 'expired'
                        ? 'text-(--status-pending-foreground)'
                        : 'text-muted-foreground',
                    )}
                  >
                    {[named, left(row)].filter(Boolean).join('. ')}
                  </span>
                </span>
                {sendable ? (
                  <PendingButton
                    variant='outline'
                    size='sm'
                    busy={busy === row.id}
                    disabled={Boolean(busy)}
                    onClick={() => void resend(row)}
                  >
                    {word('resend')}
                  </PendingButton>
                ) : null}
                <Button
                  variant='ghost'
                  size='icon-sm'
                  aria-label={word('revoke', { email: row.email })}
                  disabled={Boolean(busy)}
                  onClick={() => setRevoking(row)}
                >
                  <X aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
        {error ? <SettingsError error={error} inline /> : null}
        {link ? (
          <div className='min-w-0 pt-2'>
            <InviteLink url={link.url} email={link.email} />
          </div>
        ) : null}
        <Link
          to={allPath}
          className='pt-3 text-13 font-semibold text-primary hover:underline'
        >
          {word('all')}
        </Link>
      </PopoverContent>
      <ConfirmAction
        open={Boolean(revoking)}
        title={t('userAdmin.invitations.actions.revoke')}
        description={revoking?.email}
        busy={Boolean(busy)}
        onCancel={() => setRevoking(undefined)}
        onConfirm={() => void (revoking && revoke(revoking))}
      />
    </Popover>
  );
}
