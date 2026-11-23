import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList, Pencil } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  TARGET_RULES,
  useRefreshWork,
  workRefusal,
  type TargetRule,
  type UnitIntake,
  type WorkStep,
} from '#components/assignment/model';
import { IconTile } from '#components/icon-tile';
import { OrgUnitPicker } from '#components/org-unit-picker';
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
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Skeleton } from '#components/ui/skeleton';
import { Switch } from '#components/ui/switch';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';

import { useProcessCan } from './data.js';

/**
 * "Phân việc" on a type's page in System settings › Quy trình (assignment.md, "Cấu hình"): every execution part of the
 * type that can make work, whether it is on, where the work goes and its two deadlines. Reading needs
 * `settings:process` read; editing needs `assignment`. A change is a new version; work already made keeps its own.
 */
export function WorkSteps({
  type,
}: {
  readonly type: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const canEdit = useProcessCan('assignment');
  const list = useListData<{ data: readonly WorkStep[] }>(
    `work/steps?type=${encodeURIComponent(type)}`,
    { keepPreviousData: true },
  );
  const [editing, setEditing] = useState<WorkStep | null>(null);
  const steps = list.data?.data;
  if (steps && !steps.length) return null;
  return (
    <section className='grid min-w-0 gap-3 rounded-lg border bg-card p-4'>
      <div className='flex min-w-0 flex-wrap items-center gap-2'>
        <IconTile icon={ClipboardList} tone='teal' size={24} />
        <h2 className='min-w-0 flex-1 text-sm font-semibold break-words'>
          {t('assignment.steps.title')}
        </h2>
      </div>
      <p className='text-sm text-muted-foreground'>
        {t('assignment.steps.hint')}
      </p>
      {list.error && !steps ? (
        <div className='flex flex-wrap items-center gap-2 text-sm'>
          <span className='min-w-0 flex-1 text-destructive'>
            {t(workRefusal(list.error).key)}
          </span>
          <Button variant='outline' size='sm' onClick={list.reload}>
            {t('assignment.retry')}
          </Button>
        </div>
      ) : !steps ? (
        <Skeleton className='h-16 w-full' />
      ) : (
        <ul className='grid divide-y rounded-md border'>
          {steps.map((step) => (
            <li
              key={step.id}
              className='flex min-w-0 flex-col gap-2 p-3 @md/drawer:flex-row @md/drawer:items-center'
            >
              <div className='grid min-w-0 flex-1 gap-0.5'>
                <span className='text-sm font-medium break-words'>
                  {t(step.title, { defaultValue: step.partKey })}
                </span>
                <span className='text-sm text-muted-foreground break-words'>
                  {t('assignment.steps.when', {
                    status: t(`docs.statuses.${step.on}`, {
                      defaultValue: step.on,
                    }),
                  })}
                </span>
                <span className='text-sm break-words'>
                  {targetText(t, step)}
                </span>
                <StepIntake step={step} />
                <span className='text-sm text-muted-foreground tabular-nums'>
                  {t('assignment.steps.deadlines', {
                    dispatch: hoursText(t, step.dispatchDueHours),
                    work: hoursText(t, step.workDueHours),
                  })}
                </span>
              </div>
              <div className='flex shrink-0 items-center gap-2'>
                <span className='rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground'>
                  {step.enabled
                    ? t('assignment.steps.on')
                    : t('assignment.steps.off')}
                </span>
                {canEdit ? (
                  <Button
                    variant='outline'
                    size='sm'
                    className='pointer-coarse:min-h-11'
                    onClick={() => setEditing(step)}
                  >
                    <Pencil aria-hidden='true' />
                    {t('assignment.steps.edit')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <StepDialog
          step={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            list.reload();
          }}
          onStale={list.reload}
        />
      ) : null}
    </section>
  );
}

type Translate = ReturnType<typeof useTranslation>['t'];

/**
 * How the step's receiving unit takes its work (access-redesign.md, "Quy trình › Phân việc"): read from that unit's
 * Nhận việc, with a link there, where it is set. A unit picked per document has no one answer.
 */
function StepIntake({
  step,
}: {
  readonly step: WorkStep;
}): ReactElement | null {
  const { t } = useTranslation();
  const canReadOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'read',
  }).can;
  const fixed = step.targetRule === 'fixed' ? step.targetUnitId : null;
  const intake = useListData<{ data: UnitIntake }>(
    `work/units/${encodeURIComponent(fixed ?? '-')}/intake`,
    { active: Boolean(fixed) && canReadOrg },
  );
  if (step.targetRule !== 'fixed')
    return (
      <span className='text-sm text-muted-foreground break-words'>
        {t('assignment.steps.intakePerDocument')}
      </span>
    );
  const mode = intake.data?.data.mode;
  if (!fixed || !mode) return null;
  return (
    <span className='flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground'>
      <span className='break-words'>
        {t('assignment.steps.intakeOf', {
          unit: step.targetUnitTitle ?? fixed,
          mode: t(`assignment.intake.modes.${mode}.title`),
        })}
      </span>
      <Link
        to={{
          pathname: '/settings/organization',
          search: `?unit=${encodeURIComponent(fixed)}&tab=work`,
        }}
        className='inline-flex min-h-11 items-center text-primary underline-offset-4 hover:underline md:min-h-0'
      >
        {t('assignment.steps.openIntake')}
      </Link>
    </span>
  );
}

function hoursText(t: Translate, hours: number | null): string {
  return hours
    ? t('assignment.steps.hours', { count: hours })
    : t('assignment.steps.noDeadline');
}

function targetText(t: Translate, step: WorkStep): string {
  if (step.targetRule === 'fixed')
    return step.targetUnitTitle
      ? t('assignment.steps.rules.fixedTo', { unit: step.targetUnitTitle })
      : t('assignment.steps.rules.fixedNone');
  if (step.targetRule === 'field') {
    const field = step.unitFields.find(
      (entry) => entry.name === step.targetField,
    );
    return t('assignment.steps.rules.fieldOf', {
      field: field
        ? t(field.title, { defaultValue: field.name })
        : (step.targetField ?? ''),
    });
  }
  return t('assignment.steps.rules.sourceUnit.title');
}

interface Draft {
  readonly enabled: boolean;
  readonly targetRule: TargetRule;
  readonly targetUnitId: string | null;
  readonly targetUnitTitle: string | null;
  readonly targetField: string | null;
  readonly dispatchDueHours: string;
  readonly workDueHours: string;
}

/** Hours as typed: empty is no deadline; otherwise a whole number from 1 to a year. */
function parseHours(text: string): number | null | 'invalid' {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return 'invalid';
  const value = Number(trimmed);
  return value >= 1 && value <= 8760 ? value : 'invalid';
}

function StepDialog({
  step,
  onClose,
  onSaved,
  onStale,
}: {
  readonly step: WorkStep;
  readonly onClose: () => void;
  readonly onSaved: () => void;
  readonly onStale: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const refresh = useRefreshWork();
  const id = useId();
  const [busy, setBusy] = useState(false);
  // One operation key per Lưu, reused by its retries: a retried save writes one version (submission.md; assignment.md).
  const submission = useSubmission();
  const [tried, setTried] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    enabled: step.enabled,
    targetRule: step.targetRule,
    targetUnitId: step.targetUnitId,
    targetUnitTitle: step.targetUnitTitle,
    targetField: step.targetField,
    dispatchDueHours: step.dispatchDueHours
      ? String(step.dispatchDueHours)
      : '',
    workDueHours: step.workDueHours ? String(step.workDueHours) : '',
  });
  const update = (patch: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const dispatchHours = parseHours(draft.dispatchDueHours);
  const workHours = parseHours(draft.workDueHours);
  const missingUnit = draft.targetRule === 'fixed' && !draft.targetUnitId;
  const missingField = draft.targetRule === 'field' && !draft.targetField;
  const invalid =
    missingUnit ||
    missingField ||
    dispatchHours === 'invalid' ||
    workHours === 'invalid';
  const rules = TARGET_RULES.filter(
    (rule) => rule !== 'field' || step.unitFields.length,
  );

  const save = async () => {
    setTried(true);
    if (invalid) return;
    setBusy(true);
    try {
      const path = `work/steps/${encodeURIComponent(step.id)}`;
      const json = {
        enabled: draft.enabled,
        targetRule: draft.targetRule,
        targetUnitId: draft.targetRule === 'fixed' ? draft.targetUnitId : null,
        targetField: draft.targetRule === 'field' ? draft.targetField : null,
        dispatchDueHours: dispatchHours,
        workDueHours: workHours,
        expectedVersion: step.version,
      };
      const saved = await submission.run({ path, json }, (key, signal) =>
        api
          .request({
            path,
            method: 'PUT',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!saved) return;
      toaster.show({ type: 'success', title: t('assignment.steps.saved') });
      refresh();
      onSaved();
    } catch (error) {
      settleSubmission(submission, error);
      const refusal = workRefusal(error);
      toaster.show({
        type: 'error',
        title: t(
          isPendingSubmission(error) ? PENDING_SUBMISSION_MESSAGE : refusal.key,
        ),
      });
      if (refusal.reason === 'STEP_CONFLICT') onStale();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>
            {t(step.title, { defaultValue: step.partKey })}
          </DialogTitle>
          <DialogDescription>
            {t('assignment.steps.editDescription')}
          </DialogDescription>
        </DialogHeader>
        <form
          className='grid gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className='flex items-center gap-3'>
            <Switch
              id={`${id}-enabled`}
              checked={draft.enabled}
              onCheckedChange={(checked) => update({ enabled: checked })}
            />
            <Label htmlFor={`${id}-enabled`} className='font-normal'>
              {t('assignment.steps.enabled')}
            </Label>
          </div>
          <fieldset className='grid gap-2'>
            <legend className='mb-1 text-sm font-medium'>
              {t('assignment.steps.target')}
            </legend>
            <RadioGroup
              value={draft.targetRule}
              onValueChange={(value) =>
                update({ targetRule: value as TargetRule })
              }
              className='grid gap-0 divide-y rounded-md border'
            >
              {rules.map((rule) => (
                <div key={rule} className='flex items-start gap-3 p-3'>
                  <RadioGroupItem
                    id={`${id}-${rule}`}
                    value={rule}
                    className='mt-0.5'
                  />
                  <Label
                    htmlFor={`${id}-${rule}`}
                    className='grid gap-0.5 leading-snug font-normal'
                  >
                    <span className='font-medium'>
                      {t(`assignment.steps.rules.${rule}.title`)}
                    </span>
                    <span className='text-muted-foreground'>
                      {t(`assignment.steps.rules.${rule}.description`)}
                    </span>
                  </Label>
                </div>
              ))}
            </RadioGroup>
          </fieldset>
          {draft.targetRule === 'fixed' ? (
            <div className='grid gap-1.5'>
              <Label htmlFor={`${id}-unit`}>{t('assignment.steps.unit')}</Label>
              <OrgUnitPicker
                id={`${id}-unit`}
                label={t('assignment.steps.unit')}
                value={draft.targetUnitId}
                valueLabel={draft.targetUnitTitle ?? undefined}
                onChange={(unit, option) =>
                  update({
                    targetUnitId: unit,
                    targetUnitTitle: option?.path ?? null,
                  })
                }
                invalid={tried && missingUnit}
              />
              {tried && missingUnit ? (
                <p role='alert' className='text-sm text-destructive'>
                  {t('assignment.steps.unitRequired')}
                </p>
              ) : null}
            </div>
          ) : null}
          {draft.targetRule === 'field' ? (
            <div className='grid gap-1.5'>
              <Label htmlFor={`${id}-field`}>
                {t('assignment.steps.field')}
              </Label>
              <Select
                value={draft.targetField ?? ''}
                onValueChange={(value) =>
                  update({ targetField: value ? String(value) : null })
                }
              >
                <SelectTrigger
                  id={`${id}-field`}
                  className='w-full pointer-coarse:min-h-11'
                  aria-invalid={(tried && missingField) || undefined}
                >
                  <SelectValue>
                    {(value: string) => {
                      const field = step.unitFields.find(
                        (entry) => entry.name === value,
                      );
                      return field
                        ? t(field.title, { defaultValue: field.name })
                        : t('assignment.steps.fieldPick');
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {step.unitFields.map((field) => (
                    <SelectItem key={field.name} value={field.name}>
                      {t(field.title, { defaultValue: field.name })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {tried && missingField ? (
                <p role='alert' className='text-sm text-destructive'>
                  {t('assignment.steps.fieldRequired')}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className='grid gap-3 sm:grid-cols-2'>
            <HoursField
              id={`${id}-dispatch`}
              label={t('assignment.steps.dispatchDue')}
              value={draft.dispatchDueHours}
              onChange={(value) => update({ dispatchDueHours: value })}
              invalid={tried && dispatchHours === 'invalid'}
            />
            <HoursField
              id={`${id}-work`}
              label={t('assignment.steps.workDue')}
              value={draft.workDueHours}
              onChange={(value) => update({ workDueHours: value })}
              invalid={tried && workHours === 'invalid'}
            />
          </div>
          <p className='text-sm text-muted-foreground'>
            {t('assignment.steps.laterOnly')}
          </p>
          <DialogFooter>
            <Button type='button' variant='outline' onClick={onClose}>
              {t('assignment.cancel')}
            </Button>
            <Button type='submit' disabled={busy}>
              {t('assignment.steps.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function HoursField({
  id,
  label,
  value,
  onChange,
  invalid,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='grid gap-1.5'>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode='numeric'
        value={value}
        placeholder={t('assignment.steps.noDeadline')}
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      <p
        id={`${id}-hint`}
        role={invalid ? 'alert' : undefined}
        className={
          invalid ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'
        }
      >
        {invalid
          ? t('assignment.steps.hoursInvalid')
          : t('assignment.steps.hoursHint')}
      </p>
    </div>
  );
}
