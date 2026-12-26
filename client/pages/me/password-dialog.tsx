import { useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { settlePendingDecisions } from '#lib/pending-decisions';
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

import { usePasswordMinLength } from '#hooks/use-password-rule';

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
  const minimum = usePasswordMinLength();
  const short = minimum !== undefined && next.length < minimum;
  // Said in red once the person has left the field or tried to save, not while the first letters are typed.
  const [left, setLeft] = useState(false);
  const [wrongCurrent, setWrongCurrent] = useState(false);
  const strength = passwordStrength(next);
  const close = () => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setError(undefined);
    setWrongCurrent(false);
    setLeft(false);
    setRevokeOthers(true);
    onClose();
  };
  const submit = async () => {
    if (short) {
      setLeft(true);
      return;
    }
    if (next !== confirm) {
      setError(t('personal.security.mismatch'));
      return;
    }
    setPending(true);
    setError(undefined);
    setWrongCurrent(false);
    try {
      // Approvals still waiting go out on the session they were made on (#295).
      await settlePendingDecisions();
      const result = await client.changePassword({
        currentPassword: current,
        newPassword: next,
        revokeOtherSessions: revokeOthers,
      });
      const refusal = result.error as { code?: string } | null;
      if (refusal) {
        if (refusal.code === 'INVALID_PASSWORD') setWrongCurrent(true);
        else setError(t('personal.security.failed'));
        return;
      }
      toaster.show({ type: 'success', title: t('personal.security.changed') });
      onChanged(
        (result.data as { token?: string | null } | null)?.token ?? undefined,
      );
      close();
    } catch {
      setError(t('personal.security.failed'));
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
          errorCount={(error || wrongCurrent ? 1 : 0) + (left && short ? 1 : 0)}
          // A password box has nothing saved to compare with: no "Chưa có thay đổi".
          cleanText=''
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
          onChange={(value) => {
            setCurrent(value);
            setWrongCurrent(false);
          }}
          error={wrongCurrent ? t('personal.security.currentWrong') : undefined}
        />
        <div className='flex flex-col gap-2'>
          <Field
            label={t('personal.security.new')}
            value={next}
            autoComplete='new-password'
            onChange={setNext}
            onLeave={() => setLeft(next.length > 0)}
            hint={
              minimum === undefined
                ? undefined
                : t('personal.security.minLength', { min: minimum })
            }
            invalid={left && short}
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
          done={confirm.length > 0 && !mismatch && !short && !error}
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
  hint,
  invalid = false,
  onLeave,
}: {
  readonly label: string;
  readonly value: string;
  readonly autoComplete: string;
  readonly onChange: (value: string) => void;
  readonly error?: string;
  readonly done?: boolean;
  /** A line that stands under the field; red, with the field, when `invalid`. */
  readonly hint?: string;
  readonly invalid?: boolean;
  readonly onLeave?: () => void;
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
          aria-invalid={Boolean(error) || invalid || undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onBlur={onLeave}
          onChange={(event) => onChange(event.target.value)}
        />
        {done ? (
          <Check
            aria-hidden
            className='text-tone-green-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2'
          />
        ) : null}
      </div>
      {hint ? (
        <p
          id={`${id}-hint`}
          className={cn(
            'text-12',
            invalid ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {hint}
        </p>
      ) : null}
      {error ? (
        <p role='alert' className='text-12 text-destructive'>
          {error}
        </p>
      ) : null}
    </div>
  );
}
