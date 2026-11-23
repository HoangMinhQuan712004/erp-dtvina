import { useTranslation } from '@nocobase/i18n/client';
import { ShieldCheck } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { PendingButton } from '#components/pending-button';
import type { IdentityTone } from '#components/tone';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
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
import { matchesSearch } from '#lib/search-text';
import { PHONE_SHEET } from '#lib/phone-sheet';

import { errorKey } from '../permissions/model.js';
import { UnitsField, type UnitChoice } from '../permissions/role-units.js';
import { refusalKey } from './model.js';

export interface RoleOption {
  readonly key: string;
  readonly title: string;
  readonly tone: IdentityTone;
  /** The role has a "Cùng đơn vị" row, so "tại đơn vị" narrows it; unknown without Roles view. */
  readonly unitScoped?: boolean;
}

/** More roles than this get a search box above the list. */
const SEARCH_FROM = 8;

/**
 * "Thêm vai trò" of the profile's Quyền tab (roles-page-ui.md, mục 4, "Ghi": one dialog that picks many, with the option
 * that goes with it): the roles to give and, optionally, the units they are held at. Units narrow only the roles with
 * a "Cùng đơn vị" row; the field is off while none of the picked roles has one. Saved at once by the caller, with
 * Hoàn tác. Mount it only while open, so it starts empty.
 */
export function AddRolesDialog({
  personName,
  userId,
  options,
  canPickUnits,
  onClose,
  onAdd,
}: {
  readonly personName: string;
  readonly userId: string;
  /** Roles the person does not hold directly and that may be given. */
  readonly options: readonly RoleOption[];
  /** The unit list needs Roles view; without it every role is given at every unit. */
  readonly canPickUnits: boolean;
  readonly onClose: () => void;
  readonly onAdd: (
    keys: readonly string[],
    units: readonly UnitChoice[],
  ) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [units, setUnits] = useState<UnitChoice[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const shown = options.filter(
    (option) =>
      picked.includes(option.key) || matchesSearch(option.title, query),
  );
  const chosen = options.filter((option) => picked.includes(option.key));
  const unitScoped = chosen.length
    ? chosen.some((option) => option.unitScoped !== false)
    : undefined;
  const toggle = (key: string, on: boolean) =>
    setPicked((old) =>
      on ? [...old, key] : old.filter((item) => item !== key),
    );
  const refusal = refusalKey(error) ?? errorKey(error);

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
            {t('userAdmin.access.addTitle', { name: personName })}
          </DialogTitle>
          <DialogDescription className='sr-only'>
            {t('userAdmin.access.addDescription')}
          </DialogDescription>
        </DialogHeader>
        <fieldset className='flex min-w-0 flex-col gap-2'>
          <legend className='mb-2 text-sm font-medium'>
            {t('userAdmin.access.roles')}
          </legend>
          {options.length > SEARCH_FROM ? (
            <Input
              type='search'
              value={query}
              aria-label={t('userAdmin.access.searchRoles')}
              placeholder={t('userAdmin.access.searchRoles')}
              disabled={busy}
              onChange={(event) => setQuery(event.target.value)}
            />
          ) : null}
          {shown.length ? (
            <ul className='flex max-h-72 flex-col overflow-y-auto rounded-lg border'>
              {shown.map((option) => {
                const checkbox = `${id}-${option.key}`;
                return (
                  <li
                    key={option.key}
                    className='flex min-h-10 items-center gap-2.5 border-b px-3 last:border-b-0 pointer-coarse:min-h-11'
                  >
                    <Checkbox
                      id={checkbox}
                      checked={picked.includes(option.key)}
                      disabled={busy}
                      onCheckedChange={(next) =>
                        toggle(option.key, next === true)
                      }
                    />
                    <IconTile icon={ShieldCheck} tone={option.tone} size={24} />
                    <Label
                      htmlFor={checkbox}
                      className='min-w-0 flex-1 cursor-pointer py-2 font-normal break-words'
                    >
                      {option.title}
                    </Label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className='py-2 text-sm text-muted-foreground'>
              {options.length
                ? t('userAdmin.access.noRoleMatch')
                : t('userAdmin.access.noChoices')}
            </p>
          )}
        </fieldset>
        {canPickUnits ? (
          <UnitsField
            value={units}
            onChange={setUnits}
            userId={userId}
            disabled={busy}
            unitScoped={unitScoped}
            disableWhenUnscoped
            hint={t('userAdmin.access.unitsHint')}
          />
        ) : null}
        {error ? (
          <Alert variant='destructive'>
            <AlertDescription>
              {t(refusal ?? 'settings.failed')}
            </AlertDescription>
          </Alert>
        ) : null}
        <DialogFooter>
          <Button variant='outline' disabled={busy} onClick={onClose}>
            {t('settings.cancel')}
          </Button>
          <PendingButton
            busy={busy}
            disabled={!picked.length}
            onClick={() => {
              setBusy(true);
              setError(undefined);
              void onAdd(picked, canPickUnits && unitScoped ? units : [])
                .then(onClose)
                .catch(setError)
                .finally(() => setBusy(false));
            }}
          >
            {picked.length
              ? t('userAdmin.access.addCount', { count: picked.length })
              : t('userAdmin.access.add')}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
