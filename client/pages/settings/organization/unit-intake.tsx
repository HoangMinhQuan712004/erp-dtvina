import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  InboxIcon,
  RotateCcwIcon,
  ShuffleIcon,
  UserRoundIcon,
  UsersRoundIcon,
  WorkflowIcon,
  XIcon,
} from 'lucide-react';
import { useId, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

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
import { FeedbackForm } from '#components/feedback-form';
import { IconTile } from '#components/icon-tile';
import { InfoTip, SegmentedFilter } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import type { IdentityTone } from '#components/tone';
import { ToneChip } from '#components/tone-chip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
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
import { Label } from '#components/ui/label';
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';
import { Skeleton } from '#components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { useListData } from '#hooks/use-list-data';
import { PHONE_SHEET } from '#lib/phone-sheet';

import { TOUCH_BUTTONS, type OrgUnitRow } from './model.js';
import { UserPicker } from './user-picker.js';

/** Each way of taking work keeps one identity tone on its chip. */
const MODE_TONES: Record<IntakeMode, IdentityTone> = {
  dispatch: 'blue',
  direct: 'violet',
  auto: 'teal',
  pool: 'amber',
};

/** And one icon, on the choice cards of Đổi cách nhận. */
const MODE_ICONS: Record<IntakeMode, typeof InboxIcon> = {
  dispatch: InboxIcon,
  direct: UserRoundIcon,
  auto: ShuffleIcon,
  pool: UsersRoundIcon,
};

/**
 * Tab "Nhận việc" of a unit (organization-ui.md, mục 5; assignment.md, "Cài đặt hệ thống → Tổ chức"): the way in use as
 * a chip and a sentence, who it involves just below, "Đổi cách nhận" opening the four ways in a dialog that saves on
 * Lưu, and under it, without scrolling, the steps that send work here. Dispatchers are shown only: they are set in
 * Thành viên (access-redesign.md).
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
  const [editing, setEditing] = useState(false);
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
        <Skeleton className='h-28 w-full' />
        <Skeleton className='h-24 w-full' />
      </div>
    );

  const change = canUpdate ? (
    <Button variant='outline' onClick={() => setEditing(true)}>
      {t('orgChart.intake.change')}
    </Button>
  ) : (
    <span className='inline-flex items-center gap-1'>
      <Button variant='outline' disabled>
        {t('orgChart.intake.change')}
      </Button>
      <InfoTip label={t('orgChart.children.readOnlyLabel')}>
        {t('orgChart.children.readOnly')}
      </InfoTip>
    </span>
  );

  return (
    <div className={cn('flex flex-col gap-4', TOUCH_BUTTONS)}>
      <Section
        icon={InboxIcon}
        title={t('assignment.intake.mode')}
        badge={
          <ToneChip tone={MODE_TONES[data.mode]}>
            {t(`assignment.intake.modes.${data.mode}.title`)}
          </ToneChip>
        }
        end={change}
      >
        <p className='text-sm text-muted-foreground'>
          {t(`assignment.intake.modes.${data.mode}.description`)}
        </p>
        <IntakePeople intake={data} onMembers={onMembers} />
      </Section>
      <StepsHere unitId={unit.id} />
      {editing ? (
        <IntakeDialog
          // A new read starts the dialog again from what is stored.
          key={JSON.stringify(data)}
          unitId={unit.id}
          intake={data}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            intake.reload();
          }}
        />
      ) : null}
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

/** Who the way in use involves, written just under it: the dispatchers, the person of Giao thẳng, or the rota. */
function IntakePeople({
  intake,
  onMembers,
}: {
  readonly intake: UnitIntake;
  readonly onMembers?: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const person = (who: PersonRef, note?: ReactNode) => (
    <li key={who.id} className='inline-flex min-w-0 items-center gap-1.5'>
      <PersonAvatar id={who.id} name={who.name} size={24} decorative />
      <span className='min-w-0 text-sm break-words'>{who.name}</span>
      {note}
    </li>
  );
  if (intake.mode === 'dispatch') {
    const leaders = intake.dispatchers.filter((who) => who.default);
    const added = intake.dispatchers.filter((who) => !who.default);
    return (
      <div className='flex flex-col gap-2'>
        <span className='text-sm font-medium'>
          {t('assignment.intake.dispatchers')}
        </span>
        {leaders.length || added.length ? (
          <ul className='flex flex-wrap items-center gap-x-4 gap-y-2'>
            {leaders.map((who) => person(who))}
            {added.map((who) =>
              person(
                who,
                <ToneChip tone='cyan'>
                  {t('assignment.intake.addedDispatcher')}
                </ToneChip>,
              ),
            )}
          </ul>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('assignment.intake.noLeader')}
          </p>
        )}
        <p className='flex flex-wrap items-center gap-2 text-sm text-muted-foreground'>
          {t('orgChart.intake.setInMembers')}
          {onMembers ? (
            <Button
              variant='link'
              size='sm'
              className='h-auto p-0'
              onClick={onMembers}
            >
              {t('org.overview.editInMembers')}
            </Button>
          ) : null}
        </p>
      </div>
    );
  }
  if (intake.mode === 'direct')
    return (
      <div className='flex flex-wrap items-center gap-2'>
        <span className='text-sm font-medium'>
          {t('assignment.intake.assignee')}
        </span>
        {intake.assignee ? (
          <ul className='flex'>{person(intake.assignee)}</ul>
        ) : (
          <span className='text-sm text-muted-foreground'>
            {t('orgChart.intake.nobodyPicked')}
          </span>
        )}
      </div>
    );
  if (intake.mode === 'auto')
    return (
      <div className='flex flex-col gap-2'>
        <span className='text-sm font-medium'>
          {t('orgChart.intake.autoTo', {
            rule: t(
              `assignment.intake.autoModes.${intake.autoMode ?? 'roundRobin'}.title`,
            ),
          })}
        </span>
        {intake.autoAssignees.length ? (
          <ol className='flex flex-wrap items-center gap-x-4 gap-y-2'>
            {intake.autoAssignees.map((who) =>
              person(
                who,
                isMember(intake, who.id) ? null : (
                  <ToneChip tone='slate'>{t('orgChart.intake.left')}</ToneChip>
                ),
              ),
            )}
          </ol>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('assignment.intake.everyMember')}
          </p>
        )}
      </div>
    );
  return null;
}

