import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useId, useState, type ReactElement } from 'react';

import { PendingButton } from '#components/pending-button';
import { IDENTITY_TONES, type IdentityTone } from '#components/tone';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Textarea } from '#components/ui/textarea';
import { PHONE_SHEET } from '#lib/phone-sheet';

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
  const known = errorKey(error);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className={PHONE_SHEET}>
        <DialogHeader>
          <DialogTitle>
            {t('permissionAdmin.role.editTitle', { name: currentName })}
          </DialogTitle>
          <DialogDescription>
            {t('permissionAdmin.role.code', { key: role.key })}
          </DialogDescription>
        </DialogHeader>
        <form
          id={`${id}-form`}
          noValidate
          className='flex flex-col gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            void save();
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
              disabled={busy}
              aria-invalid={nameMissing || undefined}
              aria-describedby={nameMissing ? `${id}-name-error` : undefined}
              onChange={(event) => setName(event.target.value)}
            />
            {nameMissing ? (
              <p id={`${id}-name-error`} className='text-sm text-destructive'>
                {t('settings.required')}
              </p>
            ) : null}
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
              disabled={busy}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <RoleToneField
            id={`${id}-tone`}
            roleKey={role.key}
            value={tone}
            disabled={busy}
            onChange={setTone}
          />
          {error ? (
            known ? (
              <p role='alert' className='text-sm text-destructive'>
                {t(known)}
              </p>
            ) : (
              <SettingsError error={error} inline />
            )
          ) : null}
        </form>
        <DialogFooter>
          <Button variant='outline' disabled={busy} onClick={onClose}>
            {t('settings.cancel')}
          </Button>
          <PendingButton busy={busy} form={`${id}-form`} type='submit'>
            {t('settings.save')}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
