import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useState, type ReactElement } from 'react';
import {
  useNavigate,
  useOutletContext,
  useResolvedPath,
  useSearchParams,
} from 'react-router';

import { FeedbackForm } from '#components/feedback-form';
import {
  FormField,
  FormSection,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { ShieldCheck } from 'lucide-react';
import { RouteDialog } from '#components/route-dialog';
import { Input } from '#components/ui/input';
import { toneOf, type IdentityTone } from '#components/tone';
import { Textarea } from '#components/ui/textarea';

import { SettingsError } from '../shared.js';
import { ROLES_PATH, useRoles, useTitle } from './data.js';
import { RolePicker } from './role-assign.js';
import type { PermissionsOutlet } from './index.js';
import { RoleToneField } from './tone-field.js';
import { RoleStartSummary } from './role-start-summary.js';
import { errorKey, type RoleDetail } from './model.js';

// The shared code rule (server/shared/codes.ts, UX review F9): letters a–z or A–Z, digits, ".", "-", "_"; it starts
// with a letter or a digit; at most 64 characters. Unique ignoring case, which only the server can tell.
/** The "Vai trò trống" choice of "Bắt đầu từ…" (a select cannot hold an empty value). */
const BLANK = '__blank';
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;

/** Which part of the rule a code breaks, as the server names it, with the characters it does not take. */
function keyProblem(
  key: string,
): { reason: string; characters?: string } | undefined {
  if (!key) return { reason: 'EMPTY' };
  if (key.length > 64) return { reason: 'TOO_LONG' };
  if (!/^[A-Za-z0-9]/u.test(key)) return { reason: 'BAD_START' };
  const bad = [...new Set(key.replace(/[A-Za-z0-9._-]/gu, ''))];
  if (bad.length)
    return { reason: 'BAD_CHARACTERS', characters: bad.join(' ') };
  return undefined;
}

/**
 * Vai trò mới and Nhân bản vai trò (`roles/new`, `?copy=<key>`): a route dialog over the Vai trò tab. The new role
 * opens on the tab once created; a copy gets the source's permissions and no assignment.
 */
export default function RoleDialog(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const titleOf = useTitle();
  const outlet = useOutletContext<PermissionsOutlet | undefined>();
  const [params] = useSearchParams();
  const parent = useResolvedPath('..').pathname;
  const copy = params.get('copy') ?? undefined;
  const roles = useRoles();
  const source = copy
    ? roles.data?.data.find((role) => role.key === copy)
    : undefined;
  const sourceName = source ? titleOf(source.title, source.key) : (copy ?? '');
  // "Bắt đầu từ…": a blank role, or the permissions of another one (04-tao). A copy link starts on its source.
  const [from, setFrom] = useState<string | null>(copy ?? null);
  const fromRole = from
    ? roles.data?.data.find((role) => role.key === from)
    : undefined;
  const id = useId();
  const formId = `${id}-form`;
  const [key, setKey] = useState('');
  // The code follows the name until someone types a code of their own.
  const [keyTouched, setKeyTouched] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  // Null: the tone hashed from the key (visual-language.md step 5); a copy starts automatic too, so it reads apart.
  const [tone, setTone] = useState<IdentityTone | null>(null);
  // Nhân bản (F24): the copy starts with the source's name and description, and a code suggested from that name.
  const [prefilled, setPrefilled] = useState<string>();
  if (copy && source && prefilled !== copy) {
    setPrefilled(copy);
    setName(t('permissionAdmin.role.dialog.copyName', { name: sourceName }));
    setDescription(source.description ?? '');
  }
  useEffect(() => {
    if (keyTouched || !name.trim()) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void api
        .request<{ data: { code: string } }>({
          path: `erp/codes/suggest?kind=role&name=${encodeURIComponent(name.trim())}`,
        })
        .then((answer) => {
          if (!cancelled) setKey(answer.data.code);
        })
        .catch(() => {});
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [api, keyTouched, name]);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const exists =
    error instanceof ApiClientError && error.reason === 'ROLE_EXISTS';
  // Said under the name it is about, until that name is changed.
  const nameTaken =
    error instanceof ApiClientError && error.reason === 'ROLE_NAME_EXISTS';
  const problem = keyProblem(key);
  const serverProblem =
    error instanceof ApiClientError && error.reason === 'INVALID_ROLE_KEY'
      ? (
          error.payload as {
            error?: {
              fieldViolations?: { reason: string }[];
              metadata?: { characters?: string[] };
            };
          }
        )?.error
      : undefined;
  const keyInvalid = (submitted && Boolean(problem)) || Boolean(serverProblem);
  const keyMessage = serverProblem
    ? t(
        `codes.problems.${serverProblem.fieldViolations?.[0]?.reason ?? 'BAD_CHARACTERS'}`,
        { characters: serverProblem.metadata?.characters?.join(' ') ?? '' },
      )
    : problem
      ? t(`codes.problems.${problem.reason}`, {
          characters: problem.characters ?? '',
        })
      : '';
  const nameMissing = submitted && !name.trim();

  const back = (search: URLSearchParams) => {
    search.delete('copy');
    const text = search.toString();
    return { pathname: parent, search: text ? `?${text}` : '' };
  };

  const save = async () => {
    setSubmitted(true);
    if (!KEY.test(key) || !name.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      const created = await api.request<{ data: RoleDetail }>({
        path: ROLES_PATH,
        method: 'POST',
        json: {
          key,
          title: name.trim(),
          description: description.trim() || null,
          tone,
          ...(from ? { copyFrom: from } : {}),
        },
      });
      toaster.show({
        type: 'success',
        title: t('permissionAdmin.role.dialog.created'),
      });
      outlet?.onRoleCreated(created.data.key);
      const next = new URLSearchParams(params);
      next.set('role', created.data.key);
      next.delete('sub');
      next.delete('tab');
      void navigate(back(next), { replace: true });
    } catch (next) {
      setError(next);
      if (next instanceof ApiClientError && next.reason === 'ROLE_EXISTS')
        document.getElementById(`${id}-key`)?.focus();
      if (next instanceof ApiClientError && next.reason === 'ROLE_NAME_EXISTS')
        document.getElementById(`${id}-name`)?.focus();
    } finally {
      setBusy(false);
    }
  };

  const changed = [
    ...(name.trim() ? [t('permissionAdmin.role.dialog.name')] : []),
    ...(keyTouched && key ? [t('permissionAdmin.role.dialog.key')] : []),
    ...(description.trim()
      ? [t('permissionAdmin.role.dialog.description')]
      : []),
    ...(tone ? [t('permissionAdmin.role.dialog.tone')] : []),
  ];
  const errorCount =
    (nameMissing || nameTaken ? 1 : 0) + (keyInvalid || exists ? 1 : 0);
  const dialogTitle = copy
    ? t('permissionAdmin.role.dialog.copyTitle', { name: sourceName })
    : t('permissionAdmin.role.dialog.createTitle');
  const leave = () =>
    void navigate(back(new URLSearchParams(params)), { replace: true });
  return (
    <RouteDialog
      title={dialogTitle}
      size='md'
      description={
        copy
          ? t('permissionAdmin.role.dialog.copyDescription', {
              name: sourceName,
            })
          : undefined
      }
      header={
        <OverlayHeader
          lead={
            <TileLead icon={ShieldCheck} tone={tone ?? toneOf(key || 'role')} />
          }
          title={dialogTitle}
          description={
            copy
              ? t('permissionAdmin.role.dialog.copyDescription', {
                  name: sourceName,
                })
              : undefined
          }
        />
      }
      status={{
        primary: {
          label: t('permissionAdmin.role.dialog.submit'),
          form: formId,
          busy,
          pendingLabel: t('settings.saving'),
        },
        changed: copy ? [] : changed,
        onUndo: () => {
          setName('');
          setKey('');
          setKeyTouched(false);
          setDescription('');
          setTone(null);
          setSubmitted(false);
          setError(undefined);
        },
        errorCount,
        note: copy
          ? t('permissionAdmin.role.dialog.copyNote')
          : t('permissionAdmin.role.dialog.createNote'),
        onCancel: leave,
      }}
      closeTo={back(new URLSearchParams(params))}
    >
      <FeedbackForm
        id={formId}
        noValidate
        submitting={busy}
        error={exists || nameTaken || serverProblem ? undefined : error}
        errorContent={
          error && !exists && !nameTaken && !serverProblem ? (
            errorKey(error) ? (
              t(errorKey(error)!)
            ) : (
              <SettingsError error={error} inline />
            )
          ) : undefined
        }
        className='flex flex-col gap-5'
        onSubmit={(event) => {
          event.preventDefault();
          // Returned so the overlay knows the save is running and lets its navigation through.
          return save();
        }}
      >
        <FormSection title={t('permissionAdmin.role.dialog.startGroup')}>
          <FormField
            id={`${id}-from`}
            label={t('permissionAdmin.role.dialog.startFrom')}
          >
            <RolePicker
              id={`${id}-from`}
              label={t('permissionAdmin.role.dialog.startFrom')}
              placeholder={t('permissionAdmin.role.dialog.startBlank')}
              className='sm:w-full'
              value={from ?? BLANK}
              disabled={busy}
              choices={[
                {
                  value: BLANK,
                  label: t('permissionAdmin.role.dialog.startBlank'),
                },
                ...(roles.data?.data
                  .filter((role) => !role.unrestricted)
                  .map((role) => ({
                    value: role.key,
                    label: titleOf(role.title, role.key),
                  })) ?? []),
              ]}
              onPick={(next) => setFrom(next && next !== BLANK ? next : null)}
            />
          </FormField>
          {from ? (
            <RoleStartSummary
              from={from}
              name={fromRole ? titleOf(fromRole.title, fromRole.key) : from}
            />
          ) : (
            <p className='text-sm text-muted-foreground'>
              {t('permissionAdmin.role.dialog.startBlankHint')}
            </p>
          )}
        </FormSection>
        <FormSection title={t('permissionAdmin.role.dialog.identityGroup')}>
          <FormField
            id={`${id}-name`}
            label={t('permissionAdmin.role.dialog.name')}
            error={
              nameMissing
                ? t('settings.required')
                : nameTaken
                  ? t('permissionAdmin.errors.ROLE_NAME_EXISTS')
                  : undefined
            }
          >
            <Input
              id={`${id}-name`}
              value={name}
              maxLength={120}
              required
              aria-invalid={nameMissing || nameTaken || undefined}
              onChange={(event) => {
                setName(event.target.value);
                if (nameTaken) setError(undefined);
              }}
            />
          </FormField>
          <FormField
            id={`${id}-key`}
            label={t('permissionAdmin.role.dialog.key')}
            error={
              exists
                ? t('codes.taken')
                : keyInvalid
                  ? `${keyMessage} ${t('codes.rule')}`
                  : undefined
            }
            hint={t('codes.rule')}
          >
            <Input
              id={`${id}-key`}
              value={key}
              maxLength={64}
              required
              autoCapitalize='none'
              spellCheck={false}
              aria-invalid={keyInvalid || exists || undefined}
              onChange={(event) => {
                setKey(event.target.value);
                setKeyTouched(true);
                if (exists || serverProblem) setError(undefined);
              }}
            />
          </FormField>
          <FormField
            id={`${id}-description`}
            label={t('permissionAdmin.role.dialog.description')}
            optional
          >
            <Textarea
              id={`${id}-description`}
              value={description}
              maxLength={1000}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </FormField>
        </FormSection>
        <FormSection>
          <RoleToneField
            id={`${id}-tone`}
            roleKey={key}
            value={tone}
            disabled={busy}
            onChange={setTone}
          />
        </FormSection>
      </FeedbackForm>
    </RouteDialog>
  );
}
