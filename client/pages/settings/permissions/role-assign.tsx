import { useTranslation } from '@nocobase/i18n/client';
import { Building2, ShieldCheck, X } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link, type To } from 'react-router';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import type { IdentityTone } from '#components/tone';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { PHONE_SHEET } from '#lib/phone-sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { UserPicker } from '../organization/user-picker.js';
import { errorKey } from './model.js';
import { UnitsField, type UnitChoice } from './role-units.js';

/**
 * The one way a direct assignment is changed (access-redesign.md, "Nguyên tắc" 1 and 2): the person's Quyền tab, a
 * role's Người nhận and the Users list's bulk actions all use these parts, so they read alike and save alike. A change
 * is saved at once and the toast offers Hoàn tác, which applies the reverse change. Only the role's matrix keeps a draft.
 */

/** Another way the item is held: shown with a link to where it is changed, never changed here. */
export interface AssignmentSource {
  readonly label: string;
  readonly to?: To;
}

export interface AssignmentItem {
  readonly id: string;
  readonly kind: 'person' | 'role' | 'unit';
  readonly title: string;
  readonly secondary?: string;
  readonly tone?: IdentityTone;
  /** Held directly: removable here. */
  readonly direct: boolean;
  readonly sources?: readonly AssignmentSource[];
  /** A state beside the title, such as "Đã tắt". */
  readonly badge?: string;
  /** Below the title: the "tại đơn vị" of a direct assignment once the server keeps it. */
  readonly detail?: ReactNode;
}

/**
 * Rows of people, roles or units with how each is held. A direct row has a remove button when the viewer may change
 * it; any other way of holding is a link to the place that changes it.
 */
export function AssignmentList({
  items,
  label,
  canChange,
  busy = false,
  empty,
  onRemove,
}: {
  readonly items: readonly AssignmentItem[];
  /** Names the list for assistive technology. */
  readonly label: string;
  readonly canChange: boolean;
  readonly busy?: boolean;
  readonly empty: string;
  readonly onRemove: (item: AssignmentItem) => void;
}): ReactElement {
  const { t } = useTranslation();
  if (!items.length)
    return <p className='text-sm text-muted-foreground'>{empty}</p>;
  return (
    <ul aria-label={label} className='flex flex-col divide-y rounded-lg border'>
      {items.map((item) => (
        <li
          key={item.id}
          className='flex min-h-12 items-start gap-3 px-3 py-2 text-sm'
        >
          {item.kind === 'person' ? (
            <PersonAvatar id={item.id} name={item.title} size={32} decorative />
          ) : (
            <IconTile
              icon={item.kind === 'role' ? ShieldCheck : Building2}
              tone={item.tone ?? 'slate'}
              size={32}
            />
          )}
          <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
            <span className='flex flex-wrap items-center gap-2'>
              <span className='font-medium break-words'>{item.title}</span>
              {item.badge ? (
                <StatusBadge size='sm'>{item.badge}</StatusBadge>
              ) : null}
            </span>
            {item.secondary ? (
              <span className='text-xs break-all text-muted-foreground'>
                {item.secondary}
              </span>
            ) : null}
            <span className='flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground'>
              {item.direct ? (
                <span>{t('permissionAdmin.via.direct')}</span>
              ) : null}
              {(item.sources ?? []).map((source) =>
                source.to ? (
                  <Link
                    key={source.label}
                    to={source.to}
                    className='text-primary underline-offset-4 hover:underline'
                  >
                    {source.label}
                  </Link>
                ) : (
                  <span key={source.label}>{source.label}</span>
                ),
              )}
            </span>
            {item.detail}
          </div>
          {item.direct && canChange ? (
            <Button
              variant='ghost'
              size='icon-sm'
              className='shrink-0 pointer-coarse:size-11'
              disabled={busy}
              aria-label={t('permissionAdmin.assign.remove', {
                name: item.title,
              })}
              title={t('permissionAdmin.assign.remove', { name: item.title })}
              onClick={() => onRemove(item)}
            >
              <X />
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export interface RoleChoice {
  readonly value: string;
  readonly label: string;
}

/**
 * Picks one role. In the Quyền tab picking saves at once (no value is kept); in the bulk dialog it holds the choice
 * until the dialog's button.
 */
export function RolePicker({
  choices,
  value = null,
  placeholder,
  label,
  id,
  disabled = false,
  className,
  onPick,
}: {
  readonly choices: readonly RoleChoice[];
  readonly value?: string | null;
  readonly placeholder: string;
  readonly label: string;
  readonly id?: string;
  readonly disabled?: boolean;
  readonly className?: string;
  readonly onPick: (key: string | null) => void;
}): ReactElement {
  return (
    <Select
      items={choices}
      value={value}
      disabled={disabled || !choices.length}
      onValueChange={(next) => onPick(next ? String(next) : null)}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        className={cn('w-full sm:w-72', className)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * "Thêm người nhận" (roles-page-ui.md, mục 5): one or more people and, optionally, the units it is held at, saved once
 * with the caller's Hoàn tác. Units are offered from the people picked; a role without a "Cùng đơn vị" row has the
 * field off and says why. Mount it only while open, so it starts empty.
 */
export function AddRecipientsDialog({
  roleName,
  exclude,
  unitScoped,
  onClose,
  onAdd,
}: {
  readonly roleName: string;
  /** People who already hold the role directly. */
  readonly exclude: readonly string[];
  readonly unitScoped: boolean;
  readonly onClose: () => void;
  readonly onAdd: (
    people: readonly { id: string; name: string }[],
    units: readonly UnitChoice[],
  ) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [units, setUnits] = useState<UnitChoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent
        className={cn(
          'max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg',
          PHONE_SHEET,
        )}
      >
        <DialogHeader>
          <DialogTitle>
            {t('permissionAdmin.recipients.addTitle', { role: roleName })}
          </DialogTitle>
          <DialogDescription className='sr-only'>
            {t('permissionAdmin.recipients.addDescription')}
          </DialogDescription>
        </DialogHeader>
        <div className='flex flex-col gap-2'>
          <UserPicker
            label={t('permissionAdmin.recipients.people')}
            placeholder={t('permissionAdmin.recipients.pickPeople')}
            source='erp/permissions/userOptions'
            multiple
            value={people}
            exclude={exclude}
            disabled={busy}
            onChange={(picked) =>
              setPeople(
                picked.map((person) => ({ id: person.id, name: person.name })),
              )
            }
          />
        </div>
        <UnitsField
          value={units}
          onChange={setUnits}
          userIds={people.map((person) => person.id)}
          disabled={busy}
          unitScoped={unitScoped}
          disableWhenUnscoped
          hint={t('permissionAdmin.recipients.unitsHint')}
        />
        {error ? (
          <Alert variant='destructive'>
            <AlertDescription>
              {t(errorKey(error) ?? 'settings.failed')}
            </AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button variant='outline' disabled={busy} onClick={onClose}>
            {t('settings.cancel')}
          </Button>
          <PendingButton
            busy={busy}
            disabled={!people.length}
            onClick={() => {
              setBusy(true);
              setError(undefined);
              void onAdd(people, unitScoped ? units : [])
                .then(onClose)
                .catch(setError)
                .finally(() => setBusy(false));
            }}
          >
            {people.length
              ? t('permissionAdmin.recipients.addCount', {
                  count: people.length,
                })
              : t('permissionAdmin.recipients.add')}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
