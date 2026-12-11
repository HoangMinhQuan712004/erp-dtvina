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
  type UserRoleValue,
  type UserRoleScopeOption,
} from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { UserPlus } from 'lucide-react';
import {
  Link,
  useLocation,
  useNavigate,
  useOutletContext,
  useParams,
  useResolvedPath,
} from 'react-router';
import { useGoOrigin, useReturnOrigin } from '#lib/return-origin';
import { RouteDialog } from '#components/route-dialog';
import {
  FormField,
  FormSection,
  OverlayHeader,
  PersonLead,
  TileLead,
  type OverlayFooterProps,
} from '#components/overlay';
import { StatusBadge } from '#components/status-badge';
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
import { SettingsError, SettingsLoading } from './shared.js';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { errorDetails, type ErpUser } from './user-admin/model.js';
import { UnitChip, UserStateBadge } from './user-admin/parts.js';
import { usePasswordPolicy, useUnitTone } from './user-admin/hooks.js';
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
      <Label htmlFor={triggerId} className='text-[13px] leading-5'>
        {label}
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

const FIELD_KEYS = ['name', 'username', 'email'] as const;

function UserEditor(): ReactElement {
  const { userId } = useParams();
  const creating = !userId;
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const location = useLocation();
  // Opened from somewhere else (the first setup on the home page): saving or cancelling goes back there.
  const origin = useReturnOrigin();
  const goOrigin = useGoOrigin();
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
  const canCreate = useUserPermission('create');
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
  const formRef = useRef<HTMLFormElement>(null);
  const [unit, setUnit] = useState<{ id: string; title: string } | null>(null);
  const [jobTitle, setJobTitle] = useState('');
  const { session } = useAuthentication();
  const submission = useSubmission({
    scope: `${session?.user.id}:settings:user:${userId}`,
  });
  const [requestBusy, setRequestBusy] = useState(false);
  const busy = requestBusy || submission.submitting;
  // Edit: some of the three fields differ from the saved account. Create: anything typed or picked.
  const savedFields = {
    name: initial?.name ?? '',
    username: initial?.username ?? '',
    email: initial?.email ?? '',
  };
  const changedKeys = creating
    ? []
    : FIELD_KEYS.filter(
        (key) => fields[key].trim() !== savedFields[key].trim(),
      );
  const dirty = creating
    ? Boolean(
        fields.name ||
        fields.username ||
        fields.email ||
        fields.password ||
        unit ||
        jobTitle,
      )
    : changedKeys.length > 0;
  const leave = useSettingsLeave(dirty, busy);
  const [error, setError] = useState<unknown>();
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const policy = usePasswordPolicy();
  const canOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'update',
  }).can;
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
  // What is wrong with a field as it stands, whether or not the form was submitted yet.
  const rule = (name: keyof typeof fields): string | undefined => {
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
  const fieldError = (name: keyof typeof fields): string | undefined => {
    if (!submitted) return;
    return serverErrors[name] || rule(name);
  };
  const save = async (form: HTMLFormElement) => {
    // No roles here (access-redesign.md, "Form tạo người"): a new account opens on its profile's Quyền tab, where roles
    // are given with the one shared assignment component; an existing account's roles are changed there too.
    if (busy || !(creating ? canCreate : canUpdate)) return;
    setSubmitted(true);
    if (
      (['name', 'username', 'email', 'password'] as const).some((name) =>
        rule(name),
      )
    ) {
      // The first field that is wrong takes the cursor, once the errors are drawn.
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    if (data.error || data.loading) return;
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
          }
        : {
            name: fields.name.trim(),
            email: fields.email.trim(),
            username: fields.username.trim() || null,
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
      leave.allow();
      if (creating && origin) {
        void goOrigin(origin);
        return;
      }
      // A new account opens on its profile's Quyền tab, where its roles are given (access-redesign.md).
      void navigate(
        creating
          ? {
              pathname: `${listPath}/${encodeURIComponent(updated.id)}`,
              search: (() => {
                const next = new URLSearchParams(location.search);
                next.set('userTab', 'access');
                return `?${next.toString()}`;
              })(),
            }
          : closeTo,
        { replace: true },
      );
    } catch (next) {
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

  // The head says whose account this is: the person, the state, the primary unit and a fact worth knowing.
  const unitTone = useUnitTone();
  const row = useSettingsData<{ data: readonly ErpUser[] }>(
    `erp/users?pageSize=5&q=${encodeURIComponent(initial?.email ?? '')}`,
    { active: !creating && Boolean(initial?.email) },
  );
  const enriched = row.data?.data.find((item) => item.id === userId);
  const header = creating ? (
    <OverlayHeader
      lead={
        <TileLead icon={UserPlus} tone='blue' label={t('settings.newUser')} />
      }
      eyebrow={t('userAdmin.form.newEyebrow')}
      title={t('settings.newUser')}
    />
  ) : (
    <OverlayHeader
      lead={
        userId && initial ? (
          <PersonLead id={userId} name={initial.name} />
        ) : undefined
      }
      eyebrow={initial ? t('settings.editUser') : undefined}
      title={initial?.name ?? t('settings.editUser')}
      meta={
        initial ? (
          <>
            <UserStateBadge user={initial} size='sm' />
            {enriched?.primaryUnit ? (
              <UnitChip
                id={enriched.primaryUnit.id}
                title={enriched.primaryUnit.title}
                tone={unitTone}
              />
            ) : null}
            {enriched?.lastSignInAt === null ? (
              <StatusBadge tone='info' size='sm'>
                {t('userAdmin.never')}
              </StatusBadge>
            ) : null}
          </>
        ) : undefined
      }
    />
  );
  const errorCount = FIELD_ERROR_KEYS.filter((name) => fieldError(name)).length;
  const status: OverlayFooterProps = {
    primary: {
      label: t(creating ? 'userAdmin.form.createSubmit' : 'settings.save'),
      form: formId,
      busy,
      pendingLabel: t('settings.saving'),
      disabled:
        !allowed ||
        busy ||
        (!creating && (!dirty || data.loading)) ||
        Boolean(data.error),
    },
    changed: changedKeys.map((key) => t(`settings.${key}`)),
    onUndo: () => {
      setDraftFields(undefined);
      setServerErrors({});
      setSubmitted(false);
    },
    errorCount,
    note: creating ? t('userAdmin.form.createNote') : undefined,
    onCancel: () =>
      void (origin ? goOrigin(origin) : navigate(closeTo, { replace: true })),
  };
  const field = (name: (typeof FIELD_KEYS)[number]) => (
    <FormField
      id={`${formId}-${name}`}
      label={t(`settings.${name}`)}
      optional={name === 'username'}
      error={fieldError(name)}
    >
      <Input
        id={`${formId}-${name}`}
        name={name}
        required={name !== 'username'}
        type={name === 'email' ? 'email' : 'text'}
        autoComplete='off'
        disabled={!(creating ? allowed : canUpdate) || busy}
        value={fields[name]}
        data-changed={changedKeys.includes(name) ? 'true' : undefined}
        aria-invalid={Boolean(fieldError(name))}
        aria-describedby={
          fieldError(name) ? `${formId}-${name}-error` : undefined
        }
        onChange={(event) => {
          setDraftFields(() => ({ ...fields, [name]: event.target.value }));
          setServerErrors((old) => ({ ...old, [name]: '' }));
        }}
      />
    </FormField>
  );
  const body = (
    <>
      <SettingsError error={data.error} retry={data.reload} />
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
            className='flex flex-col gap-5'
          >
            <FormSection>{field('name')}</FormSection>
            <FormSection
              title={t('userAdmin.form.signIn')}
              description={t('userAdmin.form.signInHint')}
              columns={2}
            >
              {field('username')}
              {field('email')}
            </FormSection>
            {creating ? (
              <FormSection description={t('userAdmin.form.passwordHint')}>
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
                  }}
                />
              </FormSection>
            ) : null}
            {/* The person's units are edited in the profile's Đơn vị tab; creating picks the primary one here. */}
            {creating && canOrg ? (
              <FormSection
                title={t('userAdmin.form.unitGroup')}
                description={t('userAdmin.form.unitHint')}
                columns={2}
              >
                <FormField
                  id={`${formId}-unit`}
                  label={t('userAdmin.columns.unit')}
                  optional
                >
                  <OrgUnitPicker
                    id={`${formId}-unit`}
                    label={t('userAdmin.columns.unit')}
                    placeholder={t('userAdmin.units.pick')}
                    value={unit?.id ?? null}
                    valueLabel={unit?.title}
                    clearable
                    disabled={busy}
                    onChange={(next, option) =>
                      setUnit(
                        next
                          ? { id: next, title: option?.title ?? next }
                          : null,
                      )
                    }
                  />
                </FormField>
                <FormField
                  id={`${formId}-jobTitle`}
                  label={t('userAdmin.units.jobTitle')}
                  optional
                >
                  <Input
                    id={`${formId}-jobTitle`}
                    name='jobTitle'
                    value={jobTitle}
                    maxLength={100}
                    disabled={!unit || busy}
                    onChange={(event) => setJobTitle(event.target.value)}
                  />
                </FormField>
              </FormSection>
            ) : null}
            {!creating && userId ? (
              <p
                data-slot='overlay-note'
                className='rounded-lg bg-muted px-3 py-2.5 text-12 leading-[1.45] text-muted-foreground'
              >
                {t('userAdmin.form.moreInProfile')}{' '}
                <Link
                  className='text-primary underline-offset-4 hover:underline'
                  to={{
                    pathname: `${listPath}/${encodeURIComponent(userId)}`,
                    search: location.search,
                  }}
                >
                  {t('userAdmin.form.openProfile')}
                </Link>
              </p>
            ) : null}
          </FeedbackForm>
        )
      )}
      {leave.dialog}
    </>
  );
  return (
    <RouteDialog
      title={creating ? t('settings.newUser') : t('settings.editUser')}
      size={creating ? 'lg' : 'md'}
      header={header}
      status={allowed ? status : undefined}
      closeTo={closeTo}
      beforeClose={leave.guard}
    >
      {body}
    </RouteDialog>
  );
}

const FIELD_ERROR_KEYS = ['name', 'username', 'email', 'password'] as const;

export default function UserForm(): ReactElement {
  const { userId } = useParams();
  return <UserEditor key={userId ?? '$new'} />;
}
