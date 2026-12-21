import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftIcon, CircleAlertIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { FormField } from '#components/overlay/field';
import { PendingButton } from '#components/pending-button';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';
import {
  VALUATION_METHODS,
  type PeriodKind,
  type ScaleResult,
  type ValuationMethod,
  type VatMethod,
} from '../../../../server/company-type/presets.js';

import { OnlyOption, OptionCards, Question, Segmented, ModuleTile } from './controls.js';
import { WizardFrame } from './frame.js';
import { MODULE_ICON } from './module-icons.js';
import {
  EVERYTHING,
  EXTRA_ITEMS,
  MODULE_TONE,
  type Availability,
  dayBefore,
  dayText,
  type Choices,
  type Draft,
} from './model.js';

const TT99_FIRST_DAY = '2026-01-01';

/** Step 3: the company's own details, the choices that cannot be changed once used, and the parts that will be on. */
export function CompanyStep({
  draft,
  result,
  choices,
  available = EVERYTHING,
  busy,
  failure,
  onChange,
  onBack,
  onFinish,
}: {
  readonly draft: Draft;
  readonly result: ScaleResult;
  readonly choices: Choices;
  readonly available?: Availability;
  readonly busy: boolean;
  readonly failure: string | undefined;
  readonly onChange: (patch: Partial<Draft>) => void;
  readonly onBack: () => void;
  readonly onFinish: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const stockOn = Boolean(choices.on.stock);
  const regime = result.regime === 'tt99' ? 'tt99' : 'tt133';
  const nameProblem =
    shown && !draft.companyName.trim()
      ? t('companySetup.company.nameRequired')
      : undefined;
  // The first day of the first fiscal year belongs to the books: with them hidden it is not asked.
  const startProblem = available.booksHidden
    ? undefined
    : !draft.start
    ? shown
      ? t('companySetup.company.startRequired')
      : undefined
    : regime === 'tt99' && draft.start < TT99_FIRST_DAY
      ? t('companySetup.company.startTt99')
      : undefined;
  const methods: readonly ValuationMethod[] = choices.preset.valuationMethods;
  const single = methods.length === 1;
  const average = choices.valuation === 'Weighted Average (Period)';
  // Direct VAT works by tax industry group: without the groups a small business takes deduction (it may, of its own accord) and a
  // household, which has no other way, cannot finish the setup here.
  const directAllowed =
    !available.taxGroupsOff &&
    (result.scale === 'household' || draft.revenue === 'under1');
  const householdStuck = available.taxGroupsOff && result.scale === 'household';
  const finish = (): void => {
    setShown(true);
    if (!draft.companyName.trim() || householdStuck) return;
    if (!available.booksHidden && (!draft.start || startProblem)) return;
    onFinish();
  };
  const setPart = (key: string, on: boolean): void =>
    onChange({ parts: { ...draft.parts, [key]: on } });
  const day = dayBefore(draft.start);

  return (
    <WizardFrame
      at={2}
      foot={
        <>
          <Button
            type='button'
            variant='ghost'
            disabled={busy}
            onClick={onBack}
            className='justify-self-start'
          >
            <ArrowLeftIcon aria-hidden />
            {t('companySetup.nav.back')}
          </Button>
          <span className='hidden flex-1 sm:block' />
          <PendingButton
            type='button'
            busy={busy}
            pendingLabel={t('companySetup.loading.running')}
            onClick={finish}
            disabled={householdStuck}
            className='order-first w-full sm:order-none sm:w-auto'
          >
            {t('companySetup.nav.finish')}
          </PendingButton>
        </>
      }
    >
      <h1
        id='company-setup-title'
        className='font-heading text-xl font-semibold tracking-tight'
      >
        {t('companySetup.company.heading')}
      </h1>
      <div className='mt-6 grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]'>
        <div className='grid gap-4'>
          <FormField
            id='setup-name'
            label={t('companySetup.company.name')}
            required
            error={nameProblem}
          >
            <Input
              id='setup-name'
              value={draft.companyName}
              maxLength={255}
              autoComplete='organization'
              aria-invalid={Boolean(nameProblem)}
              onChange={(event) => onChange({ companyName: event.target.value })}
            />
          </FormField>
          <FormField
            id='setup-tax'
            label={t('companySetup.company.taxId')}
            optional
          >
            <Input
              id='setup-tax'
              value={draft.taxId}
              maxLength={32}
              inputMode='numeric'
              onChange={(event) => onChange({ taxId: event.target.value })}
            />
          </FormField>
          <FormField
            id='setup-address'
            label={t('companySetup.company.address')}
            optional
          >
            <Input
              id='setup-address'
              value={draft.address}
              maxLength={500}
              autoComplete='street-address'
              onChange={(event) => onChange({ address: event.target.value })}
            />
          </FormField>
          {available.booksHidden ? null : (
            <FormField
              id='setup-start'
              label={t('companySetup.company.start')}
              required
              error={startProblem}
              hint={
                day
                  ? t('companySetup.company.startHint', { day: dayText(day) })
                  : undefined
              }
            >
              <DatePicker
                id='setup-start'
                label={t('companySetup.company.start')}
                value={draft.start}
                clearable={false}
                className='w-full'
                onChange={(value) => onChange({ start: value })}
              />
            </FormField>
          )}
        </div>
        <div className='grid gap-6'>
          {stockOn ? (
            <Question
              id='setup-valuation'
              label={t('companySetup.company.valuation')}
              hint={t('companySetup.company.valuationHint')}
            >
              {single ? (
                <OnlyOption
                  title={t(
                    `companySetup.company.valuationOptions.${methods[0]}.0`,
                  )}
                  sub={t('companySetup.company.onlyMethod')}
                />
              ) : (
                <OptionCards
                  id='setup-valuation-options'
                  label={t('companySetup.company.valuation')}
                  columns={2}
                  value={choices.valuation ?? ''}
                  options={VALUATION_METHODS.map((method) => ({
                    value: method,
                    title: t(`companySetup.company.valuationOptions.${method}.0`),
                    sub: t(`companySetup.company.valuationOptions.${method}.1`),
                  }))}
                  onChange={(value) =>
                    onChange({ valuation: value as ValuationMethod })
                  }
                />
              )}
            </Question>
          ) : null}
          {stockOn && average ? (
            <Question
              id='setup-period'
              label={t('companySetup.company.period')}
              hint={t('companySetup.company.periodHint')}
            >
              <Segmented
                label={t('companySetup.company.period')}
                value={choices.period}
                options={(['month', 'quarter', 'year'] as const).map((kind) => ({
                  value: kind,
                  title: t(`companySetup.company.periods.${kind}`),
                }))}
                onChange={(value) => onChange({ period: value as PeriodKind })}
              />
            </Question>
          ) : null}
          <Question id='setup-vat' label={t('companySetup.company.vat')}>
            {result.scale === 'household' ? (
              <>
                <OnlyOption
                  title={t('companySetup.company.vatOptions.direct.0')}
                  sub={t('companySetup.company.onlyMethod')}
                />
                {householdStuck ? (
                  <Alert variant='destructive' className='mt-3'>
                    <CircleAlertIcon />
                    <AlertDescription>
                      {t('companySetup.company.vatUnavailable')}
                    </AlertDescription>
                  </Alert>
                ) : null}
              </>
            ) : (
              <>
              <OptionCards
                id='setup-vat-options'
                label={t('companySetup.company.vat')}
                columns={2}
                value={choices.vat}
                options={(['deduction', 'direct'] as const).map((method) => ({
                  value: method,
                  title: t(`companySetup.company.vatOptions.${method}.0`),
                  sub: t(`companySetup.company.vatOptions.${method}.1`),
                  disabled: method === 'direct' && !directAllowed,
                }))}
                onChange={(value) => onChange({ vat: value as VatMethod })}
              />
              {available.taxGroupsOff && draft.revenue === 'under1' ? (
                <p className='mt-2 text-xs text-muted-foreground'>
                  {t('companySetup.company.vatDeductionNote')}
                </p>
              ) : null}
              </>
            )}
          </Question>
          {available.booksHidden && available.foreignOff ? null : (
            <Question id='setup-currency' label={t('companySetup.company.currency')}>
              <div className='flex flex-wrap items-center gap-x-6 gap-y-2 text-13'>
                <span>{t('companySetup.company.vnd')}</span>
                {available.foreignOff ? null : (
                  <label className='flex cursor-pointer items-center gap-2'>
                    <Checkbox
                      checked={draft.foreign}
                      onCheckedChange={(checked) => onChange({ foreign: checked })}
                    />
                    {t('companySetup.company.foreign')}
                  </label>
                )}
              </div>
            </Question>
          )}
        </div>
      </div>
      <section aria-labelledby='setup-parts' className='mt-8 grid gap-3'>
        <h2 id='setup-parts' className='text-sm font-semibold'>
          {t('companySetup.company.parts')}
        </h2>
        <div className='overflow-hidden rounded-xl border border-border bg-card'>
          <ul
            className={cn(
              'grid divide-y divide-border sm:grid-cols-2 sm:divide-y-0',
              choices.modules.length > 4
                ? 'lg:grid-cols-5'
                : choices.modules.length > 3
                  ? 'lg:grid-cols-4'
                  : 'lg:grid-cols-3',
            )}
          >
            {choices.modules.map((key) => (
              <li
                key={key}
                className='flex min-h-14 items-center gap-3 px-3.5 py-2.5 sm:border-b sm:border-border lg:border-b-0 lg:[&:not(:first-child)]:border-l lg:border-border'
              >
                <ModuleTile icon={MODULE_ICON[key]} tone={MODULE_TONE[key]} />
                <span className='flex-1 text-13 font-semibold'>
                  {t(`companySetup.modules.${key}`)}
                </span>
                <Switch
                  aria-label={t(`companySetup.modules.${key}`)}
                  checked={Boolean(choices.on[key])}
                  onCheckedChange={(checked) => setPart(key, checked)}
                />
              </li>
            ))}
          </ul>
          <ul className='grid divide-y divide-border border-t border-border sm:grid-cols-3 sm:divide-x sm:divide-y-0'>
            {EXTRA_ITEMS.filter((key) => !choices.off.has(key)).map((key) => (
              <PartRow
                key={key}
                title={t(`companySetup.company.items.${key}.0`)}
                sub={t(
                  `companySetup.company.items.${key === 'fixedAssets' && available.booksHidden ? 'fixedAssetsNoBooks' : key}.1`,
                )}
                checked={Boolean(choices.on[key])}
                disabled={key === 'purchaseOrdering' && !choices.on.purchasing}
                onChange={(checked) => setPart(key, checked)}
              />
            ))}
            {stockOn && choices.valuation === 'Specific Identification' ? (
              <PartRow
                title={t('companySetup.company.batchTitle')}
                sub={t('companySetup.company.batchSub')}
                checked
                disabled
                onChange={() => undefined}
              />
            ) : null}
          </ul>
        </div>
      </section>
      {failure ? (
        <Alert variant='destructive' className='mt-6'>
          <CircleAlertIcon />
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : null}
    </WizardFrame>
  );
}

function PartRow({
  title,
  sub,
  checked,
  disabled = false,
  onChange,
}: {
  readonly title: string;
  readonly sub: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onChange: (checked: boolean) => void;
}): ReactElement {
  return (
    <li className='flex min-h-14 items-center gap-3 px-3.5 py-2.5'>
      <span className={cn('grid flex-1 text-13', !checked && 'text-muted-foreground')}>
        <b className={cn('font-medium', checked && 'text-foreground')}>{title}</b>
        <span className='text-xs text-muted-foreground'>{sub}</span>
      </span>
      <Switch
        aria-label={title}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </li>
  );
}
