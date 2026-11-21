import { PendingButton } from '#components/pending-button';
import { cn } from '#lib/utils';
import { PHONE_SHEET } from '#lib/phone-sheet';
import { FeedbackForm } from '#components/feedback-form';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useSubmission } from '@nocobase/app-client';
import {
  useSettingsLeave,
  useSettingsData,
  useUserPermission,
} from './hooks.js';
import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import {
  type UsersClient,
  type ManagedUser,
  type UsersOptions,
  type UserRoleValue,
  type UserRoleScopeOption,
} from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import {
  useLocation,
  useNavigate,
  useOutletContext,
  useParams,
  useResolvedPath,
} from 'react-router';
import { RouteDialog } from '#components/route-dialog';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import {
  Combobox,
  ComboboxTrigger,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
  ComboboxEmpty,
} from '#components/ui/combobox';
import { ConfirmAction, SettingsError, SettingsLoading } from './shared.js';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { errorDetails } from './user-admin/model.js';
import { usePasswordPolicy } from './user-admin/hooks.js';
import { PasswordField } from './user-admin/password.js';

export function RoleSelection({
  scope,
  value,
  onChange,
  disabled = false,
  id,
  error,
}: {
  readonly scope: UserRoleScopeOption;
  readonly value: UserRoleValue;
  readonly onChange: (value: UserRoleValue) => void;
  readonly disabled?: boolean;
  readonly id?: string;
  readonly error?: string;
}): ReactElement {
  const { t } = useTranslation();
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const label = scope.labelI18nKey
    ? t(scope.labelI18nKey, {
        ns: scope.labelI18nNs,
        defaultValue: scope.label,
      })
    : scope.label;
  const text = (option: UserRoleScopeOption['options'][number]) =>
    option.labelI18nKey
      ? t(option.labelI18nKey, {
          ns: option.labelI18nNs,
          defaultValue: option.label,
        })
      : option.label;
  const selected =
    typeof value === 'string' ? (value ? [value] : []) : [...value];
  const items = [
    ...scope.options.map((option) => option.value),
    ...selected.filter(
      (key) => !scope.options.some((option) => option.value === key),
    ),
  ];
  const itemLabel = (key: string) => {
    const option = scope.options.find((item) => item.value === key);
    return option ? text(option) : key;
  };
  const locked =
    disabled ||
    (scope.selection === 'single' &&
      scope.options.some(
        (option) =>
          selected.includes(option.value) && option.removable === false,
      ));
  const summary = selected.length
    ? selected.map(itemLabel).join(', ')
    : t('settings.selectRoles');
  return (
    <div className='flex flex-col gap-2'>
      <Label htmlFor={triggerId}>
        {label}
        {scope.requiredOnCreate ? ' *' : ''}
      </Label>
      <Combobox
        items={items}
        itemToStringLabel={itemLabel}
        multiple={scope.selection === 'multiple'}
        value={scope.selection === 'single' ? (selected[0] ?? null) : selected}
        disabled={locked}
        onValueChange={(next) => {
          const proposed =
            next === null ? [] : typeof next === 'string' ? [next] : next;
          if (
            scope.options.some(
              (option) =>
                (selected.includes(option.value) &&
                  !proposed.includes(option.value) &&
                  option.removable === false) ||
                (!selected.includes(option.value) &&
                  proposed.includes(option.value) &&
                  option.assignable === false),
            )
          )
            return;
          onChange(
            scope.selection === 'single' ? (proposed[0] ?? '') : proposed,
          );
        }}
      >
        <ComboboxTrigger
          id={triggerId}
          aria-label={label}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${triggerId}-error` : undefined}
          disabled={locked}
          render={
            <Button
              variant='outline'
              className='w-full justify-between font-normal'
            />
          }
        >
          <span className='min-w-0 truncate' title={summary}>
            {summary}
          </span>
        </ComboboxTrigger>
        <ComboboxContent>
          <ComboboxInput
            aria-label={t('settings.searchRoles')}
            placeholder={t('settings.searchRoles')}
            showTrigger={false}
          />
          <ComboboxEmpty>{t('settings.noRolesFound')}</ComboboxEmpty>
          <ComboboxList>
            {(key: string) => {
              const option = scope.options.find((item) => item.value === key);
              return (
                <ComboboxItem
                  key={key}
                  value={key}
                  disabled={
                    selected.includes(key)
                      ? option?.removable === false
                      : option?.assignable === false
                  }
                >
                  <span className='min-w-0 whitespace-normal break-words'>
                    {itemLabel(key)}
                  </span>
                </ComboboxItem>
              );
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {scope.key === 'app' && selected.length === 0 && (
        <p className='text-sm text-muted-foreground'>
          {t('settings.noRoleAccess')}
        </p>
      )}
    </div>
  );
}

function UserEditor(): ReactElement {
  const { userId } = useParams();
  const creating = !userId;
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const location = useLocation();
  const parent = useOutletContext<{
    reload: (updated?: ManagedUser) => void;
  }>();
  const data = useSettingsData<{ data: ManagedUser }>(
    userId ? `users/${encodeURIComponent(userId)}` : 'users/options',
  );
  const missingRef = useRef<unknown>(undefined);
  useEffect(() => {
    if (
      data.error instanceof ApiClientError &&
      data.error.status === 404 &&
      missingRef.current !== data.error
    ) {
      missingRef.current = data.error;
      parent.reload();
    }
  }, [data.error, parent]);
  const options = useSettingsData<{ data: UsersOptions }>('users/options');
  const canCreate = useUserPermission('create');
  const canAssign = useUserPermission('assign-role', userId ?? '*');
  const canUpdate = useUserPermission('update', userId ?? '*');
  const [draftFields, setDraftFields] = useState<{
    name: string;
    username: string;
    email: string;
    password: string;
  }>();
  const initial = !creating ? data.data?.data : undefined;
  const fields = draftFields ?? {
    name: initial?.name ?? '',
    username: initial?.username ?? '',
    email: initial?.email ?? '',
    password: '',
  };
  const [roleDraft, setRoleDraft] = useState<Record<string, UserRoleValue>>({});
  const defaults = creating
    ? Object.fromEntries(
        (options.data?.data.roleScopes ?? [])
          .filter((scope) => scope.defaultValue !== undefined)
          .map((scope) => [scope.key, scope.defaultValue!]),
      )
    : {};
  const roles = { ...defaults, ...(initial?.roleScopes ?? {}), ...roleDraft };
  const changedRoles = Object.fromEntries(
    Object.entries(roleDraft).filter(
      ([key, value]) =>
        JSON.stringify(value) !==
        JSON.stringify(
          initial?.roleScopes[key] ?? (typeof value === 'string' ? '' : []),
        ),
    ),
  );
  const removedRoles = (options.data?.data.roleScopes ?? []).flatMap(
    (scope) => {
      const before = initial?.roleScopes[scope.key] ?? [];
      const after = roles[scope.key] ?? [];
      return (typeof before === 'string' ? [before] : before)
        .filter(
          (key) => !(typeof after === 'string' ? [after] : after).includes(key),
        )
        .map((key) => {
          const option = scope.options.find((item) => item.value === key);
          return option?.labelI18nKey
            ? t(option.labelI18nKey, {
                ns: option.labelI18nNs,
                defaultValue: option.label,
              })
            : (option?.label ?? key);
        });
    },
  );
  const [confirmRoles, setConfirmRoles] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [dirty, setDirty] = useState(false);
  const { session } = useAuthentication();
  const submission = useSubmission({
    scope: `${session?.user.id}:settings:user:${userId}`,
  });
  const [requestBusy, setRequestBusy] = useState(false);
  const busy = requestBusy || submission.submitting;
  const leave = useSettingsLeave(dirty, busy);
  const [error, setError] = useState<unknown>();
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const policy = usePasswordPolicy();
  const canOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'update',
  }).can;
  const [unit, setUnit] = useState<{ id: string; title: string } | null>(null);
  const [jobTitle, setJobTitle] = useState('');
  // Errors the server names a field for (409 duplicates with the holder, 400 password rule): shown under that field.
  const fieldErrorsOf = (next: unknown): Record<string, string> => {
    if (!(next instanceof ApiClientError)) return {};
    const { violations, metadata } = errorDetails(next);
    const holders = (metadata.holders ?? {}) as Record<
      string,
      { name?: string } | null | undefined
    >;
    const result: Record<string, string> = {};
    if (
      next.reason === 'PASSWORD_TOO_SHORT' ||
      next.reason === 'PASSWORD_TOO_LONG'
    )
      result.password = t('userAdmin.passwordRule', {
        min: policy.minLength,
        max: policy.maxLength,
      });
    for (const violation of violations) {
      const field = violation.field;
      if (field !== 'email' && field !== 'username') continue;
      if (violation.reason === 'USERNAME_INVALID') {
        result.username = t('userAdmin.usernameRule');
        continue;
      }
      const holder = holders[field]?.name;
      result[field] = holder
        ? t(
            field === 'email'
              ? 'userAdmin.errors.USER_EMAIL_CONFLICT'
              : 'userAdmin.errors.USER_USERNAME_CONFLICT',
            { name: holder },
          )
        : t('userAdmin.errors.identityReserved');
    }
    if (!Object.keys(result).length && next.reason === 'USER_IDENTITY_CONFLICT')
      result.email = t('settings.identityConflict');
    return result;
  };

  const listPath = useResolvedPath('..').pathname;
  const closeTo = { pathname: listPath, search: location.search };
  const fieldError = (name: keyof typeof fields): string | undefined => {
    if (!submitted) return;
    if (serverErrors[name]) return serverErrors[name];
    if (
      (name === 'name' || (name === 'password' && creating)) &&
      !fields[name].trim()
    )
      return t('settings.required');
    if (name === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email))
      return t('settings.invalidEmail');
    // The Authentication plugin's username rule; the server answers the same as a field violation.
    if (
      name === 'username' &&
      fields.username.trim() &&
      !/^[a-zA-Z0-9_.]{3,30}$/.test(fields.username.trim())
    )
      return t('userAdmin.usernameRule');
    if (
      name === 'password' &&
      creating &&
      (fields.password.length < policy.minLength ||
        fields.password.length > policy.maxLength)
    )
      return t('userAdmin.passwordRule', {
        min: policy.minLength,
        max: policy.maxLength,
      });
    return;
  };
  const save = async (form: HTMLFormElement, confirmed = false) => {
    // Creating needs only `create`; the role picker shows (and roles are sent) only for someone who may assign them.
    // Roles of an existing account are changed in its profile's Roles tab, not here (acceptance review 2026-11-21).
    if (busy || !(creating ? canCreate : canUpdate)) return;
    setSubmitted(true);
    if (
      !fields.name.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email) ||
      (creating &&
        (fields.password.length < policy.minLength ||
          fields.password.length > policy.maxLength))
    ) {
      form.querySelector<HTMLInputElement>('input:invalid')?.focus();
      return;
    }
    if (
      data.error ||
      data.loading ||
      (canAssign && (options.loading || options.error || !options.data))
    )
      return;
    if (creating && canAssign) {
      const missing = (options.data?.data.roleScopes ?? []).filter(
        (scope) => scope.requiredOnCreate && !roles[scope.key]?.length,
      );
      if (missing.length) {
        setServerErrors(
          Object.fromEntries(
            missing.map((scope) => [scope.key, t('settings.required')]),
          ),
        );
        document
          .getElementById(
            `${formId}-roles-${encodeURIComponent(missing[0].key)}`,
          )
          ?.focus();
        return;
      }
    }
    if (!creating && !canUpdate && Object.keys(changedRoles).length === 0)
      return;
    if (!creating && removedRoles.length > 0 && !confirmed) {
      setConfirmRoles(true);
      return;
    }
    setRequestBusy(true);
    setError(undefined);
    setServerErrors({});
    try {
      const input = creating
        ? {
            ...fields,
            name: fields.name.trim(),
            email: fields.email.trim(),
            ...(fields.username.trim()
              ? { username: fields.username.trim() }
              : { username: undefined }),
            ...(canAssign ? { roleScopes: roles } : {}),
          }
        : {
            ...(canUpdate
              ? {
                  name: fields.name.trim(),
                  email: fields.email.trim(),
                  username: fields.username.trim() || null,
                }
              : {}),
            ...(canAssign && Object.keys(changedRoles).length
              ? { roleScopes: changedRoles }
              : {}),
          };
      // The application's account routes wrap the Users plugin's and answer a taken email or username per field, naming
      // who holds it (UX review F7); the body and the key are the same as the plugin's.
      const updated = await submission.run(
        { userId, creating, input },
        (idempotencyKey) =>
          api
            .request<{ data: Awaited<ReturnType<UsersClient['create']>> }>({
              path: creating
                ? 'erp/users'
                : `erp/users/${encodeURIComponent(userId)}`,
              method: creating ? 'POST' : 'PATCH',
              headers: { 'Idempotency-Key': idempotencyKey },
              json: input,
            })
            .then(({ data }) => data),
      );
      if (!updated) return;
      setDirty(false);
      // The primary unit chosen on creation: a second request, so a refusal leaves the account created and says so.
      let unitFailed = false;
      if (creating && unit)
        await api
          .request({
            path: `org/units/${encodeURIComponent(unit.id)}/members`,
            method: 'POST',
            json: {
              userIds: [updated.id],
              primary: true,
              ...(jobTitle.trim() ? { title: jobTitle.trim() } : {}),
            },
          })
          .catch(() => {
            unitFailed = true;
          });
      parent.reload(updated);
      toaster.show({
        type: unitFailed ? 'warning' : 'success',
        title: t(creating ? 'settings.created' : 'settings.saved', {
          name: fields.name,
        }),
        ...(unitFailed ? { description: t('userAdmin.form.unitFailed') } : {}),
      });
      setConfirmRoles(false);
      leave.allow();
      // A new account opens on its profile, where units, roles and sessions continue (design.md §3.3).
      void navigate(
        creating
          ? {
              pathname: `${listPath}/${encodeURIComponent(updated.id)}`,
              search: location.search,
            }
          : closeTo,
        { replace: true },
      );
    } catch (next) {
      setConfirmRoles(false);
      const fieldMessages = fieldErrorsOf(next);
      if (Object.keys(fieldMessages).length) {
        setServerErrors(fieldMessages);
        const first = Object.keys(fieldMessages)[0];
        requestAnimationFrame(() =>
          form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus(),
        );
      } else {
        setError(next);
      }
    } finally {
      setRequestBusy(false);
    }
  };
  const allowed = creating ? canCreate : canUpdate;
  const formId = creating ? 'new-user' : 'edit-user';
  const focusedRef = useRef(false);
  useEffect(() => {
    if (creating || data.loading || data.error || focusedRef.current) return;
    focusedRef.current = true;
    const frame = requestAnimationFrame(() =>
      document.getElementById(`${formId}-name`)?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [creating, data.error, data.loading, formId]);
  const actions = (
    <>
      <Button
        variant='outline'
        disabled={busy}
        onClick={() => void navigate(closeTo, { replace: true })}
      >
        {t('settings.cancel')}
      </Button>
      {allowed && (
        <PendingButton
          busy={busy}
          pendingLabel={t('settings.saving')}
          form={formId}
          type='submit'
          disabled={
            busy ||
            (!creating &&
              (!dirty ||
                (!canUpdate && Object.keys(changedRoles).length === 0))) ||
            Boolean(data.error) ||
            (!creating &&
              (data.loading ||
                (canAssign &&
                  (options.loading ||
                    Boolean(options.error) ||
                    !options.data)))) ||
            (creating &&
              canAssign &&
              (options.loading || Boolean(options.error) || !options.data))
          }
        >
          {t(creating ? 'settings.create' : 'settings.save')}
        </PendingButton>
      )}
    </>
  );
  const body = (
    <>
      <SettingsError error={data.error} retry={data.reload} />
      <SettingsError error={options.error} retry={options.reload} />
      {!creating && data.loading ? (
        <SettingsLoading />
      ) : (
        !data.error && (
          <FeedbackForm
            aria-busy={busy}
            submitting={busy}
            error={error}
            errorContent={<SettingsError error={error} inline />}
            id={formId}
            ref={formRef}
            onSubmit={(event) => {
              event.preventDefault();
              void save(event.currentTarget);
            }}
            noValidate
            className='flex flex-col gap-4'
          >
            {(['name', 'username', 'email'] as (keyof typeof fields)[]).map(
              (name) => (
                <div key={name} className='flex flex-col gap-2'>
                  <Label htmlFor={`${formId}-${name}`}>
                    {t(`settings.${name}`)}
                    {name !== 'username' ? ' *' : ''}
                  </Label>
                  <Input
                    id={`${formId}-${name}`}
                    name={name}
                    required={name !== 'username'}
                    type={
                      name === 'password'
                        ? 'password'
                        : name === 'email'
                          ? 'email'
                          : 'text'
                    }
                    autoComplete={name === 'password' ? 'new-password' : 'off'}
                    disabled={!(creating ? allowed : canUpdate) || busy}
                    value={fields[name]}
                    aria-invalid={Boolean(fieldError(name))}
                    aria-describedby={
                      fieldError(name) ? `${formId}-${name}-error` : undefined
                    }
                    onChange={(event) => {
                      setDraftFields(() => ({
                        ...fields,
                        [name]: event.target.value,
                      }));
                      setServerErrors((old) => ({ ...old, [name]: '' }));
                      setDirty(true);
                    }}
                  />
                  {fieldError(name) && (
                    <p
                      data-feedback-field-error
                      id={`${formId}-${name}-error`}
                      className='text-xs text-destructive'
                    >
                      {fieldError(name)}
                    </p>
                  )}
                </div>
              ),
            )}
            {creating ? (
              <PasswordField
                id={`${formId}-password`}
                label={t('settings.password')}
                value={fields.password}
                policy={policy}
                error={fieldError('password')}
                disabled={!allowed || busy}
                onChange={(value) => {
                  setDraftFields(() => ({ ...fields, password: value }));
                  setServerErrors((old) => ({ ...old, password: '' }));
                  setDirty(true);
                }}
              />
            ) : null}
            {(creating && canAssign
              ? (options.data?.data.roleScopes ?? [])
              : []
            ).map((scope) => (
              <div key={scope.key}>
                <RoleSelection
                  scope={scope}
                  id={`${formId}-roles-${encodeURIComponent(scope.key)}`}
                  error={serverErrors[scope.key]}
                  disabled={!canAssign || busy}
                  value={
                    roles[scope.key] ?? (scope.selection === 'single' ? '' : [])
                  }
                  onChange={(value) => {
                    setRoleDraft((old) => ({ ...old, [scope.key]: value }));
                    setServerErrors((old) => ({ ...old, [scope.key]: '' }));
                    setDirty(true);
                  }}
                />
                {serverErrors[scope.key] && (
                  <p
                    data-feedback-field-error
                    id={`${formId}-roles-${encodeURIComponent(scope.key)}-error`}
                    className='text-xs text-destructive'
                  >
                    {serverErrors[scope.key]}
                  </p>
                )}
              </div>
            ))}
            {/* The person's units are edited in the profile's Đơn vị tab; creating picks the primary one here. */}
            {creating && canOrg ? (
              <div className='grid gap-4 sm:grid-cols-2'>
                <div className='flex flex-col gap-2'>
                  <Label htmlFor={`${formId}-unit`}>
                    {t('userAdmin.columns.unit')}
                  </Label>
                  <OrgUnitPicker
                    id={`${formId}-unit`}
                    label={t('userAdmin.columns.unit')}
                    placeholder={t('userAdmin.units.pick')}
                    value={unit?.id ?? null}
                    valueLabel={unit?.title}
                    clearable
                    disabled={busy}
                    onChange={(next, option) => {
                      setUnit(
                        next
                          ? { id: next, title: option?.title ?? next }
                          : null,
                      );
                      setDirty(true);
                    }}
                  />
                </div>
                <div className='flex flex-col gap-2'>
                  <Label htmlFor={`${formId}-jobTitle`}>
                    {t('userAdmin.units.jobTitle')}
                  </Label>
                  <Input
                    id={`${formId}-jobTitle`}
                    name='jobTitle'
                    value={jobTitle}
                    maxLength={100}
                    disabled={!unit || busy}
                    onChange={(event) => {
                      setJobTitle(event.target.value);
                      setDirty(true);
                    }}
                  />
                </div>
              </div>
            ) : null}
          </FeedbackForm>
        )
      )}
      {leave.dialog}
    </>
  );
  if (!creating)
    return (
      <RouteDialog
        title={t('settings.editUser')}
        description={initial?.name}
        className={cn('sm:max-w-md', PHONE_SHEET)}
        closeTo={closeTo}
        beforeClose={leave.guard}
        footer={actions}
      >
        {body}
        <ConfirmAction
          open={confirmRoles}
          title={t('settings.revokeRoleTitle', { name: fields.name })}
          description={`${t('settings.revokeRoleHint')} ${removedRoles.join(', ')}`}
          confirmLabel={t('settings.save')}
          busy={busy}
          onCancel={() => setConfirmRoles(false)}
          onConfirm={() => {
            if (formRef.current) void save(formRef.current, true);
          }}
        />
      </RouteDialog>
    );
  return (
    <RouteDialog
      title={t('settings.newUser')}
      className={cn('sm:max-w-xl', PHONE_SHEET)}
      closeTo={closeTo}
      beforeClose={leave.guard}
      footer={actions}
    >
      {body}
    </RouteDialog>
  );
}

export default function UserForm(): ReactElement {
  const { userId } = useParams();
  return <UserEditor key={userId ?? '$new'} />;
}
