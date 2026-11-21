import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Building2, Plus, X } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';

import { EmptyState } from '#components/empty-state';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { PendingButton } from '#components/pending-button';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';

import { useSettingsData } from '../hooks.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import type { OrgUserUnits } from './model.js';
import { useUnitTone } from './hooks.js';
import { UnitChip } from './parts.js';

interface DraftUnit {
  readonly unitId: string;
  readonly title: string;
  readonly jobTitle: string;
}

/**
 * Đơn vị (UX review F2, F22): the units this person belongs to, which one is primary, and the job title in each, all
 * edited here and saved together (`PUT /org/users/:userId/units`). Changing the primary unit says from which unit to
 * which before saving. Heads and deputies are set on the unit itself, in Tổ chức, and show here read-only.
 */
export function UnitsTab({
  userId,
  onSaved,
}: {
  readonly userId: string;
  readonly onSaved: () => void;
}): ReactElement {
  const request = useSettingsData<{ data: OrgUserUnits }>(
    `org/users/${encodeURIComponent(userId)}`,
  );
  const current = request.data?.data;
  if (request.error)
    return <SettingsError error={request.error} retry={request.reload} />;
  if (!current) return <SettingsLoading />;
  // Keyed by the response, so a reload after saving starts the editor from the saved units.
  return (
    <UnitsEditor
      key={request.revision}
      userId={userId}
      current={current}
      onSaved={() => {
        request.reload();
        onSaved();
      }}
    />
  );
}

function draftOf(current: OrgUserUnits): DraftUnit[] {
  return current.units.map((unit) => ({
    unitId: unit.id,
    title: unit.title,
    jobTitle: unit.jobTitle ?? '',
  }));
}

