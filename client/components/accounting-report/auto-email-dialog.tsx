import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { ChoiceCombobox } from '#components/choice-combobox';
import { DocDialog, DocField } from '#components/document-form';
import { TouchSwitch } from '#components/touch-switch';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Textarea } from '#components/ui/textarea';

import { SELECT_UP_TO } from '#lib/choice-limit';
import { refusalData } from '#lib/refusal-metadata';
import {
  AUTO_EMAIL_DAYS,
  AUTO_EMAIL_FORMATS,
  AUTO_EMAIL_FREQUENCIES,
  AUTO_EMAIL_PERIODS,
  AUTO_EMAIL_ROOT,
  type AutoEmailRow,
} from './auto-email-model.js';

const NONE = '__none__';

function Pick({
  id,
  value,
  onChange,
  items,
  label = '',
  search,
}: {
  readonly label?: string;
  /** The choices come from records: a search box, however few. */
  readonly search?: boolean;
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly items: readonly { readonly value: string; readonly label: string }[];
}): ReactElement {
  return search || items.length > SELECT_UP_TO ? (
    <ChoiceCombobox
      id={id}
      label={label}
      value={value}
      options={items}
      onChange={onChange}
      triggerProps={{ 'data-slot': id }}
      className='pointer-coarse:min-h-11'
    />
  ) : (
    <Select
      items={[...items]}
      value={value}
      onValueChange={(next) => onChange(String(next))}
    >
      <SelectTrigger
        id={id}
        data-slot={id}
        className='w-full pointer-coarse:min-h-11'
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * The form of an Auto Email Report (Frappe `auto_email_report.json`), as a dialog: opened from a report's ⋯ menu ("Setup Auto Email",
 * `query_report.js`) with the report and the filters on screen, and from System settings › Kế toán › Email báo cáo. `report` is
 * fixed when the dialog comes from a report and chosen when it comes from the list. A saved report keeps its filters as they were
 * saved; the date filters the "dynamic" period names are put on them at each send.
 */
export function AutoEmailDialog({
  open,
  onClose,
  row,
  report,
  filters,
  onSaved,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly row?: AutoEmailRow | undefined;
  /** The report of the screen the dialog opens from; absent on the list's "Thêm". */
  readonly report?: string | undefined;
  /** The filters on screen. */
  readonly filters?: Readonly<Record<string, unknown>> | null | undefined;
  readonly onSaved?: (row: AutoEmailRow) => void;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [reports, setReports] = useState<readonly string[]>([]);
  const [dateFields, setDateFields] = useState<Record<string, string[]>>({});
  const [chosen, setChosen] = useState(row?.report ?? report ?? '');
  const [enabled, setEnabled] = useState(row?.enabled ?? true);
  const [sendIfData, setSendIfData] = useState(row?.sendIfData ?? true);
  const [filterText, setFilterText] = useState(
    JSON.stringify(row?.filters ?? filters ?? {}, null, 2),
  );
  const [fromField, setFromField] = useState(row?.fromDateField ?? NONE);
  const [toField, setToField] = useState(row?.toDateField ?? NONE);
  const [period, setPeriod] = useState(row?.dynamicDatePeriod ?? NONE);
  const [firstDay, setFirstDay] = useState(row?.useFirstDayOfPeriod ?? false);
  const [emailTo, setEmailTo] = useState(
    row?.emailTo.split('\n').join(', ') ?? '',
  );
  const [frequency, setFrequency] = useState(row?.frequency ?? 'daily');
  const [dayOfWeek, setDayOfWeek] = useState(row?.dayOfWeek ?? 'monday');
  const [format, setFormat] = useState(row?.format ?? 'html');
  const [description, setDescription] = useState(row?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [fieldProblem, setFieldProblem] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    void api
      .request<{ dateFields: Record<string, string[]>; reportKeys: string[] }>({
        path: AUTO_EMAIL_ROOT,
      })
      .then((answer) => {
        if (!live) return;
        setDateFields(answer.dateFields);
        setReports(answer.reportKeys);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, open]);

  const dates = dateFields[chosen] ?? [];
  const label = (key: string): string =>
    t(`accounting.autoEmail.reports.${key}`, { defaultValue: key });
  const dateItems = [
    { value: NONE, label: '-' },
    ...dates.map((key) => ({
      value: key,
      label: t(`accounting.autoEmail.dateFilter.${key}`, { defaultValue: key }),
    })),
  ];

  async function save(): Promise<void> {
    setBusy(true);
    setProblem('');
    setFieldProblem({});
    let value: unknown;
    try {
      value = JSON.parse(filterText.trim() || '{}');
    } catch {
      value = null;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      setFieldProblem({ filters: t('accounting.autoEmail.filtersJson') });
      setBusy(false);
      return;
    }
    const parsed = value as Record<string, unknown>;
    const none = (value: string): string | null =>
      value === NONE ? null : value;
    const body = {
      report: chosen,
      enabled,
      sendIfData,
      filters: parsed,
      fromDateField: none(fromField),
      toDateField: none(toField),
      dynamicDatePeriod: none(period),
      useFirstDayOfPeriod: none(period) ? firstDay : false,
      emailTo,
      frequency,
      dayOfWeek,
      format,
      description: description.trim() || null,
      ...(row ? {} : { reportTitle: label(chosen) }),
    };
    try {
      const saved = await api.request<{ data: AutoEmailRow }>({
        path: row
          ? `${AUTO_EMAIL_ROOT}/${encodeURIComponent(row.id)}`
          : AUTO_EMAIL_ROOT,
        method: row ? 'PUT' : 'POST',
        json: body,
        headers: { 'Idempotency-Key': createUuid() },
      });
      toaster.show({ type: 'success', title: t('accounting.autoEmail.saved') });
      onSaved?.(saved.data);
      onClose();
    } catch (error) {
      const failure = error as {
        reason?: string;
        fieldViolations?: { field: string }[];
      } | null;
      const message = t(`docs.errors.${failure?.reason}`, { ...refusalData(error),
        defaultValue: t('accounting.autoEmail.failed'),
      });
      const field = failure?.fieldViolations?.[0]?.field;
      if (field) setFieldProblem({ [field]: message });
      else setProblem(message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  const items = <T extends readonly string[]>(keys: T, scope: string) =>
    keys.map((key) => ({
      value: key,
      label: t(`accounting.autoEmail.${scope}.${key}`),
    }));
  return (
    <DocDialog
      open={open}
      onClose={onClose}
      size='lg'
      kind={t('accounting.autoEmail.kind')}
      title={row ? row.name : t('accounting.autoEmail.new')}
      note={t('accounting.autoEmail.note')}
      busy={busy}
      dirty={false}
      primary={{
        label: t('accounting.autoEmail.save'),
        onSelect: () => void save(),
        disabled: busy || !chosen || !emailTo.trim(),
      }}
    >
      <div
        className='grid gap-4'
        data-slot='auto-email-dialog'
        lang={i18n.language}
      >
        {report ? null : (
          <DocField
            name='report'
            label={t('accounting.autoEmail.report')}
            htmlFor='ae-report'
            required
          >
            <Pick
              id='ae-report'
              search
              value={chosen || NONE}
              onChange={(value) => setChosen(value === NONE ? '' : value)}
              items={[
                { value: NONE, label: '-' },
                ...reports.map((key) => ({ value: key, label: label(key) })),
              ]}
            />
          </DocField>
        )}
        <DocField
          name='emailTo'
          label={t('accounting.autoEmail.emailTo')}
          htmlFor='ae-email'
          required
          hint={t('accounting.autoEmail.emailToHint')}
          {...(fieldProblem.emailTo ? { error: fieldProblem.emailTo } : {})}
        >
          <Input
            id='ae-email'
            autoComplete='off'
            inputMode='email'
            value={emailTo}
            onChange={(event) => setEmailTo(event.target.value)}
          />
        </DocField>
        <div className='grid gap-4 sm:grid-cols-2'>
          <DocField
            name='frequency'
            label={t('accounting.autoEmail.frequencyLabel')}
            htmlFor='ae-frequency'
          >
            <Pick
              id='ae-frequency'
              value={frequency}
              onChange={setFrequency}
              items={items(AUTO_EMAIL_FREQUENCIES, 'frequency')}
            />
          </DocField>
          {frequency === 'weekly' ? (
            <DocField
              name='dayOfWeek'
              label={t('accounting.autoEmail.dayOfWeek')}
              htmlFor='ae-day'
            >
              <Pick
                id='ae-day'
                value={dayOfWeek}
                onChange={setDayOfWeek}
                items={items(AUTO_EMAIL_DAYS, 'day')}
              />
            </DocField>
          ) : null}
          <DocField
            name='format'
            label={t('accounting.autoEmail.formatLabel')}
            htmlFor='ae-format'
          >
            <Pick
              id='ae-format'
              value={format}
              onChange={setFormat}
              items={items(AUTO_EMAIL_FORMATS, 'format')}
            />
          </DocField>
        </div>
        {dates.length ? (
          <fieldset
            className='grid gap-4 rounded-lg border p-3 sm:grid-cols-2'
            data-slot='ae-dates'
          >
            <legend className='px-1 text-sm font-medium'>
              {t('accounting.autoEmail.dynamic')}
            </legend>
            <DocField
              name='fromDateField'
              label={t('accounting.autoEmail.fromDateField')}
              htmlFor='ae-from'
            >
              <Pick
                id='ae-from'
                value={fromField}
                onChange={setFromField}
                items={dateItems}
              />
            </DocField>
            <DocField
              name='toDateField'
              label={t('accounting.autoEmail.toDateField')}
              htmlFor='ae-to'
            >
              <Pick
                id='ae-to'
                value={toField}
                onChange={setToField}
                items={dateItems}
              />
            </DocField>
            <DocField
              name='dynamicDatePeriod'
              label={t('accounting.autoEmail.period')}
              htmlFor='ae-period'
            >
              <Pick
                id='ae-period'
                value={period}
                onChange={setPeriod}
                items={[
                  { value: NONE, label: '-' },
                  ...items(AUTO_EMAIL_PERIODS, 'periods'),
                ]}
              />
            </DocField>
            {period !== NONE ? (
              <TouchSwitch
                id='ae-first-day'
                checked={firstDay}
                onCheckedChange={setFirstDay}
                label={t('accounting.autoEmail.firstDay')}
              />
            ) : null}
          </fieldset>
        ) : null}
        <DocField
          name='filters'
          label={t('accounting.autoEmail.filters')}
          htmlFor='ae-filters'
          hint={t('accounting.autoEmail.filtersHint')}
          {...(fieldProblem.filters ? { error: fieldProblem.filters } : {})}
        >
          <Textarea
            id='ae-filters'
            rows={5}
            className='min-h-24 font-mono text-[12px]'
            value={filterText}
            onChange={(event) => setFilterText(event.target.value)}
          />
        </DocField>
        <DocField
          name='description'
          label={t('accounting.autoEmail.description')}
          htmlFor='ae-description'
        >
          <Textarea
            id='ae-description'
            rows={2}
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </DocField>
        <TouchSwitch
          id='ae-send-if-data'
          checked={sendIfData}
          onCheckedChange={setSendIfData}
          label={t('accounting.autoEmail.sendIfData')}
        />
        <TouchSwitch
          id='ae-enabled'
          checked={enabled}
          onCheckedChange={setEnabled}
          label={t('accounting.autoEmail.enabled')}
        />
        {problem ? (
          <Alert variant='destructive' data-slot='ae-problem'>
            <CircleAlert />
            <AlertDescription>{problem}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </DocDialog>
  );
}
