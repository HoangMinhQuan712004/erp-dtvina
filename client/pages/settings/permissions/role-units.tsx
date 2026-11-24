import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Building2, Info, Pencil, Plus, X } from 'lucide-react';
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useId, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '#components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Label } from '#components/ui/label';
import { PHONE_SHEET } from '#lib/phone-sheet';
import { matchesSearch } from '#lib/search-text';

import { useSettingsData } from '../hooks.js';
import { SettingsError } from '../shared.js';
import type { UnitRef } from './model.js';

/**
 * "Tại đơn vị" (access-redesign.md, Mô hình 1): the units a direct assignment is held at. Only the role's "Cùng đơn vị"
 * rows narrow to them; empty means every unit. The Recipients tab, the profile's Access tab and the bulk dialog share
 * these parts, so the choice reads and saves alike everywhere.
 */

export interface UnitChoice {
  readonly id: string;
  readonly title: string;
  readonly active?: boolean;
}

interface PermissionUnit {
  readonly id: string;
  readonly title: string;
  readonly path: string;
}

const ROLES = {
  type: 'settings',
  id: 'authorization.permission-sets',
} as const;

/** The units a role can be given at: `GET /erp/permissions/units` (Roles view), with their path. */
function usePermissionUnits(active = true) {
  const canRead = useCan({ resource: ROLES, action: 'read' }).can;
  return useSettingsData<{ data: PermissionUnit[] }>('erp/permissions/units', {
    active: active && canRead,
  });
}

/** "Công ty / Khối KD / Phòng KD1" without its last part: the units above, or empty for a top-level unit. */
const parentPath = (unit: PermissionUnit): string => {
  const cut = unit.path.lastIndexOf(' / ');
  return cut < 0 ? '' : unit.path.slice(0, cut);
};
const depthOf = (unit: PermissionUnit): number =>
  unit.path.split(' / ').length - 1;

/**
 * Adds one unit: picking it adds it at once. The list is about 340px wide (components.md rule 1) and every option is
 * one line: in tree order, each unit indented under its parent; while searching (name or path, without accents) the
 * parent path follows the name, muted and truncated. The full path is the option's tooltip.
 */
