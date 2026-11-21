import { copyText, useApiClient } from '@nocobase/app-client';
import {
  UsersClient,
  isEmailAddress,
  parseEmailList,
  type UserInvitationResult,
  type UserRoleValue,
} from '@nocobase/app-plugin-users/client/user-client';
import { useLocale, useTranslation } from '@nocobase/i18n/client';
import { Check, CircleAlert, Copy, MailCheck, UserRound } from 'lucide-react';
import { useId, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Textarea } from '#components/ui/textarea';
import { PHONE_SHEET } from '#lib/phone-sheet';
import { cn } from '#lib/utils';

import { useUserPermission } from '../hooks.js';
import { SettingsError } from '../shared.js';
import { RoleSelection } from '../user-form.js';
import { useRoleCatalog } from './hooks.js';
import { invitationRefusalKey } from './invitations-model.js';

/** The most addresses one invitation request takes; the plugin sends them one by one within its time budget. */
const MAX_EMAILS = 50;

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

function ResultRow({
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

/**
 * "Mời" on the Users page and the invitation list: addresses, the starting roles when the viewer may assign roles,
 * and the email's language; then one line per address with the link to copy. Sending is the Users plugin's
 * `POST /api/users/invitations`; the server rechecks `invite` (and `assign-role` for roles).
 */
export function InviteDialog({
  open,
  onClose,
  pendingEmails,
  profileHref,
  listHref,
}: {
  readonly open: boolean;
  /** `changed` when at least one invitation was created. */
  readonly onClose: (changed: boolean) => void;
  /** Addresses that already have an open invitation: sending again adds a second one. */
  readonly pendingEmails?: ReadonlySet<string>;
  readonly profileHref?: (userId: string) => string;
  /** Where the full list is, when the dialog opens from another page. */
  readonly listHref?: string;
}): ReactElement {
  const { t } = useTranslation();
  const { locale: current, locales } = useLocale();
  const api = useApiClient();
  const client = useMemo(() => new UsersClient(api), [api]);
  const catalog = useRoleCatalog();
  const canAssign = useUserPermission('assign-role');
  const id = useId();
  const scope = canAssign ? catalog.scope : undefined;
  const [text, setText] = useState('');
  const [roles, setRoles] = useState<UserRoleValue>();
  const [locale, setLocale] = useState<string>();
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [results, setResults] = useState<readonly UserInvitationResult[]>();

  const emails = parseEmailList(text);
  const invalid = emails.filter((email) => !isEmailAddress(email));
  const again = emails.filter((email) =>
    pendingEmails?.has(email.toLowerCase()),
  );
  const tooMany = emails.length > MAX_EMAILS;
  // A new account gets only the roles an invitation carries: start from the scope's default (Member), as creating does.
  const fallback: UserRoleValue =
    scope?.defaultValue ?? (scope?.selection === 'single' ? '' : []);
  const roleValue = roles ?? fallback;
  const roleList =
    typeof roleValue === 'string'
      ? roleValue
        ? [roleValue]
        : []
      : [...roleValue];
  const missingRole = Boolean(scope?.requiredOnCreate) && !roleList.length;
  const emailError = !emails.length
    ? t('userAdmin.invite.errors.empty')
    : invalid.length
      ? t('userAdmin.invite.errors.invalid', {
          emails: invalid.join(', '),
          count: invalid.length,
        })
      : tooMany
        ? t('userAdmin.invite.errors.tooMany', { max: MAX_EMAILS })
        : undefined;
  const changed = Boolean(
    results?.some((result) => result.outcome === 'invited'),
  );

  const reset = () => {
    setText('');
    setRoles(undefined);
    setTouched(false);
    setError(undefined);
    setResults(undefined);
  };
  const close = () => {
    if (busy) return;
    const done = changed;
    reset();
    setLocale(undefined);
    onClose(done);
  };
  const send = async () => {
    setTouched(true);
    if (emailError || missingRole) return;
    setBusy(true);
    setError(undefined);
    try {
      setResults(
        await client.invite({
          emails,
          locale: locale ?? current,
          ...(scope ? { roleScopes: { [scope.key]: roleValue } } : {}),
        }),
      );
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  const refusal = invitationRefusalKey(error);
  const sentCount =
    results?.filter((row) => row.outcome === 'invited' && row.emailSent)
      .length ?? 0;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        className={cn(
          'max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg',
          PHONE_SHEET,
        )}
      >
        <DialogHeader>
          <DialogTitle>
            {results
              ? t('userAdmin.invite.resultTitle')
              : t('userAdmin.invite.title')}
          </DialogTitle>
          <DialogDescription>
            {results
              ? t('userAdmin.invite.resultDescription', {
                  count: results.length,
                  sent: sentCount,
                })
              : t('userAdmin.invite.description')}
          </DialogDescription>
        </DialogHeader>
        {results ? (
          <ul className='flex min-w-0 flex-col gap-2'>
            {results.map((result) => (
              <ResultRow
                key={result.email}
                result={result}
                profileHref={profileHref}
              />
            ))}
            {listHref ? (
              // A third footer button wraps on a phone (styles.css, dialog footer): the list is a text link instead.
              <li className='text-sm'>
                <Link
                  className='inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline sm:min-h-0'
                  to={listHref}
                  onClick={close}
                >
                  {t('userAdmin.invite.openList')}
                </Link>
              </li>
            ) : null}
          </ul>
        ) : (
          <form
            id={`${id}-form`}
            noValidate
            className='flex flex-col gap-4'
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <div className='flex flex-col gap-2'>
              <Label htmlFor={`${id}-emails`}>
                {t('userAdmin.invite.emails')} *
              </Label>
              <Textarea
                id={`${id}-emails`}
                value={text}
                rows={3}
                autoFocus
                inputMode='email'
                autoComplete='off'
                spellCheck={false}
                placeholder={t('userAdmin.invite.emailsPlaceholder')}
                aria-invalid={touched && emailError ? true : undefined}
                aria-describedby={`${id}-emails-hint`}
                disabled={busy}
                onChange={(event) => setText(event.target.value)}
                onBlur={() => text && setTouched(true)}
              />
              <p
                id={`${id}-emails-hint`}
                className={cn(
                  'text-xs',
                  touched && emailError
                    ? 'text-destructive'
                    : 'text-muted-foreground',
                )}
                role={touched && emailError ? 'alert' : undefined}
              >
                {touched && emailError
                  ? emailError
                  : emails.length
                    ? t('userAdmin.invite.count', { count: emails.length })
                    : t('userAdmin.invite.emailsHint')}
              </p>
              {again.length ? (
                <p className='text-xs text-muted-foreground'>
                  {t('userAdmin.invite.again', {
                    emails: again.join(', '),
                    count: again.length,
                  })}
                </p>
              ) : null}
            </div>
            {scope ? (
              <div className='flex flex-col gap-1'>
                <RoleSelection
                  scope={scope}
                  value={roleValue}
                  disabled={busy}
                  onChange={setRoles}
                  error={
                    touched && missingRole
                      ? t('userAdmin.invite.errors.role')
                      : undefined
                  }
                />
                <p className='text-xs text-muted-foreground'>
                  {t('userAdmin.invite.rolesHint')}
                </p>
              </div>
            ) : (
              <p className='text-xs text-muted-foreground'>
                {t('userAdmin.invite.noRoles')}
              </p>
            )}
            {locales.length > 1 ? (
              <div className='flex flex-col gap-2'>
                <Label htmlFor={`${id}-locale`}>
                  {t('userAdmin.invite.language')}
                </Label>
                <Select
                  items={locales.map((item) => ({
                    value: item.locale,
                    label: item.label,
                  }))}
                  value={locale ?? current}
                  onValueChange={(next) => next && setLocale(String(next))}
                  disabled={busy}
                >
                  <SelectTrigger id={`${id}-locale`} className='w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {locales.map((item) => (
                      <SelectItem key={item.locale} value={item.locale}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className='text-xs text-muted-foreground'>
                  {t('userAdmin.invite.languageHint')}
                </p>
              </div>
            ) : null}
            {error ? (
              refusal ? (
                <p role='alert' className='text-sm text-destructive'>
                  {t(refusal)}
                </p>
              ) : (
                <SettingsError error={error} inline />
              )
            ) : null}
          </form>
        )}
        <DialogFooter>
          {results ? (
            <>
              <Button variant='outline' onClick={reset}>
                {t('userAdmin.invite.more')}
              </Button>
              <Button onClick={close}>{t('userAdmin.invite.done')}</Button>
            </>
          ) : (
            <>
              <Button variant='outline' disabled={busy} onClick={close}>
                {t('settings.cancel')}
              </Button>
              <PendingButton type='submit' form={`${id}-form`} busy={busy}>
                {emails.length > 1
                  ? t('userAdmin.invite.submitMany', { count: emails.length })
                  : t('userAdmin.invite.submit')}
              </PendingButton>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
