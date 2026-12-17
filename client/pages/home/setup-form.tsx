import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight, Building2Icon, CircleAlert } from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactElement } from 'react';

import { DatePicker } from '#components/date-picker';
import { FormField } from '#components/overlay/field';
import { PendingButton } from '#components/pending-button';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Input } from '#components/ui/input';
import { RadioGroup, RadioGroupItem } from '#components/ui/radio-group';
import { forgetAccountingFramework } from '#hooks/use-accounting-framework';
import { cn } from 'cn';

import { SETUP_PATH, type SetupStatus } from './use-setup.js';
import { useFeatureOff } from '#lib/features';

const CHARTS = [
  {
    value: 'vn_tt99_2025',
    title: 'homeSetup.form.tt99Title',
    sub: 'homeSetup.form.tt99Sub',
  },
  {
    value: 'vn_tt133_2016',
    title: 'homeSetup.form.tt133Title',
    sub: 'homeSetup.form.tt133Sub',
  },
] as const;
/** The methods of valuation a company may start with (server/accounting/setup.ts), the one chosen for you first. */
const VALUATION = [
  ['FIFO', 'fifo'],
  ['Moving Average', 'moving'],
  ['Weighted Average (Period)', 'period'],
  ['Specific Identification', 'specific'],
] as const;
const VAT = [
  ['deduction', 'deduction'],
  ['direct', 'direct'],
] as const;

/** One question of the setup with every answer open and a line saying when it fits. */
function Choices({
  id,
  label,
  hint,
  value,
  options,
  disabled,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly title: string;
    readonly sub: string;
  }[];
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <FormField id={id} label={label} required hint={hint}>
      <RadioGroup
        id={id}
        aria-label={label}
        className='grid gap-2 sm:grid-cols-2'
        value={value}
        disabled={disabled}
        onValueChange={(next) => onChange(String(next))}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className='flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2.5 text-13 transition-colors hover:bg-hover has-data-checked:border-primary has-data-checked:bg-primary/5'
          >
            <RadioGroupItem value={option.value} className='mt-0.5' />
            <span className='grid min-w-0'>
              <b className='font-semibold'>{option.title}</b>
              <span className='text-muted-foreground'>{option.sub}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </FormField>
  );
}

/** Circular 99/2025 applies to fiscal years starting on or after this day (the server checks the same). */
const TT99_FIRST_DAY = '2026-01-01';

type Field = 'companyName' | 'chart' | 'fiscalYearStart';
/** The field a refusal of the server is about. */
const FIELD_OF: Readonly<Record<string, Field>> = {
  ACCOUNTING_SETUP_COMPANY_NAME: 'companyName',
  ACCOUNTING_SETUP_CHART: 'chart',
  ACCOUNTING_SETUP_START: 'fiscalYearStart',
  ACCOUNTING_SETUP_TT99_START: 'fiscalYearStart',
};

/**
 * The declaration a new installation starts with: a few fields and the two choices that are hard to change later, one button, and the server does the rest. What is already
 * there (a loaded chart, a fiscal year) is shown and cannot be changed here.
 */