/**
 * Các bước gửi việc về đây (access-redesign.md, "Tổ chức › Nhận việc"): the enabled steps whose receiver is fixed to
 * this unit, from `GET /api/work/units/:unitId/steps`, each with its process, the document it starts from and the one
 * it makes, and a link to it in Quy trình. Steps choosing the unit by a field or by the document are not listed (the
 * hint says so).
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
  const flow = (step: WorkStep) =>
    t('orgChart.intake.flow', {
      source: typeTitle(step.sourceType),
      target: typeTitle(step.targetType),
      status: t(`docs.statuses.${step.on}`, { defaultValue: step.on }),
    });
  const open = (step: WorkStep) =>
    canReadProcess ? (
      <Link
        to={`/settings/process/definitions/${encodeURIComponent(step.sourceType)}`}
        className='inline-flex items-center text-sm text-primary underline-offset-4 hover:underline'
      >
        {t('assignment.intake.openStep')}
      </Link>
    ) : null;
  return (
    <Section
      icon={WorkflowIcon}
      title={t('assignment.intake.stepsTitle')}
      badge={
        list ? (
          <span className='text-sm text-muted-foreground tabular-nums'>
            {list.length}
          </span>
        ) : null
      }
    >
      {steps.error && !list ? (
        <p className='text-sm text-destructive'>
          {t(workRefusal(steps.error).key)}
        </p>
      ) : !list ? (
        <Skeleton className='h-12 w-full' />
      ) : list.length ? (
        <>
          <Table className='max-md:hidden'>
            <TableHeader>
              <TableRow>
                <TableHead>{t('orgChart.intake.process')}</TableHead>
                <TableHead>{t('orgChart.intake.step')}</TableHead>
                <TableHead>{t('orgChart.intake.flowColumn')}</TableHead>
                <TableHead>
                  <span className='sr-only'>
                    {t('orgChart.children.columns.actions')}
                  </span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((step) => (
                <TableRow key={step.id}>
                  <TableCell className='whitespace-normal'>
                    {typeTitle(step.sourceType)}
                  </TableCell>
                  <TableCell className='font-medium whitespace-normal'>
                    {t(step.title, { defaultValue: step.partKey })}
                  </TableCell>
                  <TableCell className='whitespace-normal text-muted-foreground'>
                    {flow(step)}
                  </TableCell>
                  <TableCell className='text-right'>{open(step)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <ul className='grid divide-y rounded-lg border md:hidden'>
            {list.map((step) => (
              <li key={step.id} className='flex min-w-0 flex-col gap-1 p-3'>
                <span className='text-sm font-medium break-words'>
                  {t(step.title, { defaultValue: step.partKey })}
                </span>
                <span className='text-sm text-muted-foreground break-words'>
                  {flow(step)}
                </span>
                {open(step)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('assignment.intake.noSteps')}
        </p>
      )}
      <p className='text-xs text-muted-foreground'>
        {t('assignment.intake.stepsHint')}
      </p>
    </Section>
  );
}

/**
 * Đổi cách nhận: the four ways, the person of Giao thẳng and the rule and people of Chia tự động, saved on Lưu.
 * Dispatchers are kept as they are: they are set in Thành viên. A plain dialog, since the tab has no route of its own:
 * closing it with a change asks first, with the overlay's own words.
 */
