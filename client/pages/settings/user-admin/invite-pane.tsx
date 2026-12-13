import { useApiClient } from '@nocobase/app-client';
import {
  UsersClient,
  isEmailAddress,
  parseEmailList,
  type UserInvitationResult,
  type UserRoleValue,
} from '@nocobase/app-plugin-users/client/user-client';
import { useLocale, useTranslation } from '@nocobase/i18n/client';
import { MailPlus } from 'lucide-react';
import { useId, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  FieldHint,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Textarea } from '#components/ui/textarea';

import { useUserPermission } from '../hooks.js';
import { SettingsError } from '../shared.js';
import { RoleSelection } from '../user-form.js';
import { useRoleCatalog } from './hooks.js';
import { invitationRefusalKey } from './invitations-model.js';
import { ResultRow } from './invite-parts.js';

/** The most addresses one invitation request takes; the plugin sends them one by one within its time budget. */
const MAX_EMAILS = 50;

/** What the invitation form hands to whatever frames it: a dialog of its own, or the "Thêm người" dialog. */
export interface InvitePane {
  readonly header: ReactElement;
  readonly body: ReactElement;
  readonly footer: ReactElement;
  readonly dirty: boolean;
  readonly busy: boolean;
  /** The result list is showing: the invitations were sent. */
  readonly results: boolean;
  /** Closes through `onClose(changed)` and forgets what was typed. */
  readonly close: () => void;
}

/**
 * The state, body and footer of the invitation form. `InviteDialog` frames them in a dialog of its own; the "Thêm
 * người" dialog frames the same pieces next to the create form, so both ways live in one dialog.
 */
export function useInvitePane({
  onClose,
  pendingEmails,
  profileHref,
  listHref,
}: {
  /** `changed` when at least one invitation was created. */
  readonly onClose: (changed: boolean) => void;
  readonly pendingEmails?: ReadonlySet<string>;
  readonly profileHref?: (userId: string) => string;
  readonly listHref?: string;
}): InvitePane {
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

  const errorCount = touched
    ? Number(Boolean(emailError)) + Number(missingRole)
    : 0;
  return {
    header: (
      <OverlayHeader
        lead={
          <TileLead
            icon={MailPlus}
            tone='blue'
            label={t('userAdmin.invite.title')}
          />
        }
        eyebrow={t('userAdmin.invite.eyebrow')}
        title={
          results
            ? t('userAdmin.invite.resultTitle')
            : t('userAdmin.invite.title')
        }
        description={
          results
            ? t('userAdmin.invite.resultDescription', {
                count: results.length,
                sent: sentCount,
              })
            : t('userAdmin.invite.description')
        }
      />
    ),
    footer: results ? (
      <OverlayFooter
        cleanText={t('userAdmin.invite.resultDescription', {
          count: results.length,
          sent: sentCount,
        })}
        cancelLabel={t('userAdmin.invite.more')}
        onCancel={reset}
        primary={{ label: t('userAdmin.invite.done'), onClick: close }}
      />
    ) : (
      <OverlayFooter
        errorCount={errorCount}
        changed={text.trim() ? [t('userAdmin.invite.emails')] : undefined}
        onUndo={reset}
        primary={{
          label:
            emails.length > 1
              ? t('userAdmin.invite.submitMany', { count: emails.length })
              : t('userAdmin.invite.submit'),
          form: `${id}-form`,
          busy,
          pendingLabel: t('userAdmin.invite.sending'),
        }}
      />
    ),
    body: (
      <>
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
              // A third footer button wraps on a phone: the list is a text link instead.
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
            className='flex flex-col gap-5'
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <FormSection description={t('userAdmin.invite.description')}>
              <FormField
                id={`${id}-emails`}
                label={t('userAdmin.invite.emails')}
                error={touched ? emailError : undefined}
                hint={
                  emails.length
                    ? t('userAdmin.invite.count', { count: emails.length })
                    : t('userAdmin.invite.emailsHint')
                }
              >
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
                  aria-describedby={
                    touched && emailError
                      ? `${id}-emails-error`
                      : `${id}-emails-hint`
                  }
                  disabled={busy}
                  onChange={(event) => setText(event.target.value)}
                  onBlur={() => text && setTouched(true)}
                />
              </FormField>
              {again.length ? (
                <FieldHint>
                  {t('userAdmin.invite.again', {
                    emails: again.join(', '),
                    count: again.length,
                  })}
                </FieldHint>
              ) : null}
            </FormSection>
            <FormSection
              title={t('userAdmin.invite.rolesGroup')}
              description={
                scope
                  ? t('userAdmin.invite.rolesHint')
                  : t('userAdmin.invite.noRoles')
              }
            >
              {scope ? (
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
              ) : null}
            </FormSection>
            {locales.length > 1 ? (
              <FormSection
                title={t('userAdmin.invite.language')}
                description={t('userAdmin.invite.languageHint')}
              >
                <Select
                  items={locales.map((item) => ({
                    value: item.locale,
                    label: item.label,
                  }))}
                  value={locale ?? current}
                  onValueChange={(next) => next && setLocale(String(next))}
                  disabled={busy}
                >
                  <SelectTrigger
                    id={`${id}-locale`}
                    aria-label={t('userAdmin.invite.language')}
                    className='w-full'
                  >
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
              </FormSection>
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
      </>
    ),
    dirty: !results && text.trim() !== '',
    busy,
    results: Boolean(results),
    close,
  };
}
