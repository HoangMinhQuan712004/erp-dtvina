import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';

import { SaveBar, TabBody } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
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
  onSaved,
  onDirtyChange,
}: {
  readonly user: ErpUser;
  /** From the list row; null: never signed in, undefined: not known yet. */
  readonly lastSignInAt?: string | null;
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
        <div className='grid gap-6 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]'>
          {canUpdate ? (
            <form
              id={`${id}-form`}
              ref={formRef}
              noValidate
              className='flex flex-col gap-4'
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              {fields.map((field) => {
                const message = fieldError(field.key);
                return (
                  <div key={field.key} className='flex flex-col gap-2'>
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
                refusal ? (
                  <p role='alert' className='text-sm text-destructive'>
                    {t(refusal)}
                  </p>
                ) : (
                  <SettingsError error={error} inline />
                )
              ) : null}
            </form>
          ) : (
            // Without the update permission the fields are values to read, never inputs (owner's review of 2026-11-24,
            // components.md item 12): label over value, as the facts beside them.
            <div className='flex flex-col gap-4'>
              <dl className='flex flex-col gap-3 text-sm'>
                {fields.map((field) => (
                  <div key={field.key} className='flex min-w-0 flex-col gap-1'>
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
          <div className='flex flex-col gap-4'>
            <AccountStatus user={user} />
            <dl className='grid content-start gap-3 text-sm sm:grid-cols-2'>
              <div className='flex flex-col gap-1'>
                <dt className='text-xs text-muted-foreground'>
                  {t('userAdmin.account.emailVerified')}
                </dt>
                <dd>
                  {user.emailVerified
                    ? t('userAdmin.account.yes')
                    : t('userAdmin.account.no')}
                </dd>
              </div>
              <div className='flex flex-col gap-1'>
                <dt className='text-xs text-muted-foreground'>
                  {t('userAdmin.columns.created')}
                </dt>
                <dd className='tabular-nums'>
                  {formatDate(user.createdAt, i18n.language, true)}
                </dd>
              </div>
              <div className='flex flex-col gap-1'>
                <dt className='text-xs text-muted-foreground'>
                  {t('userAdmin.columns.lastSignIn')}
                </dt>
                <dd>
                  {lastSignInAt === undefined ? (
                    '…'
                  ) : (
                    <LastActive iso={lastSignInAt} />
                  )}
                </dd>
              </div>
              <div className='flex flex-col gap-1'>
                <dt className='text-xs text-muted-foreground'>
                  {t('userAdmin.account.updated')}
                </dt>
                <dd className='tabular-nums'>
                  {formatDate(user.updatedAt, i18n.language, true)}
                </dd>
              </div>
              {user.disabledAt ? (
                <div className='flex flex-col gap-1'>
                  <dt className='text-xs text-muted-foreground'>
                    {t('userAdmin.account.disabledAt')}
                  </dt>
                  <dd className='tabular-nums'>
                    {formatDate(user.disabledAt, i18n.language, true)}
                  </dd>
                </div>
              ) : null}
              <div className='flex flex-col gap-1 sm:col-span-2'>
                <dt className='text-xs text-muted-foreground'>
                  {t('userAdmin.account.id')}
                </dt>
                <dd className='text-xs break-all text-muted-foreground'>
                  {user.id}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </TabBody>
      {canUpdate && dirty ? (
        <SaveBar
          title={t('userAdmin.account.unsaved')}
          status={t('userAdmin.account.saveShortcut', {
            keys: mac ? '⌘S' : 'Ctrl+S',
          })}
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
                {t('settings.cancel')}
              </Button>
              <PendingButton
                type='submit'
                form={`${id}-form`}
                busy={busy}
                pendingLabel={t('settings.save')}
                className='pointer-coarse:h-10'
              >
                {t('settings.save')}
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
    <section className='flex flex-col gap-2 rounded-lg border bg-card p-4 text-sm'>
      <h2 className='flex flex-wrap items-center gap-2 font-semibold'>
        {t('userAdmin.account.status')}
        <UserStateBadge user={user} size='sm' />
      </h2>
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
    </section>
  );
}