export function UnitPicker({
  options,
  disabled,
  label,
  id,
  className,
  compact = false,
  onPick,
}: {
  readonly options: readonly PermissionUnit[];
  readonly disabled: boolean;
  readonly label?: string;
  readonly id?: string;
  readonly className?: string;
  /** A small "+ Đơn vị" ghost button instead of a wide field (the "Cấp cho nhóm" row, roles-page-ui.md mục 5). */
  readonly compact?: boolean;
  readonly onPick: (unit: PermissionUnit) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const byId = new Map(options.map((unit) => [unit.id, unit]));
  const text = label ?? t('permissionAdmin.assignees.pickUnits');
  const searching = query.trim().length > 0;
  return (
    <Combobox
      items={options.map((unit) => unit.id)}
      itemToStringLabel={(unit: string) => byId.get(unit)?.path ?? unit}
      filter={(unit: string, search: string) =>
        matchesSearch(byId.get(unit)?.path ?? unit, search)
      }
      onInputValueChange={(next: string) => setQuery(next)}
      value={null}
      disabled={disabled}
      onValueChange={(next: string | null) => {
        const unit = next ? byId.get(next) : undefined;
        if (unit) onPick(unit);
      }}
    >
      <ComboboxTrigger
        id={id}
        aria-label={text}
        disabled={disabled}
        render={
          compact ? (
            <Button variant='ghost' size='sm' className={className} />
          ) : (
            <Button
              variant='outline'
              className={cn(
                'w-full justify-between font-normal sm:w-80',
                className,
              )}
            />
          )
        }
      >
        {compact ? (
          <>
            <Plus />
            {text}
          </>
        ) : (
          <span className='min-w-0 truncate text-muted-foreground'>{text}</span>
        )}
      </ComboboxTrigger>
      <ComboboxContent className='w-[min(22rem,calc(100vw-2rem))]'>
        <ComboboxInput
          aria-label={t('permissionAdmin.assignees.searchUnits')}
          placeholder={t('permissionAdmin.assignees.searchUnits')}
          showTrigger={false}
        />
        <ComboboxEmpty>
          <span className='flex flex-col items-center gap-1 py-2'>
            <Building2 aria-hidden className='size-5 text-muted-foreground' />
            {t('permissionAdmin.assignees.noUnitMatch')}
          </span>
        </ComboboxEmpty>
        <ComboboxList className='max-h-80'>
          {(item: string) => {
            const unit = byId.get(item);
            if (!unit) return null;
            const parent = parentPath(unit);
            return (
              <ComboboxItem
                key={item}
                value={item}
                title={unit.path}
                // Read by its whole path: two units may share a name under different parents.
                aria-label={unit.path}
              >
                <span
                  className='flex min-w-0 flex-1 items-center gap-2'
                  style={
                    searching
                      ? undefined
                      : { paddingInlineStart: `${depthOf(unit) * 14}px` }
                  }
                >
                  <Building2
                    aria-hidden
                    className='size-4 text-muted-foreground'
                  />
                  <span
                    className={cn(
                      'min-w-0 truncate',
                      searching && parent && 'max-w-[65%] shrink-0',
                    )}
                  >
                    {unit.title}
                  </span>
                  {searching && parent ? (
                    <span className='min-w-0 truncate text-xs text-muted-foreground'>
                      {parent}
                    </span>
                  ) : null}
                </span>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/**
 * The units chosen, each removable, with a picker to add one and, when a person is known, their own units (member,
 * head, deputy) offered first.
 */
export function UnitsField({
  value,
  onChange,
  userId,
  userIds,
  disabled = false,
  unitScoped,
  disableWhenUnscoped = false,
  hint,
}: {
  readonly value: readonly UnitChoice[];
  readonly onChange: (next: UnitChoice[]) => void;
  /** Whose units to offer first (the person's member, head and deputy units). */
  readonly userId?: string;
  /** Several people (the "Thêm người nhận" dialog): the units of each are offered. */
  readonly userIds?: readonly string[];
  readonly disabled?: boolean;
  /** False: the role has no "Cùng đơn vị" row, so units do nothing yet; said at the field. */
  readonly unitScoped?: boolean;
  /** With `unitScoped` false, the field is off as well as explained (mục 5, "Thêm người nhận"). */
  readonly disableWhenUnscoped?: boolean;
  /** Replaces the "empty means every unit" line under the field. */
  readonly hint?: string;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const units = usePermissionUnits();
  const canReadOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'read',
  }).can;
  const people = userIds ?? (userId ? [userId] : []);
  const ownUnits = useOwnUnits(canReadOrg ? people : []);
  const off = disabled || (disableWhenUnscoped && unitScoped === false);
  const chosen = new Set(value.map((unit) => unit.id));
  const pathOf = new Map(
    (units.data?.data ?? []).map((unit) => [unit.id, unit.path] as const),
  );
  const suggestions = ownUnits.filter((unit) => !chosen.has(unit.id));
  const add = (unit: UnitChoice) =>
    onChange([...value.filter((item) => item.id !== unit.id), unit]);

  return (
    <div className='flex flex-col gap-2'>
      <Label htmlFor={`${id}-pick`}>{t('permissionAdmin.units.label')}</Label>
      {value.length ? (
        <ul
          aria-label={t('permissionAdmin.units.label')}
          className='flex flex-wrap gap-2'
        >
          {value.map((unit) => (
            <li
              key={unit.id}
              className='inline-flex min-h-8 items-center gap-1 rounded-md border bg-muted/40 py-0.5 pr-0.5 pl-2 text-sm'
            >
              <Building2
                aria-hidden='true'
                className='size-3.5 text-muted-foreground'
              />
              <span className='break-words'>
                {pathOf.get(unit.id) ?? unit.title}
              </span>
              {unit.active === false ? (
                <StatusBadge size='sm'>
                  {t('permissionAdmin.assignees.unitDisabled')}
                </StatusBadge>
              ) : null}
              <Button
                variant='ghost'
                size='icon-xs'
                className='pointer-coarse:size-9'
                disabled={off}
                aria-label={t('permissionAdmin.units.remove', {
                  unit: unit.title,
                })}
                onClick={() =>
                  onChange(value.filter((item) => item.id !== unit.id))
                }
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('permissionAdmin.units.everyUnit')}
        </p>
      )}
      <UnitPicker
        id={`${id}-pick`}
        label={t('permissionAdmin.units.pick')}
        options={(units.data?.data ?? []).filter(
          (unit) => !chosen.has(unit.id),
        )}
        disabled={off || !units.data}
        onPick={(unit) => add({ id: unit.id, title: unit.title })}
      />
      {suggestions.length ? (
        <div className='flex flex-wrap items-center gap-2'>
          <span className='text-xs text-muted-foreground'>
            {t('permissionAdmin.units.suggested')}
          </span>
          {suggestions.map((unit) => (
            <Button
              key={unit.id}
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              disabled={off}
              aria-label={t('permissionAdmin.units.suggest', {
                unit: unit.title,
              })}
              onClick={() => add(unit)}
            >
              <Plus />
              {unit.title}
            </Button>
          ))}
        </div>
      ) : null}
      <p className='text-xs text-muted-foreground'>
        {hint ?? t('permissionAdmin.units.hint')}
      </p>
      {unitScoped === false ? (
        <Alert>
          <Info aria-hidden='true' />
          <AlertDescription>
            {t('permissionAdmin.units.notScoped')}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}

interface OwnUnits {
  readonly units: readonly { id: string; title: string }[];
  readonly headOf: readonly { id: string; title: string }[];
  readonly deputyOf: readonly { id: string; title: string }[];
}

/** The units the people belong to, head or deputy, each once, in the order of the people. */
function useOwnUnits(
  userIds: readonly string[],
): readonly { id: string; title: string }[] {
  const api = useApiClient();
  const key = userIds.join(',');
  const [answer, setAnswer] = useState<{
    key: string;
    units: readonly { id: string; title: string }[];
  }>();
  useEffect(() => {
    if (!key) return;
    let live = true;
    void Promise.all(
      key.split(',').map((userId) =>
        api
          .request<{ data: OwnUnits }>({
            path: `org/users/${encodeURIComponent(userId)}`,
          })
          .then(({ data }) => [...data.units, ...data.headOf, ...data.deputyOf])
          .catch(() => []),
      ),
    ).then((lists) => {
      if (!live) return;
      const units = lists
        .flat()
        .filter(
          (unit, index, list) =>
            list.findIndex((item) => item.id === unit.id) === index,
        );
      setAnswer({ key, units });
    });
    return () => {
      live = false;
    };
  }, [api, key]);
  return key && answer?.key === key ? answer.units : NO_OWN_UNITS;
}

const NO_OWN_UNITS: readonly { id: string; title: string }[] = [];

/** The line under a direct assignment: where it is held, and a button to change it. */
export function HeldAt({
  units,
  name,
  onEdit,
  note,
}: {
  readonly units: readonly UnitRef[];
  /** Names the edit button for assistive technology. */
  readonly name: string;
  readonly onEdit?: () => void;
  /** Said after the units, such as why they do not narrow anything. */
  readonly note?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground'>
      <span className='break-words'>
        {units.length
          ? t('permissionAdmin.units.heldAt', {
              units: units
                .map((unit) =>
                  unit.active
                    ? unit.title
                    : `${unit.title} (${t('permissionAdmin.assignees.unitDisabled')})`,
                )
                .join(', '),
            })
          : t('permissionAdmin.units.everyUnit')}
      </span>
      {note ? <span className='break-words'>{note}</span> : null}
      {onEdit ? (
        // A text button on the line itself; touch screens get the 44px target.
        <button
          type='button'
          className='inline-flex items-center gap-1 rounded-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
          aria-label={t('permissionAdmin.units.editFor', { name })}
          onClick={onEdit}
        >
          <Pencil aria-hidden='true' className='size-3' />
          {t('permissionAdmin.units.edit')}
        </button>
      ) : null}
    </span>
  );
}

/**
 * Changes the units one person holds a role at; saving is the caller's (saved at once, with Hoàn tác). Mount it only
 * while it is open, so it starts from the units given.
 */
export function UnitsDialog({
  open,
  roleName,
  personName,
  userId,
  units,
  unitScoped,
  onClose,
  onSave,
}: {
  readonly open: boolean;
  readonly roleName: string;
  readonly personName: string;
  readonly userId: string;
  readonly units: readonly UnitRef[];
  readonly unitScoped?: boolean;
  readonly onClose: () => void;
  readonly onSave: (units: readonly UnitChoice[]) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const [value, setValue] = useState<UnitChoice[]>([...units]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const same =
    value.length === units.length &&
    value.every((unit) => units.some((item) => item.id === unit.id));
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent
        className={cn(
          'max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg',
          PHONE_SHEET,
        )}
      >
        <DialogHeader>
          <DialogTitle>
            {t('permissionAdmin.units.title', {
              role: roleName,
              name: personName,
            })}
          </DialogTitle>
          <DialogDescription>
            {t('permissionAdmin.units.description')}
          </DialogDescription>
        </DialogHeader>
        <UnitsField
          value={value}
          onChange={setValue}
          userId={userId}
          disabled={busy}
          unitScoped={unitScoped}
        />
        {error ? <SettingsError error={error} inline /> : null}
        <DialogFooter>
          <Button variant='outline' disabled={busy} onClick={onClose}>
            {t('settings.cancel')}
          </Button>
          <PendingButton
            busy={busy}
            disabled={same}
            onClick={() => {
              setBusy(true);
              setError(undefined);
              void onSave(value)
                .then(onClose)
                .catch(setError)
                .finally(() => setBusy(false));
            }}
          >
            {t('permissionAdmin.units.save')}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
