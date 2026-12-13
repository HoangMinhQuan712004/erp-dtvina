import { useApiClient, useSubmission } from '@nocobase/app-client';
import { ApiClientError } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import type {
  ManagedUser,
  UsersClient,
} from '@nocobase/app-plugin-users/client/user-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useId, useRef, useState, type ReactElement } from 'react';

import { FeedbackForm } from '#components/feedback-form';
import { FormField, FormSection, OverlayFooter } from '#components/overlay';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { Input } from '#components/ui/input';

import { useUserPermission } from '../hooks.js';
import { SettingsError } from '../shared.js';
import { usePasswordPolicy } from './hooks.js';
import { errorDetails } from './model.js';
import { PasswordField } from './password.js';

type CreateField = 'name' | 'username' | 'email';

/** What the create form hands to the dialog that frames it. */
export interface CreatePane {
  readonly body: ReactElement;
  readonly footer: ReactElement;
  readonly dirty: boolean;
  readonly busy: boolean;
}

/**
 * The state, body and footer of "Tạo tài khoản ngay" in the "Thêm người" dialog (cai-dat-5-man-v2, 03-them-nguoi-tao):
 * name, sign-in name, email, the password (typed or generated) and, when the viewer may place people, the primary
 * unit. It sends what the full create page sends (`POST erp/users`, then the unit as a second request, so a refusal of
 * the unit leaves the account created and says so) and then hands the new account to `onCreated`, which opens its
 * profile on the Quyền tab. No roles here: they are given there.
 */
export function useCreatePane({
  onCreated,
}: {
  readonly onCreated: (user: ManagedUser, unitFailed: boolean) => void;
}): CreatePane {
  const { t } = useTranslation();
  const api = useApiClient();
  const { session } = useAuthentication();
  const submission = useSubmission({
    scope: `${session?.user.id}:settings:user:add`,
  });
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const policy = usePasswordPolicy();
  const canCreate = useUserPermission('create');
  const canOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'update',
  }).can;
  const [fields, setFields] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
  });
  const [unit, setUnit] = useState<{ id: string; title: string } | null>(null);
  const [requestBusy, setRequestBusy] = useState(false);
  const busy = requestBusy || submission.submitting;
  const [error, setError] = useState<unknown>();
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const rule = (name: keyof typeof fields): string | undefined => {
    if ((name === 'name' || name === 'password') && !fields[name].trim())
      return t('settings.required');
    if (name === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email))
      return t('settings.invalidEmail');
    if (
      name === 'username' &&
      fields.username.trim() &&
      !/^[a-zA-Z0-9_.]{3,30}$/.test(fields.username.trim())
    )
      return t('userAdmin.usernameRule');
    if (
      name === 'password' &&
      (fields.password.length < policy.minLength ||
        fields.password.length > policy.maxLength)
    )
      return t('userAdmin.passwordRule', {
        min: policy.minLength,
        max: policy.maxLength,
      });
    return undefined;
  };
  const fieldError = (name: keyof typeof fields): string | undefined =>
    submitted ? serverErrors[name] || rule(name) : undefined;
  const errorCount = (
    ['name', 'username', 'email', 'password'] as const
  ).filter((name) => fieldError(name)).length;

  // Errors the server names a field for (a taken email or username with who holds it, a password rule).
  const serverFieldErrors = (next: unknown): Record<string, string> => {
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

  const dirty = Boolean(
    fields.name || fields.username || fields.email || fields.password || unit,
  );
  const reset = () => {
    setFields({ name: '', username: '', email: '', password: '' });
    setUnit(null);
    setServerErrors({});
    setSubmitted(false);
    setError(undefined);
  };

  const save = async (form: HTMLFormElement) => {
    if (busy || !canCreate) return;
    setSubmitted(true);
    if ((['name', 'username', 'email', 'password'] as const).some(rule)) {
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setRequestBusy(true);
    setError(undefined);
    setServerErrors({});
    try {
      const input = {
        ...fields,
        name: fields.name.trim(),
        email: fields.email.trim(),
        username: fields.username.trim() || undefined,
      };
      const created = await submission.run(
        { input, unit: unit?.id ?? null },
        (idempotencyKey) =>
          api
            .request<{ data: Awaited<ReturnType<UsersClient['create']>> }>({
              path: 'erp/users',
              method: 'POST',
              headers: { 'Idempotency-Key': idempotencyKey },
              json: input,
            })
            .then(({ data }) => data),
      );
      if (!created) return;
      let unitFailed = false;
      if (unit)
        await api
          .request({
            path: `org/units/${encodeURIComponent(unit.id)}/members`,
            method: 'POST',
            json: { userIds: [created.id], primary: true },
          })
          .catch(() => {
            unitFailed = true;
          });
      onCreated(created, unitFailed);
    } catch (next) {
      const messages = serverFieldErrors(next);
      if (Object.keys(messages).length) {
        setServerErrors(messages);
        const first = Object.keys(messages)[0];
        requestAnimationFrame(() =>
          form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus(),
        );
      } else setError(next);
    } finally {
      setRequestBusy(false);
    }
  };

  const field = (name: CreateField) => (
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
        disabled={!canCreate || busy}
        value={fields[name]}
        aria-invalid={Boolean(fieldError(name))}
        aria-describedby={
          fieldError(name) ? `${formId}-${name}-error` : undefined
        }
        onChange={(event) => {
          const value = event.target.value;
          setFields((old) => ({ ...old, [name]: value }));
          setServerErrors((old) => ({ ...old, [name]: '' }));
        }}
      />
    </FormField>
  );

  return {
    dirty,
    busy,
    body: (
      <FeedbackForm
        aria-busy={busy}
        submitting={busy}
        error={error}
        errorContent={<SettingsError error={error} inline />}
        id={formId}
        ref={formRef}
        noValidate
        className='flex flex-col gap-5'
        onSubmit={(event) => {
          event.preventDefault();
          void save(event.currentTarget);
        }}
      >
        <FormSection columns={2}>
          {field('name')}
          {field('username')}
        </FormSection>
        <FormSection columns={2}>
          {field('email')}
          <PasswordField
            id={`${formId}-password`}
            label={t('settings.password')}
            value={fields.password}
            policy={policy}
            error={fieldError('password')}
            disabled={!canCreate || busy}
            onChange={(value) => {
              setFields((old) => ({ ...old, password: value }));
              setServerErrors((old) => ({ ...old, password: '' }));
            }}
          />
        </FormSection>
        {/* The person's units are edited in the profile's Đơn vị tab; creating picks the primary one here. */}
        {canOrg ? (
          <FormSection
            title={t('userAdmin.form.unitGroup')}
            description={t('userAdmin.form.unitHint')}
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
                    next ? { id: next, title: option?.title ?? next } : null,
                  )
                }
              />
            </FormField>
          </FormSection>
        ) : null}
      </FeedbackForm>
    ),
    footer: (
      <OverlayFooter
        errorCount={errorCount}
        note={t('userAdmin.form.createNote')}
        onUndo={reset}
        primary={{
          label: t('userAdmin.form.createSubmit'),
          form: formId,
          busy,
          pendingLabel: t('settings.saving'),
          disabled: !canCreate || busy,
        }}
      />
    ),
  };
}
