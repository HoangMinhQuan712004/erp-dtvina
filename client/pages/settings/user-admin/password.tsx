import {
  copyText,
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { UsersClient } from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, Copy, Eye, EyeOff, WandSparkles } from 'lucide-react';
import { useId, useMemo, useState, type ReactElement } from 'react';

import {
  FieldError,
  FieldHint,
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  PersonLead,
} from '#components/overlay';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '#components/ui/input-group';
import { Label } from '#components/ui/label';

import { useUserPermission } from '../hooks.js';
import { SettingsError } from '../shared.js';
import { usePasswordPolicy, type PasswordPolicy } from './hooks.js';
import { generatePassword, refusalKey } from './model.js';

/**
 * A password field with its rule shown before anyone types (F7), a show/hide toggle, a strong-password generator and
 * a copy button (F3). The rule line counts characters while typing and turns into the error after a failed submit.
 */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  policy,
  error,
  required = true,
  disabled = false,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly policy: PasswordPolicy;
  readonly error?: string;
  readonly required?: boolean;
  readonly disabled?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const length = value.length;
  const fits = length >= policy.minLength && length <= policy.maxLength;
  return (
    <div className='flex min-w-0 flex-col gap-1.5'>
      <Label htmlFor={id} className='text-[13px] leading-5'>
        {label}
        {required ? null : (
          <span className='text-xs font-normal text-muted-foreground'>
            {t('overlay.optional')}
          </span>
        )}
      </Label>
      <InputGroup>
        <InputGroupInput
          id={id}
          name='password'
          type={visible ? 'text' : 'password'}
          autoComplete='new-password'
          spellCheck={false}
          value={value}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={`${id}-rule`}
          onChange={(event) => {
            setCopied(false);
            onChange(event.target.value);
          }}
        />
        <InputGroupAddon align='inline-end'>
          <InputGroupButton
            size='icon-xs'
            aria-label={t(
              visible ? 'userAdmin.password.hide' : 'userAdmin.password.show',
            )}
            title={t(
              visible ? 'userAdmin.password.hide' : 'userAdmin.password.show',
            )}
            aria-pressed={visible}
            disabled={disabled}
            onClick={() => setVisible((old) => !old)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </InputGroupButton>
          {/* Shown once there is something to copy: a disabled button would grey the whole group (`has-disabled`). */}
          {value ? (
            <InputGroupButton
              size='icon-xs'
              aria-label={t('userAdmin.password.copy')}
              title={t('userAdmin.password.copy')}
              disabled={disabled}
              onClick={(event) => {
                const container =
                  event.currentTarget.closest<HTMLElement>('[role="dialog"]') ??
                  undefined;
                void copyText(value, { container }).then(setCopied);
              }}
            >
              {copied ? <Check /> : <Copy />}
            </InputGroupButton>
          ) : null}
        </InputGroupAddon>
      </InputGroup>
      <div className='flex flex-wrap items-start justify-between gap-2'>
        {error ? (
          <FieldError id={`${id}-rule`}>{error}</FieldError>
        ) : (
          <FieldHint id={`${id}-rule`}>
            {t('userAdmin.passwordRule', {
              min: policy.minLength,
              max: policy.maxLength,
            })}
            {length > 0 ? (
              <span className={fits ? 'ml-2' : 'ml-2 text-foreground'}>
                {t('userAdmin.password.count', { count: length })}
              </span>
            ) : null}
          </FieldHint>
        )}
        <Button
          type='button'
          variant='ghost'
          size='xs'
          disabled={disabled}
          onClick={() => {
            setVisible(true);
            setCopied(false);
            onChange(
              generatePassword(
                Math.min(Math.max(16, policy.minLength), policy.maxLength),
              ),
            );
          }}
        >
          <WandSparkles />
          {t('userAdmin.password.generate')}
        </Button>
      </div>
      {copied ? (
        <span className='sr-only' role='status'>
          {t('userAdmin.password.copied')}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Đặt lại mật khẩu (F3): a new password typed or generated, and by default the person is signed out everywhere so the
 * old password stops working at once. The plugin cannot force a change at the next sign-in, so the dialog says to hand
 * the password over safely instead.
 */
export function ResetPasswordDialog({
  user,
  open,
  onClose,
}: {
  readonly user: { readonly id: string; readonly name: string };
  readonly open: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const client = useMemo(() => new UsersClient(api), [api]);
  const policy = usePasswordPolicy();
  const submission = useSubmission();
  const id = useId();
  const [password, setPassword] = useState('');
  const canRevoke = useUserPermission('revoke-sessions', user.id);
  const [signOut, setSignOut] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [submitted, setSubmitted] = useState(false);
  const tooShort = password.length < policy.minLength;
  const tooLong = password.length > policy.maxLength;
  const fieldError =
    submitted && (tooShort || tooLong)
      ? t('userAdmin.passwordRule', {
          min: policy.minLength,
          max: policy.maxLength,
        })
      : undefined;
  const close = () => {
    if (busy) return;
    setPassword('');
    setSubmitted(false);
    setError(undefined);
    onClose();
  };
  const run = async () => {
    setSubmitted(true);
    if (tooShort || tooLong) return;
    setBusy(true);
    setError(undefined);
    try {
      const done = await submission.run(
        { action: 'resetPassword', id: user.id },
        async (key) => {
          await client.resetPassword(user.id, password, key);
          return true;
        },
      );
      if (!done) return;
      // Two calls: when signing out fails the password has still changed, and the toast says the old sessions remain.
      let signedOut = true;
      if (signOut && canRevoke)
        await submission
          .run({ action: 'revokeSessions', id: user.id }, async (key) => {
            await client.revokeSessions(user.id, key);
            return true;
          })
          .then((ran) => {
            if (!ran) signedOut = false;
          })
          .catch(() => {
            signedOut = false;
          });
      toaster.show(
        signedOut
          ? {
              type: 'success',
              title: t('userAdmin.password.resetDone', { name: user.name }),
            }
          : {
              type: 'warning',
              title: t('userAdmin.password.resetDone', { name: user.name }),
              description: t('userAdmin.password.signOutFailed'),
            },
      );
      setPassword('');
      setSubmitted(false);
      onClose();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  const refusal = refusalKey(error);
  return (
    <FormDialog
      open={open}
      onClose={close}
      size='md'
      busy={busy}
      dirty={password.length > 0}
      header={
        <OverlayHeader
          lead={<PersonLead id={user.id} name={user.name} />}
          eyebrow={t('userAdmin.actions.resetPassword')}
          title={user.name}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('userAdmin.password.reset'),
            form: `${id}-form`,
            busy,
            pendingLabel: t('settings.saving'),
          }}
          errorCount={fieldError ? 1 : 0}
          changed={password ? [t('userAdmin.password.new')] : undefined}
          onUndo={() => {
            setPassword('');
            setSubmitted(false);
          }}
          note={t('userAdmin.password.resetNote')}
        />
      }
    >
      <form
        id={`${id}-form`}
        noValidate
        className='flex flex-col gap-5'
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
      >
        <FormSection description={t('userAdmin.password.resetHint')}>
          <PasswordField
            id={`${id}-password`}
            label={t('userAdmin.password.new')}
            value={password}
            onChange={setPassword}
            policy={policy}
            error={fieldError}
            disabled={busy}
          />
        </FormSection>
        {canRevoke ? (
          <FormSection
            title={t('userAdmin.password.sessionsGroup')}
            description={t('userAdmin.password.sessionsHint')}
          >
            <div className='flex items-start gap-2.5'>
              <Checkbox
                id={`${id}-signout`}
                checked={signOut}
                disabled={busy}
                onCheckedChange={(next) => setSignOut(next === true)}
              />
              <Label
                htmlFor={`${id}-signout`}
                className='text-[13px] leading-5 font-normal'
              >
                {t('userAdmin.password.signOutEverywhere')}
              </Label>
            </div>
          </FormSection>
        ) : null}
        {error ? (
          refusal ? (
            <Alert variant='destructive'>
              <AlertDescription>{t(refusal)}</AlertDescription>
            </Alert>
          ) : (
            <SettingsError error={error} inline />
          )
        ) : null}
      </form>
    </FormDialog>
  );
}
