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
import { PendingButton } from '#components/pending-button';
import { PHONE_SHEET } from '#lib/phone-sheet';
import { RouteDialog } from '#components/route-dialog';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import type { IdentityTone } from '#components/tone';
import { Textarea } from '#components/ui/textarea';

import { SettingsError } from '../shared.js';
import { ROLES_PATH, useRoles, useTitle } from './data.js';
import type { PermissionsOutlet } from './index.js';
import { RoleToneField } from './tone-field.js';
import { errorKey, type RoleDetail } from './model.js';

// The shared code rule (server/shared/codes.ts, UX review F9): letters a–z or A–Z, digits, ".", "-", "_"; it starts
// with a letter or a digit; at most 64 characters. Unique ignoring case, which only the server can tell.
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
          ...(copy ? { copyFrom: copy } : {}),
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
    } finally {
      setBusy(false);
    }
  };

  return (
    <RouteDialog
      title={
        copy
          ? t('permissionAdmin.role.dialog.copyTitle', { name: sourceName })
          : t('permissionAdmin.role.dialog.createTitle')
      }
      description={
        copy
          ? t('permissionAdmin.role.dialog.copyDescription', {
              name: sourceName,
            })
          : undefined
      }
      className={PHONE_SHEET}
      closeTo={back(new URLSearchParams(params))}
      footer={
        <>
          <Button
            variant='outline'
            disabled={busy}
            onClick={() =>
              void navigate(back(new URLSearchParams(params)), {
                replace: true,
              })
            }
          >
            {t('settings.cancel')}
          </Button>
          <PendingButton busy={busy} form={formId} type='submit'>
            {t('permissionAdmin.role.dialog.submit')}
          </PendingButton>
        </>
      }
    >
      <FeedbackForm
        id={formId}
        noValidate
        submitting={busy}
        error={exists || serverProblem ? undefined : error}
        errorContent={
          error && !exists && !serverProblem ? (
            errorKey(error) ? (
              t(errorKey(error)!)
            ) : (
              <SettingsError error={error} inline />
            )
          ) : undefined
        }
        className='flex flex-col gap-4'
        onSubmit={(event) => {
          event.preventDefault();
          // Returned so the overlay knows the save is running and lets its navigation through.
          return save();
        }}
      >
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor={`${id}-name`}>
            {t('permissionAdmin.role.dialog.name')} *
          </Label>
          <Input
            id={`${id}-name`}
            value={name}
            maxLength={120}
            required
            aria-invalid={nameMissing || undefined}
            aria-describedby={nameMissing ? `${id}-name-error` : undefined}
            onChange={(event) => setName(event.target.value)}
          />
          {/* The error in words, not only the red border (acceptance review 2026-11-21). */}
          {nameMissing ? (
            <p id={`${id}-name-error`} className='text-sm text-destructive'>
              {t('settings.required')}
            </p>
          ) : null}
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor={`${id}-key`}>
            {t('permissionAdmin.role.dialog.key')}
          </Label>
          <Input
            id={`${id}-key`}
            value={key}
            maxLength={64}
            required
            autoCapitalize='none'
            spellCheck={false}
            aria-invalid={keyInvalid || exists || undefined}
            aria-describedby={`${id}-key-hint`}
            onChange={(event) => {
              setKey(event.target.value);
              setKeyTouched(true);
              if (exists || serverProblem) setError(undefined);
            }}
          />
          <p
            id={`${id}-key-hint`}
            className={
              keyInvalid || exists
                ? 'text-xs text-destructive'
                : 'text-xs text-muted-foreground'
            }
          >
            {exists
              ? t('codes.taken')
              : keyInvalid
                ? `${keyMessage} ${t('codes.rule')}`
                : t('codes.rule')}
          </p>
        </div>
        <div className='flex flex-col gap-1.5'>
          <Label htmlFor={`${id}-description`}>
            {t('permissionAdmin.role.dialog.description')}
          </Label>
          <Textarea
            id={`${id}-description`}
            value={description}
            maxLength={1000}
            rows={3}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
        <RoleToneField
          id={`${id}-tone`}
          roleKey={key}
          value={tone}
          disabled={busy}
          onChange={setTone}
        />
      </FeedbackForm>
    </RouteDialog>
  );
}
