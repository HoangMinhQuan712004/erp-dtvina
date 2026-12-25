import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useId, useState, type ReactElement } from 'react';

import {
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { IDENTITY_TONES, toneOf, type IdentityTone } from '#components/tone';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { ShieldCheck } from 'lucide-react';

import { SettingsError } from '../shared.js';
import { rolePath } from './data.js';
import { errorKey, type RoleDetail } from './model.js';
import { RoleToneField } from './tone-field.js';

/**
 * "Sửa thông tin" of an existing role: its name, description and colour (visual-language.md step 5). Saved with the
 * role's stored matrix and revision, so the permissions stay as they are; a role saved meanwhile answers 409 and says
 * so. The key never changes: stored grants and assignments refer to it.
 */
export function RoleInfoDialog({
  role,
  name: currentName,
  open,
  onClose,
  onSaved,
}: {
  readonly role: RoleDetail;
  readonly name: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onSaved: (role: RoleDetail) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const id = useId();
  const [name, setName] = useState(currentName);
  const [description, setDescription] = useState(role.description ?? '');
  const [tone, setTone] = useState<IdentityTone | null>(
    IDENTITY_TONES.includes(role.tone as IdentityTone)
      ? (role.tone as IdentityTone)
      : null,
  );
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const nameMissing = submitted && !name.trim();
  const save = async () => {
    setSubmitted(true);
    if (!name.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      const saved = await api.request<{ data: RoleDetail }>({
        path: rolePath(role.key),
        method: 'PUT',
        json: {
          expectedRevision: role.revision ?? '',
          title: name.trim(),
          description: description.trim() || null,
          tone,
          matrix: role.matrix,
        },
      });
      toaster.show({
        type: 'success',
        title: t('permissionAdmin.role.editSaved'),
      });
      onSaved(saved.data);
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  const nameTaken =
    error instanceof ApiClientError && error.reason === 'ROLE_NAME_EXISTS';
  // The box was locked while saving: the cursor goes back to it once it takes typing again.
  useEffect(() => {
    if (nameTaken && !busy) document.getElementById(`${id}-name`)?.focus();
  }, [nameTaken, busy, id]);
  const known = errorKey(error);
  const savedTone = IDENTITY_TONES.includes(role.tone as IdentityTone)
    ? (role.tone as IdentityTone)
    : null;
  const changed = [
    ...(name.trim() !== currentName.trim()
      ? [t('permissionAdmin.role.dialog.name')]
      : []),
    ...(description.trim() !== (role.description ?? '').trim()
      ? [t('permissionAdmin.role.dialog.description')]
      : []),
    ...(tone !== savedTone ? [t('permissionAdmin.role.dialog.tone')] : []),
  ];
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      size='md'
      busy={busy}
      dirty={changed.length > 0}
      header={
        <OverlayHeader
          lead={<TileLead icon={ShieldCheck} tone={tone ?? toneOf(role.key)} />}
          eyebrow={t('permissionAdmin.role.dialog.infoEyebrow')}
          title={currentName}
          description={t('permissionAdmin.role.code', { key: role.key })}
          meta={
            <span className='font-mono text-xs text-muted-foreground'>
              {role.key}
            </span>
          }
        />
      }
      footer={
        <OverlayFooter
          changed={changed}
          onUndo={() => {
            setName(currentName);
            setDescription(role.description ?? '');
            setTone(savedTone);
            setSubmitted(false);
            setError(undefined);
          }}
          errorCount={nameMissing || nameTaken ? 1 : 0}
          primary={{
            label: t('settings.save'),
            form: `${id}-form`,
            busy,
            pendingLabel: t('settings.saving'),
            disabled: changed.length === 0,
          }}
        />
      }
    >
      {error && !nameTaken ? (
        known ? (
          <p role='alert' className='text-sm text-destructive'>
            {t(known)}
          </p>
        ) : (
          <SettingsError error={error} inline />
        )
      ) : null}
      <form
        id={`${id}-form`}
        noValidate
        className='flex flex-col gap-5'
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <FormSection>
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
              disabled={busy}
              aria-invalid={nameMissing || nameTaken || undefined}
              data-changed={
                name.trim() !== currentName.trim() ? 'true' : undefined
              }
              onChange={(event) => {
                setName(event.target.value);
                if (nameTaken) setError(undefined);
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
              disabled={busy}
              onChange={(event) => setDescription(event.target.value)}
            />
          </FormField>
        </FormSection>
        <FormSection>
          <RoleToneField
            id={`${id}-tone`}
            roleKey={role.key}
            value={tone}
            disabled={busy}
            onChange={setTone}
          />
        </FormSection>
      </form>
    </FormDialog>
  );
}
