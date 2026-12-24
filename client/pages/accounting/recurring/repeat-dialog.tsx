import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useId, useState, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import { DocDialog, DocField } from '#components/document-form';
import { Alert, AlertTitle } from '#components/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { companyToday } from '#lib/company-day';
import { refusalData } from '#lib/refusal-metadata';

/** The frequencies of Frappe's prompt (`new_auto_repeat_prompt`, `frappe/public/js/frappe/utils/common.js`): "Fortnightly" is not among them. */
const FREQUENCIES = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'halfYearly',
  'yearly',
] as const;

/**
 * The box Frappe's "Repeat" opens (`frappe.utils.new_auto_repeat_prompt`): frequency (required, no default), start date
 * (required, today), end date. "OK" saves the auto repeat straight away (`make_auto_repeat`) and the page is reloaded; nothing
 * else is asked.
 */
export function RepeatDialog({
  open,
  typeKey,
  documentId,
  onClose,
  onCreated,
}: {
  readonly open: boolean;
  readonly typeKey: string;
  readonly documentId: string;
  readonly onClose: () => void;
  readonly onCreated: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const id = useId();
  const [frequency, setFrequency] = useState('');
  const [startDate, setStartDate] = useState(() => companyToday());
  const [endDate, setEndDate] = useState('');
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const dirty = Boolean(frequency || endDate);

  async function submit(): Promise<void> {
    if (busy) return;
    setFailure(undefined);
    const found: Record<string, string> = {};
    if (!frequency)
      found.frequency = t('accounting.recurring.repeatDialog.need');
    if (!startDate)
      found.startDate = t('accounting.recurring.repeatDialog.need');
    setProblems(found);
    if (Object.keys(found).length) return;
    const path = 'documents/autoRepeat/records';
    const body = {
      values: {
        referenceDoctype: typeKey,
        referenceDocument: documentId,
        frequency,
        startDate,
        ...(endDate ? { endDate } : {}),
      },
    };
    setBusy(true);
    try {
      await submission.run({ path, body }, (key, signal) =>
        api.request({
          path,
          method: 'POST',
          json: body,
          headers: { 'Idempotency-Key': key },
          signal,
        }),
      );
      announceDataChange({ scopes: ['documents/autoRepeat'] });
      toaster.show({
        type: 'success',
        title: t('accounting.recurring.repeatDialog.created'),
      });
      onCreated();
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason;
      setFailure(
        isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${reason}`, { ...refusalData(error),
              defaultValue: t('accounting.recurring.repeatDialog.failed'),
            }),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <DocDialog
      open={open}
      onClose={onClose}
      busy={busy}
      dirty={dirty}
      size='sm'
      kind={t('catalogs.types.autoRepeat')}
      title={t('accounting.recurring.repeatMenu.add')}
      primary={{
        label: t('accounting.recurring.repeatDialog.ok'),
        onSelect: () => void submit(),
      }}
    >
      <div
        data-slot='repeat-dialog'
        className='flex min-w-0 flex-col gap-4 px-4 py-3 sm:px-(--overlay-pad)'
      >
        {failure ? (
          <Alert variant='destructive'>
            <AlertTitle>{failure}</AlertTitle>
          </Alert>
        ) : null}
        <DocField
          label={t('accounting.autoRepeat.fields.frequency')}
          required
          error={problems.frequency}
          htmlFor={`${id}-frequency`}
        >
          <Select
            value={frequency}
            onValueChange={(next) => {
              setFrequency(String(next ?? ''));
              setProblems(({ frequency: _drop, ...rest }) => rest);
            }}
          >
            <SelectTrigger
              id={`${id}-frequency`}
              aria-label={t('accounting.autoRepeat.fields.frequency')}
              aria-invalid={Boolean(problems.frequency)}
              disabled={busy}
              className='w-full pointer-coarse:min-h-11'
            >
              <SelectValue>
                {(value: string | null) =>
                  value
                    ? t(`accounting.autoRepeat.options.frequency.${value}`)
                    : ''
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {FREQUENCIES.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(`accounting.autoRepeat.options.frequency.${value}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </DocField>
        <DocField
          label={t('accounting.autoRepeat.fields.startDate')}
          required
          error={problems.startDate}
          htmlFor={`${id}-start`}
        >
          <DatePicker
            id={`${id}-start`}
            value={startDate}
            onChange={(next) => {
              setStartDate(next);
              setProblems(({ startDate: _drop, ...rest }) => rest);
            }}
            label={t('accounting.autoRepeat.fields.startDate')}
            disabled={busy}
          />
        </DocField>
        <DocField
          label={t('accounting.autoRepeat.fields.endDate')}
          htmlFor={`${id}-end`}
        >
          <DatePicker
            id={`${id}-end`}
            value={endDate}
            onChange={setEndDate}
            label={t('accounting.autoRepeat.fields.endDate')}
            disabled={busy}
          />
        </DocField>
      </div>
    </DocDialog>
  );
}
