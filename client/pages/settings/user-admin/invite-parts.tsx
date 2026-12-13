import { copyText } from '@nocobase/app-client';
import { type UserInvitationResult } from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, CircleAlert, Copy, MailCheck, UserRound } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { Button } from '#components/ui/button';

/**
 * A link the inviter hands over privately, with a copy button. The link is a credential: it is shown only to the
 * original inviter, here and right after "Tạo link mới".
 */
export function InviteLink({
  url,
  email,
}: {
  readonly url: string;
  readonly email: string;
}): ReactElement {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<boolean>();
  return (
    <div className='flex min-w-0 items-center gap-2'>
      <code
        className='min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs'
        title={url}
      >
        {url}
      </code>
      <Button
        type='button'
        variant='outline'
        size='sm'
        aria-label={t('userAdmin.invite.copyFor', { email })}
        onClick={() => void copyText(url).then((ok) => setCopied(ok))}
      >
        {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        {copied
          ? t('userAdmin.invite.copied')
          : copied === false
            ? t('userAdmin.invite.copyFailed')
            : t('userAdmin.invite.copy')}
      </Button>
    </div>
  );
}

export function ResultRow({
  result,
  profileHref,
}: {
  readonly result: UserInvitationResult;
  readonly profileHref?: (userId: string) => string;
}): ReactElement {
  const { t } = useTranslation();
  if (result.outcome === 'existingUser')
    return (
      <li className='flex min-w-0 flex-col gap-1 rounded-lg border p-3 text-sm'>
        <span className='flex items-center gap-2 font-medium'>
          <UserRound aria-hidden className='size-4 text-muted-foreground' />
          <span className='min-w-0 truncate'>{result.email}</span>
        </span>
        <span className='text-muted-foreground'>
          {t('userAdmin.invite.result.existing')}{' '}
          {profileHref ? (
            <Link
              className='text-primary underline-offset-4 hover:underline'
              to={profileHref(result.userId)}
            >
              {t('userAdmin.invite.result.openProfile')}
            </Link>
          ) : null}
        </span>
      </li>
    );
  return (
    <li className='flex min-w-0 flex-col gap-2 rounded-lg border p-3 text-sm'>
      <span className='flex items-center gap-2 font-medium'>
        {result.emailSent ? (
          <MailCheck
            aria-hidden
            className='size-4 text-(--status-completed-foreground)'
          />
        ) : (
          <CircleAlert
            aria-hidden
            className='size-4 text-(--status-returned-foreground)'
          />
        )}
        <span className='min-w-0 truncate'>{result.email}</span>
      </span>
      <span className='text-muted-foreground'>
        {result.emailSent
          ? t('userAdmin.invite.result.sent')
          : result.inviteUrl
            ? t('userAdmin.invite.result.notSent')
            : t('userAdmin.invite.result.closed')}
      </span>
      {result.inviteUrl ? (
        <InviteLink url={result.inviteUrl} email={result.email} />
      ) : null}
    </li>
  );
}
