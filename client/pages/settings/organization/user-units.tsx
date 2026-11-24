import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Building2Icon, ExternalLinkIcon, PlusIcon } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { EmptyLine, useListDetail } from '#components/list-detail';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import type { IdentityTone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import { Label } from '#components/ui/label';
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';

import { useSettingsData } from '../hooks.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import { useMembershipEditor, type Membership } from './membership.js';
import { ORG_SETTINGS, orgErrorKey, type OrgPersonRef } from './model.js';
import { useProfileLink } from '../user-admin/profile-link.js';

interface UnitRef {
  readonly id: string;
  readonly title: string;
}

interface UserUnitsResponse {
  readonly data: {
    readonly position: 'head' | 'deputy' | 'staff' | null;
    readonly primaryUnitId: string | null;
    readonly units: readonly (UnitRef & {
      readonly isPrimary: boolean;
      readonly effective: boolean;
      readonly jobTitle?: string | null;
    })[];
    readonly headOf: readonly UnitRef[];
    readonly deputyOf: readonly UnitRef[];
    /** Named in a unit's intake; servers before the page redo leave it out. */
    readonly dispatcherOf?: readonly UnitRef[];
  };
}

/** A plain check rather than a type guard, so the declared element types survive. */
const isList = (value: unknown): boolean => Array.isArray(value);

const join = (units: readonly UnitRef[]) =>
  units.map((unit) => unit.title).join(', ');

/**
 * The "Units" section of the user drawer (organization.md, "Giao diện"): which units a person belongs to, which they
 * head or deputise, and the position derived from that. Read only here; changes happen on the Organisation page, which
 * needs "Organisation: edit".
 */
export function UserUnits({
  userId,
}: {
  readonly userId: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const canEdit = useCan({ resource: ORG_SETTINGS, action: 'update' }).can;
  const request = useSettingsData<UserUnitsResponse>(
    `org/users/${encodeURIComponent(userId)}`,
  );
  // Without access to the organisation the section stays out of the way instead of showing an error.
  // A section of someone else's form: an unexpected answer hides it rather than breaking the form.
  const data = request.data?.data;
  if (
    !data ||
    !isList(data.units) ||
    !isList(data.headOf) ||
    !isList(data.deputyOf)
  )
    return null;
  const { position, primaryUnitId, units, headOf, deputyOf } = data;
  // The link opens the primary unit's members, where the membership is edited.
  const focus = primaryUnitId ?? units[0]?.id;
  return (
    <section
      aria-labelledby={`user-units-${userId}`}
      className='flex flex-col gap-2 rounded-lg border p-3'
    >
      <div className='flex items-center justify-between gap-2'>
        <h3 id={`user-units-${userId}`} className='text-sm font-medium'>
          {t('org.user.section')}
        </h3>
        {position ? (
          <StatusBadge tone='info'>
            {t(`org.user.positions.${position}`)}
          </StatusBadge>
        ) : null}
      </div>
      {!units.length && !headOf.length && !deputyOf.length ? (
        <p className='text-sm text-muted-foreground'>{t('org.user.none')}</p>
      ) : (
        <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm'>
          {units.length ? (
            <>
              <dt className='text-muted-foreground'>{t('org.user.units')}</dt>
              <dd className='flex flex-wrap gap-1'>
                {units.map((unit) => (
                  <span
                    key={unit.id}
                    className='inline-flex items-center gap-1'
                  >
                    <span
                      className={
                        unit.effective ? undefined : 'text-muted-foreground'
                      }
                    >
                      {unit.title}
                    </span>
                    {unit.isPrimary ? (
                      <StatusBadge tone='neutral'>
                        {t('org.user.primary')}
                      </StatusBadge>
                    ) : null}
                    {!unit.effective ? (
                      <StatusBadge tone='neutral'>
                        {t('org.user.off')}
                      </StatusBadge>
                    ) : null}
                  </span>
                ))}
              </dd>
            </>
          ) : null}
          {headOf.length ? (
            <>
              <dt className='text-muted-foreground'>{t('org.user.headOf')}</dt>
              <dd>{join(headOf)}</dd>
            </>
          ) : null}
          {deputyOf.length ? (
            <>
              <dt className='text-muted-foreground'>
                {t('org.user.deputyOf')}
              </dt>
              <dd>{join(deputyOf)}</dd>
            </>
          ) : null}
        </dl>
      )}
      {canEdit ? (
        <Link
          to={
            focus
              ? `/settings/organization?u=${encodeURIComponent(focus)}&t=members`
              : '/settings/organization'
          }
          className='text-sm text-primary underline-offset-4 hover:underline'
        >
          {t('org.user.manage')}
        </Link>
      ) : null}
    </section>
  );
}

type Seat = 'head' | 'deputy' | 'dispatcher';

interface SheetLine {
  readonly id: string;
  readonly title: string;
  readonly isPrimary: boolean;
  readonly effective: boolean;
  readonly jobTitle: string | null;
  readonly seats: readonly Seat[];
}

/**
 * A person seen from the Organisation page (organization-ui.md, mục 6 "Hồ sơ người"): opened from a search result, a
 * name in Thành viên or a person in Tổng quan. The units they belong to, each with its seats and job title, a radio for
 * the primary unit (saved at once, Hoàn tác in the toast), the row menu of the membership editor (job title, leave) and
 * "Thêm vào đơn vị"; then "Giữ vị trí ở" for the units they head, deputise or dispatch without being a member. From
 * 1024px a pane on the right, below that a bottom sheet. A reader sees the same without the add, the menus, the radio's
 * effect or the "Mở hồ sơ" link; the server sends a reader no address, so `email` is null there.
 */
export function PersonSheet({
  person,
  toneOf,
  onClose,
  onSelectUnit,
  onChanged,
}: {
  /** Null keeps the sheet closed. `name` may be missing when only an id was at hand (a person in Tổng quan). */
  readonly person: OrgPersonRef | null;
  readonly toneOf: (unitId: string) => IdentityTone;
  readonly onClose: () => void;
  /** Opens a unit on the page; the sheet closes first. */
  readonly onSelectUnit: (unitId: string) => void;
  /** Reloads the tree and the open tab after a change and after Hoàn tác. */
  readonly onChanged: () => void;
}): ReactElement {
  const { width } = useListDetail();
  const phone = width !== 'wide';
  return (
    <Sheet open={person !== null} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        data-slot='org-person-sheet'
        side={phone ? 'bottom' : 'right'}
        className={cn(
          'gap-0 p-0',
          phone
            ? 'max-h-[85dvh] rounded-t-xl pb-[env(safe-area-inset-bottom)]'
            : 'w-110 max-w-[90vw] sm:max-w-110',
        )}
      >
        {person ? (
          <PersonSheetBody
            key={person.id}
            person={person}
            toneOf={toneOf}
            onSelectUnit={(unitId) => {
              onClose();
              onSelectUnit(unitId);
            }}
            onOpenProfile={onClose}
            onChanged={onChanged}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function PersonSheetBody({
  person,
  toneOf,
  onSelectUnit,
  onOpenProfile,
  onChanged,
}: {
  readonly person: OrgPersonRef;
  readonly toneOf: (unitId: string) => IdentityTone;
  readonly onSelectUnit: (unitId: string) => void;
  readonly onOpenProfile: () => void;
  readonly onChanged: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const canEdit = useCan({ resource: ORG_SETTINGS, action: 'update' }).can;
  const profileLink = useProfileLink();
  const canReadUsers = useCan({
    resource: { type: 'user', id: '*' },
    action: 'read',
  }).can;
  const request = useSettingsData<UserUnitsResponse>(
    `org/users/${encodeURIComponent(person.id)}`,
  );
  const editor = useMembershipEditor({
    onChanged: () => {
      request.reload();
      onChanged();
    },
  });
  const [adding, setAdding] = useState<UnitRef | null>(null);
  const name = person.name?.trim() || t('org.person.unnamed');
  const data = request.data?.data;

  const seatsOf = (unitId: string): Seat[] =>
    data
      ? [
          ...(data.headOf.some((unit) => unit.id === unitId)
            ? (['head'] as const)
            : []),
          ...(data.deputyOf.some((unit) => unit.id === unitId)
            ? (['deputy'] as const)
            : []),
          ...((data.dispatcherOf ?? []).some((unit) => unit.id === unitId)
            ? (['dispatcher'] as const)
            : []),
        ]
      : [];
  const lines: SheetLine[] = (data?.units ?? []).map((unit) => ({
    id: unit.id,
    title: unit.title,
    isPrimary: unit.isPrimary,
    effective: unit.effective,
    jobTitle: unit.jobTitle ?? null,
    seats: seatsOf(unit.id),
  }));
  const held: UnitRef[] = [];
  for (const unit of [
    ...(data?.headOf ?? []),
    ...(data?.deputyOf ?? []),
    ...(data?.dispatcherOf ?? []),
  ])
    if (
      !lines.some((line) => line.id === unit.id) &&
      !held.some((item) => item.id === unit.id)
    )
      held.push(unit);
  const membership = (line: SheetLine): Membership => ({
    unitId: line.id,
    unitTitle: line.title,
    userId: person.id,
    name,
    isPrimary: line.isPrimary,
    title: line.jobTitle,
  });
  const message = orgErrorKey(editor.error);

  return (
    <>
      <SheetHeader className='flex-row items-center gap-3 border-b py-3 pr-14'>
        <PersonAvatar id={person.id} name={person.name} size={40} decorative />
        <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
          <SheetTitle className='flex min-w-0 items-center gap-2'>
            <span className='truncate'>{name}</span>
            {person.disabled ? (
              <StatusBadge tone='neutral' size='sm'>
                {t('org.person.disabled')}
              </StatusBadge>
            ) : null}
          </SheetTitle>
          {/* Wraps rather than clips: "Mở hồ sơ" shares the row (a long address breaks anywhere). */}
          <SheetDescription className='wrap-anywhere'>
            {person.email || t('org.person.subtitle')}
          </SheetDescription>
        </div>
        {canEdit && canReadUsers ? (
          <Link
            to={profileLink(person.id)}
            // The profile drawer opens over the page; the sheet steps aside for it.
            onClick={onOpenProfile}
            className='inline-flex shrink-0 items-center gap-1 text-sm text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11'
          >
            {t('org.person.openProfile')}
            <ExternalLinkIcon aria-hidden className='size-3.5' />
          </Link>
        ) : null}
      </SheetHeader>
      <div className='flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4'>
        {request.error ? (
          <SettingsError error={request.error} retry={request.reload} />
        ) : !data ? (
          <SettingsLoading />
        ) : (
          <>
            <section
              aria-labelledby={`${id}-units`}
              className='flex flex-col gap-2'
            >
              <h3 id={`${id}-units`} className='text-sm font-medium'>
                {t('org.person.units', { count: lines.length })}
              </h3>
              {lines.length ? (
                <RadioGroup
                  aria-label={t('org.person.primaryLabel')}
                  value={data.primaryUnitId ?? ''}
                  disabled={!canEdit || editor.busy}
                  className='gap-0 divide-y rounded-lg border'
                  onValueChange={(next) => {
                    const line = lines.find((item) => item.id === next);
                    if (!line || line.isPrimary) return;
                    editor
                      .menu(membership(line))
                      .find((action) => action.key === 'primary')
                      ?.onClick?.();
                  }}
                >
                  {lines.map((line) => (
                    <div
                      key={line.id}
                      className='flex min-h-12 items-center gap-3 px-3 py-2 pointer-coarse:min-h-14'
                    >
                      <RadioGroupItem
                        value={line.id}
                        aria-label={t('org.person.makePrimary', {
                          unit: line.title,
                        })}
                        title={t(
                          canEdit
                            ? 'org.person.makePrimary'
                            : 'org.readOnly.hint',
                          { unit: line.title },
                        )}
                      />
                      <div className='flex min-w-0 flex-1 flex-col gap-1'>
                        <span className='flex min-w-0 flex-wrap items-center gap-1.5'>
                          <UnitLink
                            unit={line}
                            tone={toneOf(line.id)}
                            onSelect={onSelectUnit}
                          />
                          {line.isPrimary ? (
                            <StatusBadge tone='info' size='sm'>
                              {t('org.members.primaryUnit')}
                            </StatusBadge>
                          ) : null}
                          {line.effective ? null : (
                            <StatusBadge tone='neutral' size='sm'>
                              {t('org.user.off')}
                            </StatusBadge>
                          )}
                        </span>
                        <span className='flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground'>
                          {line.seats.map((seat) => (
                            <StatusBadge key={seat} tone='info' size='sm'>
                              {t(`org.positions.names.${seat}`)}
                            </StatusBadge>
                          ))}
                          <span>
                            {line.jobTitle ?? t('org.members.noTitle')}
                          </span>
                        </span>
                      </div>
                      {canEdit ? (
                        <RowActions
                          label={t('org.members.actionsFor', {
                            name: line.title,
                          })}
                          actions={editor
                            .menu(membership(line))
                            .filter((action) => action.key !== 'primary')}
                        />
                      ) : null}
                    </div>
                  ))}
                </RadioGroup>
              ) : (
                <EmptyLine>{t('org.person.noUnits')}</EmptyLine>
              )}
              {message ? (
                <p role='alert' className='text-sm text-destructive'>
                  {t(message)}
                </p>
              ) : (
                <SettingsError error={editor.error} inline />
              )}
              {canEdit ? (
                <div className='flex flex-col gap-1.5'>
                  <Label htmlFor={`${id}-add`}>{t('org.person.add')}</Label>
                  <div className='flex items-start gap-2'>
                    <div className='min-w-0 flex-1'>
                      <OrgUnitPicker
                        id={`${id}-add`}
                        label={t('org.person.add')}
                        value={adding?.id ?? null}
                        valueLabel={adding?.title}
                        toneOf={toneOf}
                        disabled={editor.busy}
                        onChange={(next, option) =>
                          setAdding(
                            next
                              ? { id: next, title: option?.title ?? next }
                              : null,
                          )
                        }
                      />
                    </div>
                    <PendingButton
                      variant='outline'
                      busy={editor.busy}
                      disabled={
                        !adding || lines.some((line) => line.id === adding.id)
                      }
                      onClick={() => {
                        if (!adding) return;
                        void editor
                          .add(adding, [{ id: person.id, name }], {
                            primary: !lines.length,
                            title: '',
                          })
                          .then((added) => {
                            if (added) setAdding(null);
                          });
                      }}
                    >
                      <PlusIcon />
                      {t('org.person.addButton')}
                    </PendingButton>
                  </div>
                  {adding && lines.some((line) => line.id === adding.id) ? (
                    <p className='text-xs text-muted-foreground'>
                      {t('org.person.alreadyIn', { unit: adding.title })}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </section>
            {held.length ? (
              <section
                aria-labelledby={`${id}-held`}
                className='flex flex-col gap-2'
              >
                <h3 id={`${id}-held`} className='text-sm font-medium'>
                  {t('org.person.heldAt')}
                </h3>
                <ul className='flex flex-col divide-y rounded-lg border'>
                  {held.map((unit) => (
                    <li
                      key={unit.id}
                      className='flex min-h-12 flex-wrap items-center gap-1.5 px-3 py-2'
                    >
                      <UnitLink
                        unit={unit}
                        tone={toneOf(unit.id)}
                        onSelect={onSelectUnit}
                      />
                      {seatsOf(unit.id).map((seat) => (
                        <StatusBadge key={seat} tone='info' size='sm'>
                          {t(`org.positions.names.${seat}`)}
                        </StatusBadge>
                      ))}
                      <span className='text-xs text-muted-foreground'>
                        {t('org.positions.notMember')}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )}
      </div>
      {editor.dialogs}
    </>
  );
}

/** A unit in the sheet: its chip, which opens the unit on the page. */
function UnitLink({
  unit,
  tone,
  onSelect,
}: {
  readonly unit: UnitRef;
  readonly tone: IdentityTone;
  readonly onSelect: (unitId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      type='button'
      className='min-w-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
      title={t('org.person.openUnit', { unit: unit.title })}
      onClick={() => onSelect(unit.id)}
    >
      <ToneChip tone={tone} icon={Building2Icon}>
        {unit.title}
      </ToneChip>
    </button>
  );
}
