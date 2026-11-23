import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  InboxIcon,
  RotateCcwIcon,
  UserRoundCogIcon,
  UsersRoundIcon,
  WorkflowIcon,
} from 'lucide-react';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { Link } from 'react-router';
import { useId, useState, type ReactElement, type ReactNode } from 'react';

import {
  AUTO_MODES,
  INTAKE_MODES,
  useRefreshWork,
  workRefusal,
  type AutoMode,
  type IntakeMode,
  type PersonRef,
  type UnitIntake,
  type WorkStep,
} from '#components/assignment/model';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';

import type { OrgUnitRow } from './model.js';
import { UserPicker } from './user-picker.js';

/**
 * Tab "Nhận việc" of a unit (assignment.md, "Cài đặt hệ thống → Tổ chức"): how the work sent to the unit is taken,
 * the person of Giao thẳng, and the rule and people of Chia tự động. Its dispatchers (head, deputies and the people
 * added) are shown only: they are set in Thành viên (access-redesign.md).
 * Reads `GET /api/work/units/:unitId/intake` (`settings:org.units` read); saves with `PUT` (update). A change applies to
 * work arriving after it; what already waits stays where it is.
 */
export function UnitIntakeTab({
  unit,
  canUpdate,
  onMembers,
}: {
  readonly unit: OrgUnitRow;
  readonly canUpdate: boolean;
  /** Opens Thành viên, where dispatchers are set. */
  readonly onMembers?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const intake = useListData<{ data: UnitIntake }>(
    `work/units/${encodeURIComponent(unit.id)}/intake`,
  );
  const data = intake.data?.data;
  if (!data)
    return intake.error ? (
      <div
        role='alert'
        className='flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm'
      >
        <span className='min-w-0 flex-1'>{t('assignment.intake.failed')}</span>
        <Button
          variant='outline'
          size='sm'
          className='pointer-coarse:min-h-11'
          onClick={intake.reload}
        >
          <RotateCcwIcon aria-hidden />
          {t('assignment.retry')}
        </Button>
      </div>
    ) : (
      <div className='grid gap-3' aria-busy='true'>
        <Skeleton className='h-40 w-full' />
        <Skeleton className='h-24 w-full' />
      </div>
    );
  return (
    <div className='flex flex-col gap-4'>
      <IntakeForm
        // A new read (after a save, or another unit) starts the form again from what is stored.
        key={`${unit.id}:${JSON.stringify(data)}`}
        unitId={unit.id}
        intake={data}
        canUpdate={canUpdate}
        onMembers={onMembers}
        onSaved={intake.reload}
      />
      <StepsHere unitId={unit.id} />
    </div>
  );
}

/** The Nhận việc tab as the reworked page mounts it (organization-ui.md, "Đường nối giữa T-C1 và T-C2"). */
export function UnitIntake({
  unitId,
  canEdit,
}: {
  readonly unitId: string;
  readonly canEdit: boolean;
}): ReactElement {
  return (
    <UnitIntakeTab unit={{ id: unitId } as OrgUnitRow} canUpdate={canEdit} />
  );
}

/**
 * Các bước gửi việc về đây (access-redesign.md, "Tổ chức › Nhận việc"): the enabled steps whose receiver is fixed to
 * this unit, from `GET /api/work/units/:unitId/steps`, each with its source and a link to it in Quy trình. Steps
 * choosing the unit by a field or by the document are not listed (the hint says so).
 */
function StepsHere({ unitId }: { readonly unitId: string }): ReactElement {
  const { t } = useTranslation();
  const canReadProcess = useCan({
    resource: { type: 'settings', id: 'process' },
    action: 'read',
  }).can;
  const steps = useListData<{ data: readonly WorkStep[] }>(
    `work/units/${encodeURIComponent(unitId)}/steps`,
  );
  const types = useListData<{
    data: readonly { type: string; title: string }[];
  }>('process/types', { active: canReadProcess });
  const typeTitle = (type: string) => {
    const title = types.data?.data.find((item) => item.type === type)?.title;
    return title ? t(title, { defaultValue: title }) : type;
  };
  const list = steps.data?.data;
  return (
    <Section icon={WorkflowIcon} title={t('assignment.intake.stepsTitle')}>
      <p className='text-sm text-muted-foreground'>
        {t('assignment.intake.stepsHint')}
      </p>
      {steps.error && !list ? (
        <p className='text-sm text-destructive'>
          {t(workRefusal(steps.error).key)}
        </p>
      ) : !list ? (
        <Skeleton className='h-12 w-full' />
      ) : list.length ? (
        <ul className='grid divide-y rounded-lg border'>
          {list.map((step) => (
            <li
              key={step.id}
              className='flex min-w-0 flex-col gap-1 p-3 sm:flex-row sm:items-center sm:gap-3'
            >
              <span className='grid min-w-0 flex-1 gap-0.5'>
                <span className='text-sm font-medium break-words'>
                  {t(step.title, { defaultValue: step.partKey })}
                </span>
                <span className='text-sm text-muted-foreground break-words'>
                  {t('assignment.intake.stepFrom', {
                    source: typeTitle(step.sourceType),
                    status: t(`docs.statuses.${step.on}`, {
                      defaultValue: step.on,
                    }),
                  })}
                </span>
              </span>
              {canReadProcess ? (
                <Link
                  to={`/settings/process/definitions/${encodeURIComponent(step.sourceType)}`}
                  className='inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline md:min-h-0'
                >
                  {t('assignment.intake.openStep')}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('assignment.intake.noSteps')}
        </p>
      )}
    </Section>
  );
}

function IntakeForm({
  unitId,
  intake,
  canUpdate,
  onMembers,
  onSaved,
}: {
  readonly unitId: string;
  readonly intake: UnitIntake;
  readonly canUpdate: boolean;
  readonly onMembers?: () => void;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const refresh = useRefreshWork();
  const id = useId();
  const [mode, setMode] = useState<IntakeMode>(intake.mode);
  const [assignee, setAssignee] = useState<PersonRef | null>(intake.assignee);
  const [autoMode, setAutoMode] = useState<AutoMode>(
    intake.autoMode ?? 'roundRobin',
  );
  // Dispatchers are set in Thành viên (access-redesign.md); saving here keeps them as they are.
  const extra = intake.dispatchers.filter((person) => !person.default);
  const [auto, setAuto] = useState<readonly string[]>(
    intake.autoAssignees.map((person) => person.id),
  );
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const fixed = intake.dispatchers.filter((person) => person.default);
  const missingAssignee = mode === 'direct' && !assignee;
  const memberName = (user: string) =>
    intake.members.find((person) => person.id === user)?.name ??
    intake.autoAssignees.find((person) => person.id === user)?.name ??
    user;
  // The people of Chia tự động in their order, then the members not picked.
  const ordered = [
    ...auto,
    ...intake.members
      .map((person) => person.id)
      .filter((user) => !auto.includes(user)),
  ];

  async function save() {
    setTried(true);
    if (missingAssignee) return;
    setBusy(true);
    try {
      await api.request({
        path: `work/units/${encodeURIComponent(unitId)}/intake`,
        method: 'PUT',
        json: {
          mode,
          assigneeId: mode === 'direct' ? (assignee?.id ?? null) : null,
          autoMode: mode === 'auto' ? autoMode : null,
          dispatcherIds: extra.map((person) => person.id),
          autoAssigneeIds: mode === 'auto' ? [...auto] : [],
        },
      });
      toaster.show({ type: 'success', title: t('assignment.intake.saved') });
      refresh();
      onSaved();
    } catch (error) {
      toaster.show({ type: 'error', title: t(workRefusal(error).key) });
    } finally {
      setBusy(false);
    }
  }

  const move = (user: string, by: -1 | 1) =>
    setAuto((current) => {
      const at = current.indexOf(user);
      const to = at + by;
      if (at < 0 || to < 0 || to >= current.length) return current;
      const next = [...current];
      next.splice(at, 1);
      next.splice(to, 0, user);
      return next;
    });

  return (
    <form
      className='flex flex-col gap-4'
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Section icon={InboxIcon} title={t('assignment.intake.mode')}>
        <p className='text-sm text-muted-foreground'>
          {t('assignment.intake.hint')}
        </p>
        <RadioGroup
          value={mode}
          disabled={!canUpdate}
          onValueChange={(value) => setMode(value as IntakeMode)}
          aria-label={t('assignment.intake.mode')}
          className='grid gap-0 divide-y rounded-lg border'
        >
          {INTAKE_MODES.map((value) => (
            <div key={value} className='flex items-start gap-3 p-3'>
              <RadioGroupItem
                id={`${id}-${value}`}
                value={value}
                className='mt-0.5'
              />
              <Label
                htmlFor={`${id}-${value}`}
                className='grid min-w-0 gap-0.5 leading-snug font-normal'
              >
                <span className='font-medium'>
                  {t(`assignment.intake.modes.${value}.title`)}
                </span>
                <span className='text-muted-foreground'>
                  {t(`assignment.intake.modes.${value}.description`)}
                </span>
              </Label>
            </div>
          ))}
        </RadioGroup>
        {mode === 'direct' ? (
          <div className='grid gap-1.5'>
            <Label htmlFor={`${id}-assignee`}>
              {t('assignment.intake.assignee')}
            </Label>
            <UserPicker
              id={`${id}-assignee`}
              label={t('assignment.intake.assignee')}
              value={assignee ? [assignee] : []}
              onChange={(people) => setAssignee(people[0] ?? null)}
              disabled={!canUpdate}
              invalid={tried && missingAssignee}
            />
            {tried && missingAssignee ? (
              <p role='alert' className='text-sm text-destructive'>
                {t('assignment.intake.assigneeRequired')}
              </p>
            ) : (
              <p className='text-sm text-muted-foreground'>
                {t('assignment.intake.assigneeHint')}
              </p>
            )}
          </div>
        ) : null}
        {mode === 'auto' ? (
          <div className='grid gap-3'>
            <fieldset className='grid gap-2'>
              <legend className='mb-1 text-sm font-medium'>
                {t('assignment.intake.autoMode')}
              </legend>
              <RadioGroup
                value={autoMode}
                disabled={!canUpdate}
                onValueChange={(value) => setAutoMode(value as AutoMode)}
                className='grid gap-0 divide-y rounded-lg border'
              >
                {AUTO_MODES.map((value) => (
                  <div key={value} className='flex items-start gap-3 p-3'>
                    <RadioGroupItem
                      id={`${id}-auto-${value}`}
                      value={value}
                      className='mt-0.5'
                    />
                    <Label
                      htmlFor={`${id}-auto-${value}`}
                      className='grid min-w-0 gap-0.5 leading-snug font-normal'
                    >
                      <span className='font-medium'>
                        {t(`assignment.intake.autoModes.${value}.title`)}
                      </span>
                      <span className='text-muted-foreground'>
                        {t(`assignment.intake.autoModes.${value}.description`)}
                      </span>
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </fieldset>
            <fieldset className='grid gap-2'>
              <legend className='mb-1 text-sm font-medium'>
                {t('assignment.intake.autoAssignees')}
              </legend>
              <p className='text-sm text-muted-foreground'>
                {auto.length
                  ? t('assignment.intake.autoAssigneesPicked', {
                      count: auto.length,
                    })
                  : t('assignment.intake.everyMember')}
              </p>
              {ordered.length ? (
                <ul className='grid divide-y rounded-lg border'>
                  {ordered.map((user) => {
                    const picked = auto.includes(user);
                    const at = auto.indexOf(user);
                    const name = memberName(user);
                    const open =
                      intake.members.find((person) => person.id === user)
                        ?.open ?? 0;
                    return (
                      <li
                        key={user}
                        className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2'
                      >
                        <label className='flex min-h-11 min-w-0 flex-1 items-center gap-3 md:min-h-9'>
                          <Checkbox
                            checked={picked}
                            disabled={!canUpdate}
                            onCheckedChange={(next) =>
                              setAuto((current) =>
                                next
                                  ? [...current, user]
                                  : current.filter((value) => value !== user),
                              )
                            }
                          />
                          <PersonAvatar
                            id={user}
                            name={name}
                            size={24}
                            decorative
                          />
                          <span className='min-w-0 text-sm break-words'>
                            {name}
                          </span>
                        </label>
                        <span className='text-xs text-muted-foreground tabular-nums'>
                          {t('assignment.dispatch.openCount', { count: open })}
                        </span>
                        {picked && canUpdate ? (
                          <span className='flex items-center gap-1'>
                            <Button
                              type='button'
                              variant='ghost'
                              size='icon'
                              className='pointer-coarse:size-11'
                              disabled={at === 0}
                              aria-label={t('assignment.intake.moveUp', {
                                name,
                              })}
                              title={t('assignment.intake.moveUp', { name })}
                              onClick={() => move(user, -1)}
                            >
                              <ArrowUpIcon />
                            </Button>
                            <Button
                              type='button'
                              variant='ghost'
                              size='icon'
                              className='pointer-coarse:size-11'
                              disabled={at === auto.length - 1}
                              aria-label={t('assignment.intake.moveDown', {
                                name,
                              })}
                              title={t('assignment.intake.moveDown', { name })}
                              onClick={() => move(user, 1)}
                            >
                              <ArrowDownIcon />
                            </Button>
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className='text-sm text-muted-foreground'>
                  {t('assignment.intake.noMembers')}
                </p>
              )}
            </fieldset>
          </div>
        ) : null}
      </Section>
      <Section
        icon={UserRoundCogIcon}
        title={t('assignment.intake.dispatchers')}
      >
        <p className='text-sm text-muted-foreground'>
          {t('assignment.intake.dispatchersReadOnly')}
        </p>
        {fixed.length || extra.length ? (
          <ul className='flex flex-wrap gap-2'>
            {[...fixed, ...extra].map((person) => (
              <li
                key={person.id}
                className='flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1.5'
              >
                <PersonAvatar
                  id={person.id}
                  name={person.name}
                  size={24}
                  decorative
                />
                <span className='grid min-w-0'>
                  <span className='text-sm break-words'>{person.name}</span>
                  <span className='text-xs text-muted-foreground'>
                    {person.default
                      ? t('assignment.intake.defaultDispatcher')
                      : t('assignment.intake.addedDispatcher')}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('assignment.intake.noLeader')}
          </p>
        )}
        {onMembers ? (
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='self-start pointer-coarse:min-h-11'
            onClick={onMembers}
          >
            {t('org.overview.editInMembers')}
          </Button>
        ) : null}
      </Section>
      {canUpdate ? (
        <div className='flex flex-wrap items-center gap-3'>
          <Button
            type='submit'
            disabled={busy}
            className='pointer-coarse:min-h-11'
          >
            {t('assignment.intake.save')}
          </Button>
          <p className='min-w-0 flex-1 text-sm text-muted-foreground'>
            {t('assignment.intake.laterOnly')}
          </p>
        </div>
      ) : null}
    </form>
  );
}

/** A framed block of the tab, its title with a 24px tile, as the unit's other blocks. */
function Section({
  icon,
  title,
  children,
}: {
  readonly icon: typeof UsersRoundIcon;
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-3 rounded-xl border p-3 sm:p-4'>
      <div className='flex items-center gap-2'>
        <IconTile icon={icon} tone='teal' size={24} />
        <h3 className='flex-1 text-sm font-semibold'>{title}</h3>
      </div>
      {children}
    </section>
  );
}