function IntakeDialog({
  unitId,
  intake,
  onClose,
  onSaved,
}: {
  readonly unitId: string;
  readonly intake: UnitIntake;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const refresh = useRefreshWork();
  const id = useId();
  const formId = `${id}-form`;
  const [mode, setMode] = useState<IntakeMode>(intake.mode);
  const [assignee, setAssignee] = useState<PersonRef | null>(intake.assignee);
  const [autoMode, setAutoMode] = useState<AutoMode>(
    intake.autoMode ?? 'roundRobin',
  );
  const [auto, setAuto] = useState<readonly string[]>(
    intake.autoAssignees.map((person) => person.id),
  );
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [asking, setAsking] = useState(false);
  const extra = intake.dispatchers.filter((person) => !person.default);
  const missingAssignee = mode === 'direct' && !assignee;

  const saved = {
    mode: intake.mode,
    assignee: intake.assignee?.id ?? null,
    autoMode: intake.autoMode ?? 'roundRobin',
    auto: intake.autoAssignees.map((person) => person.id),
  };
  const values = {
    mode,
    assignee: assignee?.id ?? null,
    autoMode,
    auto: [...auto],
  };
  const changed = JSON.stringify(values) !== JSON.stringify(saved);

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
    setError(undefined);
    try {
      await api.request({
        path: `work/units/${encodeURIComponent(unitId)}/intake`,
        method: 'PUT',
        json: {
          mode,
          assigneeId: mode === 'direct' ? (assignee?.id ?? null) : null,
          autoMode: mode === 'auto' ? autoMode : null,
          dispatcherIds: extra.map((person) => person.id),
          // Only members: someone who left the unit since is refused by the server (INTAKE_INVALID).
          autoAssigneeIds:
            mode === 'auto'
              ? auto.filter((user) => isMember(intake, user))
              : [],
        },
      });
      toaster.show({ type: 'success', title: t('assignment.intake.saved') });
      refresh();
      onSaved();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  }

  const leave = () => {
    if (busy) return;
    if (changed) setAsking(true);
    else onClose();
  };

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
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) leave();
        }}
      >
        <DialogContent
          className={cn(
            'flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-lg',
            PHONE_SHEET,
            TOUCH_BUTTONS,
          )}
        >
          <DialogHeader className='shrink-0'>
            <DialogTitle>{t('orgChart.intake.dialogTitle')}</DialogTitle>
            <DialogDescription>
              {t('assignment.intake.laterOnly')}
            </DialogDescription>
          </DialogHeader>
          <FeedbackForm
            id={formId}
            noValidate
            submitting={busy}
            values={() => values}
            savedValues={saved}
            error={error}
            errorContent={error ? t(workRefusal(error).key) : undefined}
            className='-mx-6 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6'
            onSubmit={(event) => {
              event.preventDefault();
              return save();
            }}
          >
            {/* Four small cards, two by two: an icon, the name and one line; the chosen one's full sentence below. */}
            <div className='grid gap-2'>
              <RadioGroup
                value={mode}
                onValueChange={(value) => setMode(value as IntakeMode)}
                aria-label={t('assignment.intake.mode')}
                className='grid grid-cols-2 gap-2'
              >
                {INTAKE_MODES.map((value) => (
                  <Label
                    key={value}
                    htmlFor={`${id}-${value}`}
                    className='flex min-h-11 min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border bg-card p-2.5 leading-snug font-normal has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-data-checked:border-primary has-data-checked:bg-accent'
                  >
                    {/* The radio renders a hidden input beside it; wrapped, neither takes a place in the card's row. */}
                    <span className='sr-only'>
                      <RadioGroupItem id={`${id}-${value}`} value={value} />
                    </span>
                    <IconTile
                      icon={MODE_ICONS[value]}
                      tone={MODE_TONES[value]}
                      size={32}
                    />
                    <span className='grid min-w-0 gap-0.5'>
                      <span className='font-medium'>
                        {t(`assignment.intake.modes.${value}.title`)}
                      </span>
                      <span className='text-xs text-muted-foreground'>
                        {t(`orgChart.intake.short.${value}`)}
                      </span>
                    </span>
                  </Label>
                ))}
              </RadioGroup>
              <p className='text-sm text-muted-foreground'>
                {t(`assignment.intake.modes.${mode}.description`)}
              </p>
            </div>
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
                <div className='grid gap-1.5'>
                  <span className='text-sm font-medium'>
                    {t('assignment.intake.autoMode')}
                  </span>
                  <SegmentedFilter
                    label={t('assignment.intake.autoMode')}
                    value={autoMode}
                    options={AUTO_MODES.map((value) => ({
                      value,
                      label: t(`assignment.intake.autoModes.${value}.title`),
                    }))}
                    onChange={setAutoMode}
                  />
                  <p className='text-sm text-muted-foreground'>
                    {t(`assignment.intake.autoModes.${autoMode}.description`)}
                  </p>
                </div>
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
                        // Picked once, since moved out of the unit: said so, with a button to drop them.
                        if (!isMember(intake, user))
                          return (
                            <li
                              key={user}
                              className='flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 md:min-h-9'
                            >
                              <PersonAvatar
                                id={user}
                                name={name}
                                size={24}
                                decorative
                              />
                              <span className='min-w-0 text-sm break-words text-muted-foreground'>
                                {name}
                              </span>
                              <ToneChip tone='slate'>
                                {t('orgChart.intake.left')}
                              </ToneChip>
                              <Button
                                type='button'
                                variant='ghost'
                                size='icon'
                                className='ml-auto pointer-coarse:size-11'
                                aria-label={t('orgChart.intake.dropLeft', {
                                  name,
                                })}
                                title={t('orgChart.intake.dropLeft', { name })}
                                onClick={() =>
                                  setAuto((current) =>
                                    current.filter((value) => value !== user),
                                  )
                                }
                              >
                                <XIcon />
                              </Button>
                            </li>
                          );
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
                                onCheckedChange={(next) =>
                                  setAuto((current) =>
                                    next
                                      ? [...current, user]
                                      : current.filter(
                                          (value) => value !== user,
                                        ),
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
                              {t('assignment.dispatch.openCount', {
                                count: open,
                              })}
                            </span>
                            {picked ? (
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
                                  title={t('assignment.intake.moveUp', {
                                    name,
                                  })}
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
                                  title={t('assignment.intake.moveDown', {
                                    name,
                                  })}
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
          </FeedbackForm>
          <DialogFooter className='shrink-0'>
            <Button variant='outline' disabled={busy} onClick={leave}>
              {t('settings.cancel')}
            </Button>
            <PendingButton busy={busy} type='submit' form={formId}>
              {t('assignment.intake.save')}
            </PendingButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('routeOverlay.discardTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('routeOverlay.discardDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {t('routeOverlay.keepEditing')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setAsking(false);
                onClose();
              }}
            >
              {t('routeOverlay.discard')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** A framed block of the tab, its title with a 24px tile, as the unit's other blocks. */
function Section({
  icon,
  title,
  badge,
  end,
  children,
}: {
  readonly icon: typeof InboxIcon;
  readonly title: string;
  /** Beside the title, such as the way in use or a count. */
  readonly badge?: ReactNode;
  /** At the right end of the title line, such as the button that changes it. */
  readonly end?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-3 rounded-xl border p-3 sm:p-4'>
      <div className='flex flex-wrap items-center gap-2'>
        <IconTile icon={icon} tone='teal' size={24} />
        <h3 className='text-sm font-semibold'>{title}</h3>
        {badge}
        {end ? <span className='ml-auto'>{end}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** Whether a person is still a member of the unit the intake belongs to. */
function isMember(intake: UnitIntake, userId: string): boolean {
  return intake.members.some((person) => person.id === userId);
}
