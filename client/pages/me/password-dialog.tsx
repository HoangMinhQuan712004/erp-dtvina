import { useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, KeyRound } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';

import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { cn } from 'cn';

import { unwrap } from './auth-util.js';
import { passwordStrength } from './password-strength.js';

const STRENGTH_BAR = [
  'bg-destructive',
  'bg-tone-orange',
  'bg-tone-amber',
  'bg-tone-green',
] as const;

/**
 * "Đổi mật khẩu" as a dialog (ca-nhan-v4: it is a rare job, so it is a dialog opened from the Kiểm tra bảo mật row and no
 * longer a form on the page). It states the effect before the person confirms: this device stays signed in and the
 * others named here must sign in again with the new password, with "Đăng xuất các máy khác" on by default.
 */
export function ChangePasswordDialog({
  open,
  otherDevices,
  otherNames,
  onClose,
  onChanged,
}: {
  readonly open: boolean;
  readonly otherDevices: number;
  /** The browsers of the other devices, so the effect names them. */
  readonly otherNames: readonly string[];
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
  const strength = passwordStrength(next);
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
        <div className='flex flex-col gap-2'>
          <Field
            label={t('personal.security.new')}
            value={next}
            autoComplete='new-password'
            onChange={setNext}
          />
          {next ? (
            <div
              data-testid='password-strength'
              className='flex items-center gap-3'
            >
              <span aria-hidden className='grid flex-1 grid-cols-4 gap-1.5'>
                {STRENGTH_BAR.map((tone, index) => (
                  <span
                    key={tone}
                    className={cn(
                      'h-1.5 rounded-full',
                      index < strength ? tone : 'bg-muted',
                    )}
                  />
                ))}
              </span>
              <span className='text-12 font-semibold'>
                {t(`personal.me.check.strength.${strength}`)}
              </span>
            </div>
          ) : null}
        </div>
        <Field
          label={t('personal.security.confirm')}
          value={confirm}
          autoComplete='new-password'
          onChange={setConfirm}
          error={mismatch ? t('personal.security.mismatch') : error}
          done={confirm.length > 0 && !mismatch}
        />
        {otherDevices ? (
          <>
            <label className='text-14 flex items-center gap-2 pointer-coarse:min-h-11'>
              <Checkbox
                checked={revokeOthers}
                onCheckedChange={(value) => setRevokeOthers(value === true)}
              />
              {t('personal.me.check.revokeOthers')}
            </label>
            <p
              data-testid='password-effect'
              className='bg-muted/50 text-13 rounded-md px-3 py-2'
            >
              {revokeOthers
                ? t('personal.me.check.effectRevoke', {
                    names: otherNames.join(', '),
                    count: otherDevices,
                  })
                : t('personal.me.check.effectKeep')}
            </p>
          </>
        ) : null}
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
  done = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly autoComplete: string;
  readonly onChange: (value: string) => void;
  readonly error?: string;
  readonly done?: boolean;
}): ReactElement {
  const id = useId();
  return (
    <div className='flex flex-col gap-1.5'>
      <Label htmlFor={id} className='text-13 leading-5'>
        {label}
      </Label>
      <div className='relative'>
        <Input
          id={id}
          type='password'
          value={value}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error) || undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        {done ? (
          <Check
            aria-hidden
            className='text-tone-green-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2'
          />
        ) : null}
      </div>
      {error ? (
        <p role='alert' className='text-12 text-destructive'>
          {error}
        </p>
      ) : null}
    </div>
  );
}