function UnitsEditor({
  userId,
  current,
  onSaved,
}: {
  readonly userId: string;
  readonly current: OrgUserUnits;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const id = useId();
  const unitTone = useUnitTone();
  const canEdit = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'update',
  }).can;
  const [draft, setDraft] = useState<DraftUnit[]>(() => draftOf(current));
  const [primary, setPrimary] = useState<string | null>(current.primaryUnitId);
  const [adding, setAdding] = useState<{ id: string; title: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();

  const before = new Map(current.units.map((unit) => [unit.id, unit]));
  const dirty =
    primary !== current.primaryUnitId ||
    draft.length !== current.units.length ||
    draft.some(
      (unit) =>
        !before.has(unit.unitId) ||
        (before.get(unit.unitId)?.jobTitle ?? '') !== unit.jobTitle,
    );
  const oldPrimary = current.units.find((unit) => unit.isPrimary);
  const newPrimary = draft.find((unit) => unit.unitId === primary);
  const primaryChanges =
    dirty && oldPrimary && newPrimary && oldPrimary.id !== newPrimary.unitId;
  const add = () => {
    if (!adding || draft.some((unit) => unit.unitId === adding.id)) return;
    setDraft((old) => [
      ...old,
      { unitId: adding.id, title: adding.title, jobTitle: '' },
    ]);
    if (!primary) setPrimary(adding.id);
    setAdding(null);
  };
  const remove = (unitId: string) => {
    const rest = draft.filter((unit) => unit.unitId !== unitId);
    setDraft(rest);
    if (primary === unitId) setPrimary(rest[0]?.unitId ?? null);
  };
  const reset = () => {
    setDraft(draftOf(current));
    setPrimary(current.primaryUnitId);
    setError(undefined);
  };
  const save = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api.request({
        path: `org/users/${encodeURIComponent(userId)}/units`,
        method: 'PUT',
        json: {
          units: draft.map((unit) => ({
            unitId: unit.unitId,
            primary: unit.unitId === primary,
            ...(unit.jobTitle.trim() ? { title: unit.jobTitle.trim() } : {}),
          })),
        },
      });
      toaster.show({ type: 'success', title: t('userAdmin.units.saved') });
      onSaved();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      noValidate
      className='flex max-w-3xl flex-col gap-4'
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {draft.length ? (
        <RadioGroup
          value={primary ?? ''}
          onValueChange={(value) => setPrimary(String(value))}
          aria-label={t('userAdmin.units.primary')}
          className='flex flex-col gap-0 divide-y rounded-lg border'
        >
          {draft.map((unit) => (
            <div
              key={unit.unitId}
              className='flex flex-col gap-3 p-3 sm:flex-row sm:items-center'
            >
              <div className='flex min-w-0 flex-1 items-center gap-2'>
                <UnitChip id={unit.unitId} title={unit.title} tone={unitTone} />
                {before.get(unit.unitId)?.effective === false ? (
                  <span className='text-xs text-muted-foreground'>
                    {t('userAdmin.units.inactive')}
                  </span>
                ) : null}
              </div>
              <div className='flex items-center gap-2'>
                <RadioGroupItem
                  id={`${id}-${unit.unitId}-primary`}
                  value={unit.unitId}
                  disabled={!canEdit || busy}
                />
                <Label
                  htmlFor={`${id}-${unit.unitId}-primary`}
                  className='font-normal'
                >
                  {t('userAdmin.units.primary')}
                </Label>
              </div>
              <Input
                aria-label={t('userAdmin.units.jobTitleIn', {
                  unit: unit.title,
                })}
                placeholder={t('userAdmin.units.jobTitle')}
                className='sm:w-52'
                value={unit.jobTitle}
                maxLength={100}
                readOnly={!canEdit}
                disabled={busy}
                onChange={(event) =>
                  setDraft((old) =>
                    old.map((item) =>
                      item.unitId === unit.unitId
                        ? { ...item, jobTitle: event.target.value }
                        : item,
                    ),
                  )
                }
              />
              {canEdit ? (
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-sm'
                  disabled={busy}
                  aria-label={t('userAdmin.units.remove', { unit: unit.title })}
                  title={t('userAdmin.units.remove', { unit: unit.title })}
                  onClick={() => remove(unit.unitId)}
                >
                  <X />
                </Button>
              ) : null}
            </div>
          ))}
        </RadioGroup>
      ) : (
        <EmptyState
          icon={Building2}
          tone='teal'
          className='rounded-lg border py-8'
          title={t('userAdmin.units.emptyTitle')}
          description={t(
            canEdit
              ? 'userAdmin.units.emptyHint'
              : 'userAdmin.units.emptyReadOnly',
          )}
        />
      )}
      {canEdit ? (
        <div className='flex flex-col gap-2 sm:flex-row sm:items-end'>
          <div className='flex min-w-0 flex-1 flex-col gap-2'>
            <Label htmlFor={`${id}-add`}>{t('userAdmin.units.add')}</Label>
            <OrgUnitPicker
              id={`${id}-add`}
              label={t('userAdmin.units.add')}
              placeholder={t('userAdmin.units.pick')}
              value={adding?.id ?? null}
              valueLabel={adding?.title}
              onChange={(next, option) =>
                setAdding(
                  next ? { id: next, title: option?.title ?? next } : null,
                )
              }
              disabled={busy}
            />
          </div>
          <Button
            type='button'
            variant='outline'
            disabled={!adding || busy}
            onClick={add}
          >
            <Plus />
            {t('userAdmin.units.addButton')}
          </Button>
        </div>
      ) : null}
      {current.headOf.length || current.deputyOf.length ? (
        <div className='flex flex-col gap-1 text-sm text-muted-foreground'>
          {current.headOf.length ? (
            <span>
              {t('permissionAdmin.users.sheet.headOf', {
                units: current.headOf.map((unit) => unit.title).join(', '),
              })}
            </span>
          ) : null}
          {current.deputyOf.length ? (
            <span>
              {t('permissionAdmin.users.sheet.deputyOf', {
                units: current.deputyOf.map((unit) => unit.title).join(', '),
              })}
            </span>
          ) : null}
          <span className='text-xs'>{t('userAdmin.units.headHint')}</span>
        </div>
      ) : null}
      {primaryChanges ? (
        <Alert>
          <AlertDescription>
            {t('userAdmin.units.primaryChange', {
              from: oldPrimary.title,
              to: newPrimary.title,
            })}
          </AlertDescription>
        </Alert>
      ) : null}
      {error ? <SettingsError error={error} inline /> : null}
      {canEdit ? (
        <div className='flex gap-2'>
          <PendingButton type='submit' busy={busy} disabled={!dirty}>
            {t('settings.save')}
          </PendingButton>
          {dirty ? (
            <Button
              type='button'
              variant='outline'
              disabled={busy}
              onClick={reset}
            >
              {t('userAdmin.form.undo')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
