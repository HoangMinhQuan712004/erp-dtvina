import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList, Pencil } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';

import {
  useRefreshWork,
  workRefusal,
  type WorkStep,
} from '#components/assignment/model';
import { IconTile } from '#components/icon-tile';
import {
  FormDialog,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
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
 * type that can make work, whether it is on and its two deadlines (who receives it is set on the role). Reading needs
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

function hoursText(t: Translate, hours: number | null): string {
  return hours
    ? t('assignment.steps.hours', { count: hours })
    : t('assignment.steps.noDeadline');
}

interface Draft {
  readonly enabled: boolean;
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
    dispatchDueHours: step.dispatchDueHours
      ? String(step.dispatchDueHours)
      : '',
    workDueHours: step.workDueHours ? String(step.workDueHours) : '',
  });
  const update = (patch: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const dispatchHours = parseHours(draft.dispatchDueHours);
  const workHours = parseHours(draft.workDueHours);
  const invalid = dispatchHours === 'invalid' || workHours === 'invalid';

  const save = async () => {
    setTried(true);
    if (invalid) return;
    setBusy(true);
    try {
      const path = `work/steps/${encodeURIComponent(step.id)}`;
      const json = {
        enabled: draft.enabled,
        // Stored for older steps; the role that receives the module decides where work goes.
        targetRule: 'sourceUnit',
        targetUnitId: null,
        targetField: null,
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
    <FormDialog
      open
      onClose={onClose}
      busy={busy}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={ClipboardList} tone='violet' />}
          eyebrow={t('assignment.steps.eyebrow')}
          title={t(step.title, { defaultValue: step.partKey })}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('assignment.steps.laterOnly')}
          primary={{
            label: t('assignment.steps.save'),
            form: `${id}-form`,
            busy,
          }}
        />
      }
    >
      <form
        id={`${id}-form`}
        className='flex flex-col gap-4'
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
      </form>
    </FormDialog>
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
