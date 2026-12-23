import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Lock } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { SaveBar, TabBody } from '#components/list-detail';
import { PropertyGroup } from '#components/record-frame/groups';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Kbd } from '#components/ui/kbd';
import { Label } from '#components/ui/label';

import { useUserPermission } from '../hooks.js';
import { SettingsError } from '../shared.js';
import { useFieldMessages } from './hooks.js';
import {
  deletionReasonKey,
  formatDate,
  refusalKey,
  type DeletionRow,
  type ErpUser,
} from './model.js';
import { LastActive, UserStateBadge } from './parts.js';

type Field = 'name' | 'username' | 'email';

/**
 * Tài khoản: name, username and email edited in place (design review), then the account's own facts. Errors land on
 * the field they are about; a duplicate names who holds the value. It renders the tab's body and, only once a field
 * differs from the saved account, the floating `SaveBar` at the foot of the drawer (Chưa lưu, Huỷ, Lưu, Ctrl+S; owner's
 * review rules 5 and 10): no button sits under the fields. A reader sees values, no inputs and no bar (rule 12).
 */
export function AccountTab({
  user,
  lastSignInAt,
  passwordChangedAt,
  onSaved,
  onDirtyChange,
  actions,
  children,
}: {
  /** Drawn after the account's own rows: the short edition puts sessions and departments on this tab. */
  readonly children?: ReactNode;
  readonly user: ErpUser;
  /**
   * What the viewer may do with the account, drawn as the "Mật khẩu và đăng nhập" rows (03-ho-so-tai-khoan-1440.png).
   * A missing callback hides its button; the ⋯ menu of the head keeps the same ways.
   */
  readonly actions?: {
    readonly resetPassword?: () => void;
    readonly lock?: () => void;
    readonly unlock?: () => void;
  };
  /** From the list row; null: never signed in, undefined: not known yet. */
  readonly lastSignInAt?: string | null;
  /** From the list row; null: no change was recorded, undefined: not known yet. */
  readonly passwordChangedAt?: string | null;
  readonly onSaved: () => void;
  /** Whether the fields differ from the saved account, so the drawer asks before closing. */
  readonly onDirtyChange?: (dirty: boolean) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const id = useId();
  const canUpdate = useUserPermission('update', user.id);
  const initial = {
    name: user.name,
    username: user.username ?? '',
    email: user.email,
  };
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const formRef = useRef<HTMLFormElement>(null);
  const messages = useFieldMessages(error);
  // A server message about a field ("this email belongs to …") clears once that field is typed in again.
  const [retyped, setRetyped] = useState<ReadonlySet<Field>>(() => new Set());
  const dirty =
    draft.name !== initial.name ||
    draft.username !== initial.username ||
    draft.email !== initial.email;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  // Ctrl+S (⌘S) saves while there is something to save, as the matrix's SaveBar does.
  const canSave = canUpdate && dirty && !busy;
  useEffect(() => {
    if (!canSave) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      formRef.current?.requestSubmit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canSave]);
  const mac =
    typeof navigator !== 'undefined' &&
    /Mac|iP(hone|ad)/u.test(navigator.platform);
  const empty: Partial<Record<Field, boolean>> = {
    name: !draft.name.trim(),
    email: !draft.email.trim(),
  };
  const [tried, setTried] = useState(false);
  const save = async () => {
    setTried(true);
    if (empty.name || empty.email) return;
    setBusy(true);
    setError(undefined);
    setRetyped(new Set());
    try {
      await api.request({
        path: `erp/users/${encodeURIComponent(user.id)}`,
        method: 'PATCH',
        json: {
          name: draft.name.trim(),
          email: draft.email.trim(),
          username: draft.username.trim() || null,
        },
      });
      toaster.show({
        type: 'success',
        title: t('settings.saved', { name: draft.name.trim() }),
      });
      setTried(false);
      onSaved();
    } catch (next) {
      setError(next);
      requestAnimationFrame(() =>
        formRef.current
          ?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
          ?.focus(),
      );
    } finally {
      setBusy(false);
    }
  };
  const fieldError = (field: Field) =>
    (retyped.has(field) ? undefined : messages[field]) ??
    (tried && empty[field] ? t('userAdmin.form.required') : undefined);
  const fields: { key: Field; label: string; type: string; auto: string }[] = [
    { key: 'name', label: t('settings.name'), type: 'text', auto: 'name' },
    {
      key: 'username',
      label: t('settings.username'),
      type: 'text',
      auto: 'username',
    },
    { key: 'email', label: t('settings.email'), type: 'email', auto: 'email' },
  ];
  const known = Object.keys(messages).length > 0;
  const refusal = refusalKey(error);
  return (
    <>
      <TabBody>
        {/* Two columns that fill the drawer (record-layout.md rule 27): the person's fields on the left, the account's state on the
            right, which has content beyond the "Người" group. Below lg they stack. */}
        <div className='grid gap-x-10 gap-y-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]'>
          <PropertyGroup title={t('userAdmin.account.person')} stacked>
            {canUpdate ? (
              <form
                id={`${id}-form`}
                ref={formRef}
                noValidate
                className='grid gap-4 sm:grid-cols-2'
                onKeyDown={(event) => {
                  if (event.key !== 'Escape' || !dirty || busy) return;
                  event.preventDefault();
                  event.stopPropagation();
                  setDraft(initial);
                  setError(undefined);
                  setTried(false);
                }}
                onSubmit={(event) => {
                  event.preventDefault();
                  void save();
                }}
              >
                {fields.map((field) => {
                  const message = fieldError(field.key);
                  return (
                    <div
                      key={field.key}
                      className={cn(
                        'flex flex-col gap-2',
                        field.key === 'email' && 'sm:col-span-2',
                      )}
                    >
                      <Label htmlFor={`${id}-${field.key}`}>
                        {field.label}
                        {field.key === 'username' ? '' : ' *'}
                      </Label>
                      <Input
                        id={`${id}-${field.key}`}
                        name={field.key}
                        type={field.type}
                        autoComplete='off'
                        value={draft[field.key]}
                        disabled={busy}
                        aria-invalid={Boolean(message) || undefined}
                        aria-describedby={
                          message ? `${id}-${field.key}-error` : undefined
                        }
                        onChange={(event) => {
                          setDraft((old) => ({
                            ...old,
                            [field.key]: event.target.value,
                          }));
                          setRetyped((old) => new Set(old).add(field.key));
                        }}
                      />
                      {message ? (
                        <p
                          id={`${id}-${field.key}-error`}
                          className='text-xs text-destructive'
                        >
                          {message}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
                {error && !known ? (
                  <div className='sm:col-span-2'>
                    {refusal ? (
                      <p role='alert' className='text-sm text-destructive'>
                        {t(refusal)}
                      </p>
                    ) : (
                      <SettingsError error={error} inline />
                    )}
                  </div>
                ) : null}
              </form>
            ) : (
              // Without the update permission the fields are values to read, never inputs (owner's review of 2026-11-24,
              // components.md item 12): label over value, as the facts beside them.
              <div className='flex flex-col gap-4'>
                <dl className='flex flex-col gap-3 text-sm'>
                  {fields.map((field) => (
                    <div
                      key={field.key}
                      className='flex min-w-0 flex-col gap-1'
                    >
                      <dt className='text-xs text-muted-foreground'>
                        {field.label}
                      </dt>
                      <dd className='break-words'>
                        {draft[field.key] || (
                          <span className='text-muted-foreground'>
                            {t('userAdmin.account.notSet')}
                          </span>
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className='text-sm text-muted-foreground'>
                  {t('userAdmin.form.readOnly')}
                </p>
              </div>
            )}
          </PropertyGroup>
          <PropertyGroup title={t('userAdmin.account.status')}>
            <AccountStatus user={user} />
            <FactRow label={t('userAdmin.account.emailVerified')}>
              {user.emailVerified
                ? t('userAdmin.account.yes')
                : t('userAdmin.account.no')}
            </FactRow>
            <FactRow label={t('userAdmin.columns.lastSignIn')}>
              {lastSignInAt === undefined ? (
                '…'
              ) : (
                <LastActive iso={lastSignInAt} />
              )}
            </FactRow>
            {user.disabledAt ? (
              <FactRow label={t('userAdmin.account.disabledAt')}>
                <span className='tabular-nums'>
                  {formatDate(user.disabledAt, i18n.language, true)}
                </span>
              </FactRow>
            ) : null}
            <FactRow label={t('userAdmin.account.id')}>
              <span className='text-12 break-all text-muted-foreground'>
                {user.id}
              </span>
            </FactRow>
          </PropertyGroup>
        </div>
        {actions?.resetPassword || actions?.lock || actions?.unlock ? (
          <PropertyGroup title={t('usersRedo.account.loginTitle')}>
            <div
              data-slot='account-login-rows'
              className='divide-y rounded-lg border text-sm'
            >
              {actions.resetPassword ? (
                <LoginRow
                  title={t('usersRedo.account.password')}
                  hint={passwordLine(t, passwordChangedAt)}
                >
                  <Button
                    variant='outline'
                    size='sm'
                    className='pointer-coarse:h-11'
                    onClick={actions.resetPassword}
                  >
                    {t('userAdmin.actions.resetPassword')}
                  </Button>
                </LoginRow>
              ) : null}
              {user.disabledAt && actions.unlock ? (
                <LoginRow
                  title={t('usersRedo.account.locked')}
                  hint={t('usersRedo.account.lockedHint', {
                    date: formatDate(user.disabledAt, i18n.language, true),
                  })}
                >
                  <Button
                    variant='outline'
                    size='sm'
                    className='pointer-coarse:h-11'
                    onClick={actions.unlock}
                  >
                    {t('userAdmin.actions.enable')}
                  </Button>
                </LoginRow>
              ) : null}
              {!user.disabledAt && actions.lock ? (
                <LoginRow
                  title={t('usersRedo.account.open')}
                  hint={t('usersRedo.account.openHint')}
                >
                  <Button
                    variant='outline'
                    size='sm'
                    className='pointer-coarse:h-11'
                    onClick={actions.lock}
                  >
                    <Lock aria-hidden />
                    {t('usersRedo.account.lock')}
                  </Button>
                </LoginRow>
              ) : null}
            </div>
          </PropertyGroup>
        ) : null}
        {children}
      </TabBody>
      {canUpdate && dirty ? (
        <SaveBar
          title={t('userAdmin.account.unsaved')}
          end={
            <>
              <Button
                variant='secondary'
                className='pointer-coarse:h-10'
                disabled={busy}
                onClick={() => {
                  setDraft(initial);
                  setError(undefined);
                  setTried(false);
                }}
              >
                {t('settingsForm.leave.discard')}
                <Kbd className='pointer-coarse:hidden'>Esc</Kbd>
              </Button>
              <PendingButton
                type='submit'
                form={`${id}-form`}
                busy={busy}
                pendingLabel={t('settings.save')}
                className='pointer-coarse:h-10'
              >
                {t('settings.save')}
                <Kbd className='pointer-coarse:hidden hidden bg-primary-foreground/20 text-primary-foreground sm:inline-flex'>
                  {mac ? '⌘S' : 'Ctrl S'}
                </Kbd>
              </PendingButton>
            </>
          }
        />
      ) : null}
    </>
  );
}

/**
 * Trạng thái tài khoản (design §3.2): the state pill and what can still be done with the account under the "never
 * used" deletion policy (F1), from the server's deletion check when the viewer may delete.
 */
function AccountStatus({ user }: { readonly user: ErpUser }): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const canDelete = useUserPermission('delete', user.id);
  const [check, setCheck] = useState<{ id: string; row?: DeletionRow }>();
  useEffect(() => {
    if (!canDelete) return;
    let live = true;
    api
      .request<{ data: DeletionRow[] }>({
        path: 'erp/users/deletionCheck',
        method: 'POST',
        json: { userIds: [user.id] },
      })
      .then(({ data }) => {
        if (live) setCheck({ id: user.id, row: data[0] });
      })
      .catch(() => {
        // The policy line is extra information; without it the card still shows the state.
        if (live) setCheck({ id: user.id });
      });
    return () => {
      live = false;
    };
  }, [api, canDelete, user.id, user.updatedAt]);
  const row = check?.id === user.id ? check.row : undefined;
  return (
    <div className='flex flex-col gap-1 text-sm'>
      <FactRow label={t('userAdmin.account.stateRow')}>
        <UserStateBadge user={user} size='sm' />
      </FactRow>
      {user.disabledAt ? (
        <p className='text-muted-foreground'>
          {t('userAdmin.account.disabledHint')}
        </p>
      ) : null}
      {row ? (
        <p className='text-muted-foreground'>
          {row.deletable
            ? t('userAdmin.account.deletable')
            : t('userAdmin.account.keepOnly', {
                reasons: row.reasons
                  .map((reason) => t(deletionReasonKey(reason)))
                  .join(', '),
              })}
        </p>
      ) : null}
    </div>
  );
}

/** One row of "Mật khẩu và đăng nhập": what it is and its state on the left, the button that changes it on the right. */
/**
 * The line under "Mật khẩu": how many days ago it changed, from the server's record, or that no change was recorded for
 * an account older than the record. It never guesses a date.
 */
function passwordLine(
  t: ReturnType<typeof useTranslation>['t'],
  changedAt: string | null | undefined,
  now = Date.now(),
): string {
  if (changedAt === undefined) return '…';
  const time = changedAt ? new Date(changedAt).getTime() : Number.NaN;
  if (Number.isNaN(time)) return t('usersRedo.account.passwordNeverRecorded');
  const days = Math.max(0, Math.floor((now - time) / 86_400_000));
  return days === 0
    ? t('usersRedo.account.passwordChangedToday')
    : t('usersRedo.account.passwordChangedDays', { count: days });
}

function LoginRow({
  title,
  hint,
  children,
}: {
  readonly title: string;
  readonly hint: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-3'>
      <div className='flex min-w-0 flex-col'>
        <span className='font-semibold'>{title}</span>
        <span className='text-muted-foreground'>{hint}</span>
      </div>
      <div className='shrink-0'>{children}</div>
    </div>
  );
}

/** One fact: label left, value right (record-layout.md rule 28). */
function FactRow({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='flex min-h-8 items-center justify-between gap-3 text-sm'>
      <span className='text-muted-foreground'>{label}</span>
      <span className='min-w-0 text-right'>{children}</span>
    </div>
  );
}