export function SetupForm({
  status,
  onDone,
  framed = true,
}: {
  readonly status: SetupStatus;
  readonly onDone: (status: SetupStatus) => void;
  /** Drawn as a card of its own; false when a frame around it (the page of the first step) already is one. */
  readonly framed?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  // Kế toán off: the company's name and tax code are all that is asked; the server keeps the books underneath.
  const noAccounting = useFeatureOff('accounting');
  const formRef = useRef<HTMLFormElement>(null);
  const [companyName, setCompanyName] = useState(status.company.name);
  const [taxId, setTaxId] = useState(status.company.taxId ?? '');
  // The sketch opens with Circular 99 chosen (the current regime; the server checks the start day against it).
  const [pickedChart, setPickedChart] = useState('vn_tt99_2025');
  const [pickedStart, setPickedStart] = useState(
    () => `${new Date().getFullYear()}-01-01`,
  );
  const noStock = useFeatureOff('stock');
  const [valuationMethod, setValuationMethod] = useState<string>('FIFO');
  const [vatMethod, setVatMethod] = useState<string>('deduction');
  const [problems, setProblems] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState<string>();

  const chart = status.chart.loaded ? (status.chart.key ?? '') : pickedChart;
  const start = status.fiscalYear?.start ?? pickedStart;
  const tooEarly =
    !noAccounting &&
    !status.fiscalYear &&
    chart === 'vn_tt99_2025' &&
    start < TT99_FIRST_DAY;
  const startProblem = tooEarly
    ? t('docs.errors.ACCOUNTING_SETUP_TT99_START')
    : problems.fiscalYearStart;

  const focusFirst = (): void => {
    setTimeout(() =>
      formRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus(),
    );
  };

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (submission.submitting) return;
    setFailure(undefined);
    const found: Partial<Record<Field, string>> = {};
    if (!companyName.trim())
      found.companyName = t('docs.errors.ACCOUNTING_SETUP_COMPANY_NAME');
    if (!noAccounting && !status.chart.loaded && !chart)
      found.chart = t('docs.errors.ACCOUNTING_SETUP_CHART');
    setProblems(found);
    if (Object.keys(found).length || tooEarly) return focusFirst();
    const body = {
      companyName: companyName.trim(),
      taxId: taxId.trim() || null,
      ...(noAccounting ? {} : { chart: chart || null, fiscalYearStart: start }),
      ...(noStock ? {} : { valuationMethod }),
      vatMethod,
    };
    try {
      const answer = await submission.run(body, (key, signal, input) =>
        api.request<{ data: SetupStatus }>({
          path: SETUP_PATH,
          method: 'POST',
          json: input,
          headers: { 'Idempotency-Key': key },
          signal,
        }),
      );
      if (!answer) return;
      // The menu shows the statements of the regime just chosen.
      forgetAccountingFramework(api);
      onDone(answer.data);
    } catch (error) {
      const { reason, status: code } = (error ?? {}) as {
        reason?: string;
        status?: number;
      };
      const field = reason ? FIELD_OF[reason] : undefined;
      if (field) {
        setProblems({ [field]: t(`docs.errors.${reason}`) });
        focusFirst();
      } else
        setFailure(
          reason
            ? t(`docs.errors.${reason}`, {
                defaultValue: t('homeSetup.form.failed'),
              })
            : t('homeSetup.form.failed'),
        );
      // What was done before the failure is shown as done (the chart locks). The server skips it on the next try, so a
      // changed form may be sent as a new request once the server has answered the failed one.
      try {
        const { data } = await api.request<{ data: SetupStatus }>({
          path: SETUP_PATH,
        });
        if (code) submission.acknowledgeOutcome('not-committed');
        onDone(data);
      } catch {
        // Still unreachable: the same request is sent again on the next press.
      }
    }
  }

  const busy = submission.submitting;

  return (
    <section
      data-slot='home-setup'
      aria-labelledby='home-setup-title'
      className={
        framed
          ? 'mx-auto w-full max-w-xl rounded-xl border border-border bg-card p-5 shadow-sm sm:p-8'
          : 'w-full p-5 sm:p-8'
      }
    >
      {framed || noAccounting ? null : (
        <p className='mb-2 flex items-center gap-1.5 text-sm font-semibold text-primary'>
          <Building2Icon aria-hidden className='size-4' />
          {t('homeSetup.first.step', {
            step: 1,
            total: (status.guide?.steps?.length ?? 6) + 1,
          })}
        </p>
      )}
      <h1
        id='home-setup-title'
        className='font-heading text-[1.75rem] font-bold tracking-tight'
      >
        {t('homeSetup.form.title')}
      </h1>
      <p className='mt-1 text-sm text-muted-foreground'>
        {t('homeSetup.form.intro')}
      </p>
      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => void submit(event)}
        className='mt-6 space-y-5'
      >
        <FormField
          id='setup-company'
          label={t('homeSetup.form.companyName')}
          required
          error={problems.companyName}
        >
          <Input
            id='setup-company'
            value={companyName}
            maxLength={255}
            disabled={busy}
            autoComplete='organization'
            aria-invalid={Boolean(problems.companyName)}
            onChange={(event) => {
              setCompanyName(event.target.value);
              setProblems((held) => ({ ...held, companyName: undefined }));
            }}
          />
        </FormField>
        <FormField id='setup-tax' label={t('homeSetup.form.taxId')} optional>
          <Input
            id='setup-tax'
            value={taxId}
            maxLength={32}
            disabled={busy}
            inputMode='numeric'
            placeholder={t('homeSetup.form.taxIdHint')}
            onChange={(event) => setTaxId(event.target.value)}
          />
        </FormField>
        {noAccounting ? null : (
          <>
            <FormField
              id='setup-chart'
              label={t('homeSetup.form.chart')}
              required
              error={problems.chart}
              hint={
                status.chart.loaded
                  ? t('homeSetup.form.chartLocked')
                  : undefined
              }
            >
              {status.chart.loaded && !status.chart.key ? (
                <Input
                  id='setup-chart'
                  value={t('homeSetup.form.chartFromFile')}
                  disabled
                  readOnly
                />
              ) : (
                <RadioGroup
                  id='setup-chart'
                  aria-label={t('homeSetup.form.chart')}
                  className='grid gap-3 sm:grid-cols-2'
                  value={chart}
                  disabled={busy || status.chart.loaded}
                  onValueChange={(value) => {
                    setPickedChart(String(value));
                    setProblems((held) => ({
                      ...held,
                      chart: undefined,
                      fiscalYearStart: undefined,
                    }));
                  }}
                >
                  {CHARTS.map((option) => (
                    <label
                      key={option.value}
                      className={cn(
                        'flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-[0.8125rem] transition-colors hover:bg-hover has-data-checked:border-primary has-data-checked:bg-primary/5',
                        (busy || status.chart.loaded) &&
                          'cursor-default hover:bg-transparent',
                      )}
                    >
                      <RadioGroupItem
                        value={option.value}
                        aria-invalid={Boolean(problems.chart)}
                      />
                      <span className='grid min-w-0'>
                        <b className='font-semibold whitespace-nowrap'>
                          {t(option.title)}
                        </b>
                        <span className='text-muted-foreground'>
                          {t(option.sub)}
                        </span>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              )}
            </FormField>
            <FormField
              id='setup-start'
              label={t('homeSetup.form.start')}
              required
              error={startProblem}
              hint={
                status.fiscalYear
                  ? t('homeSetup.form.startLocked')
                  : t('homeSetup.form.startHint')
              }
            >
              <DatePicker
                id='setup-start'
                label={t('homeSetup.form.start')}
                value={start}
                clearable={false}
                disabled={busy || Boolean(status.fiscalYear)}
                className='w-full'
                onChange={(value) => {
                  setPickedStart(value);
                  setProblems((held) => ({
                    ...held,
                    fiscalYearStart: undefined,
                  }));
                }}
              />
            </FormField>
          </>
        )}
        {noStock ? null : (
          <Choices
            id='setup-valuation'
            label={t('homeSetup.form.valuation')}
            hint={t('homeSetup.form.valuationHint')}
            value={valuationMethod}
            disabled={busy}
            onChange={setValuationMethod}
            options={VALUATION.map(([value, key]) => ({
              value,
              title: t(`homeSetup.form.valuationOptions.${key}`),
              sub: t(`homeSetup.form.valuationOptions.${key}Sub`),
            }))}
          />
        )}
        <Choices
          id='setup-vat'
          label={t('homeSetup.form.vat')}
          value={vatMethod}
          disabled={busy}
          onChange={setVatMethod}
          options={VAT.map(([value, key]) => ({
            value,
            title: t(`homeSetup.form.vatOptions.${key}`),
            sub: t(`homeSetup.form.vatOptions.${key}Sub`),
          }))}
        />
        {failure ? (
          <Alert variant='destructive'>
            <CircleAlert />
            <AlertDescription>{failure}</AlertDescription>
          </Alert>
        ) : null}
        <div className='flex justify-end pt-1'>
          <PendingButton
            type='submit'
            busy={busy}
            pendingLabel={t('homeSetup.form.working')}
            className='w-full'
          >
            {t('homeSetup.form.submit')}
            <ArrowRight aria-hidden />
          </PendingButton>
        </div>
      </form>
    </section>
  );
}
