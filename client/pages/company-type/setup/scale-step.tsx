import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';
import type { Industry } from '../../../../server/company-type/presets.js';
import type { ScaleResult } from '../../../../server/company-type/presets.js';

import { OptionCards, Question, Segmented } from './controls.js';
import { WizardFrame } from './frame.js';
import { questionsOf, scaleDone, type Draft } from './model.js';

/** Step 2: a few questions, the next one only when the one before does not settle the books; the result stands on the right. */
export function ScaleStep({
  draft,
  result,
  booksHidden = false,
  onChange,
  onBack,
  onNext,
}: {
  readonly draft: Draft;
  readonly result: ScaleResult | null;
  /** Kế toán is off: nobody is asked who keeps the books or which regime, and no book is listed in the result. */
  readonly booksHidden?: boolean;
  readonly onChange: (patch: Partial<Draft>) => void;
  readonly onBack: () => void;
  readonly onNext: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const asked = questionsOf(draft, result);
  const ask = booksHidden ? { ...asked, books: false, regime: false } : asked;
  return (
    <WizardFrame
      at={1}
      foot={
        <>
          <Button type='button' variant='ghost' onClick={onBack} className='justify-self-start sm:order-none'>
            <ArrowLeftIcon aria-hidden />
            {t('companySetup.nav.back')}
          </Button>
          <span className='hidden flex-1 sm:block' />
          <Button
            type='button'
            disabled={!scaleDone(result)}
            onClick={onNext}
            className='order-first w-full sm:order-none sm:w-auto'
          >
            {t('companySetup.nav.next')}
            <ArrowRightIcon aria-hidden />
          </Button>
        </>
      }
    >
      <h1
        id='company-setup-title'
        className='font-heading text-xl font-semibold tracking-tight'
      >
        {t('companySetup.scale.heading')}
      </h1>
      <p className='mt-1 text-sm text-muted-foreground'>
        {t(
          booksHidden
            ? 'companySetup.scale.introNoBooks'
            : 'companySetup.scale.intro',
        )}
      </p>
      <div
        className={
          booksHidden
            ? 'mt-6 grid items-start gap-6'
            : 'mt-6 grid items-start gap-6 lg:grid-cols-[1fr_21.75rem]'
        }
      >
        <div className='grid gap-6'>
          {ask.primary ? (
            <Question
              id='scale-primary'
              label={t('companySetup.scale.primary')}
              hint={t('companySetup.scale.primaryHint')}
            >
              <Segmented
                label={t('companySetup.scale.primary')}
                value={draft.primary}
                options={draft.industries.map((key: Industry) => ({
                  value: key,
                  title: t(`companySetup.industry.names.${key}`),
                }))}
                onChange={(value) =>
                  onChange({
                    primary: value as Industry,
                    revenue: null,
                    capitalOver3: null,
                  })
                }
              />
            </Question>
          ) : null}
          {ask.employees ? (
            <Question
              id='scale-employees'
              label={t('companySetup.scale.employees')}
              hint={t('companySetup.scale.employeesHint')}
            >
              <Segmented
                label={t('companySetup.scale.employees')}
                value={draft.employees}
                options={[
                  { value: 'upTo10', title: t('companySetup.scale.upTo10') },
                  { value: 'over10', title: t('companySetup.scale.over10') },
                ]}
                onChange={(value) =>
                  onChange({
                    employees: value as Draft['employees'],
                    ...(value === 'over10'
                      ? { revenue: null, capitalOver3: null }
                      : {}),
                  })
                }
              />
            </Question>
          ) : null}
          {ask.revenue ? (
            <Question
              id='scale-revenue'
              label={t('companySetup.scale.revenue')}
              hint={t('companySetup.scale.revenueHint')}
            >
              <Segmented
                label={t('companySetup.scale.revenue')}
                value={draft.revenue}
                options={ask.bands.map((band) => ({
                  value: band,
                  title: t(`companySetup.scale.bands.${band}`),
                }))}
                onChange={(value) =>
                  onChange({
                    revenue: value as Draft['revenue'],
                    capitalOver3: null,
                  })
                }
              />
            </Question>
          ) : null}
          {ask.capital ? (
            <Question
              id='scale-capital'
              label={t('companySetup.scale.capital')}
              hint={t('companySetup.scale.capitalHint')}
            >
              <Segmented
                label={t('companySetup.scale.capital')}
                value={
                  draft.capitalOver3 === null
                    ? null
                    : draft.capitalOver3
                      ? 'over'
                      : 'under'
                }
                options={[
                  { value: 'under', title: t('companySetup.scale.capitalUnder') },
                  { value: 'over', title: t('companySetup.scale.capitalOver') },
                ]}
                onChange={(value) => onChange({ capitalOver3: value === 'over' })}
              />
            </Question>
          ) : null}
          {ask.books ? (
            <Question id='scale-books' label={t('companySetup.scale.books')}>
              <OptionCards
                id='scale-books-options'
                label={t('companySetup.scale.books')}
                value={draft.bookkeeper}
                options={[
                  {
                    value: 'app',
                    title: t('companySetup.scale.bookkeeper.app'),
                    sub: t('companySetup.scale.bookkeeper.appSub'),
                  },
                  {
                    value: 'elsewhere',
                    title: t('companySetup.scale.bookkeeper.elsewhere'),
                    sub: t('companySetup.scale.bookkeeper.elsewhereSub'),
                  },
                ]}
                onChange={(value) =>
                  onChange({
                    bookkeeper: value as Draft['bookkeeper'],
                    // The switch of Kế toán follows this answer until the person touches it.
                    parts: Object.fromEntries(
                      Object.entries(draft.parts).filter(([key]) => key !== 'accounting'),
                    ),
                  })
                }
              />
            </Question>
          ) : null}
          {ask.regime ? (
            <Question id='scale-regime' label={t('companySetup.scale.regime')}>
              <OptionCards
                id='scale-regime-options'
                label={t('companySetup.scale.regime')}
                columns={2}
                value={draft.regime}
                options={[
                  {
                    value: 'tt133',
                    title: t('companySetup.scale.regimes.tt133'),
                    sub: t('companySetup.scale.regimes.tt133Sub'),
                  },
                  {
                    value: 'tt99',
                    title: t('companySetup.scale.regimes.tt99'),
                    sub: t('companySetup.scale.regimes.tt99Sub'),
                  },
                ]}
                onChange={(value) => onChange({ regime: value as Draft['regime'] })}
              />
            </Question>
          ) : null}
        </div>
        {booksHidden ? null : <ResultPanel draft={draft} result={result} />}
      </div>
    </WizardFrame>
  );
}

/** What the answers lead to: the books, the law, the reason, and what the app makes ready. */
function ResultPanel({
  result,
  draft,
}: {
  readonly draft: Draft;
  readonly result: ScaleResult | null;
}): ReactElement {
  const { t } = useTranslation();
  const regime = result?.regime === 'tt99' ? 'tt99' : 'tt133';
  const reason = result?.reasons[0];
  return (
    <aside
      aria-live='polite'
      data-slot='scale-result'
      className='grid gap-4 rounded-xl border border-border bg-card p-4'
    >
      {scaleDone(result) ? (
        <>
          <div className='grid gap-1'>
            <p className='text-xs text-muted-foreground'>
              {t('companySetup.scale.result.kind')}
            </p>
            <h2 className='font-heading text-base font-semibold'>
              {t(`companySetup.scale.result.${regime}`)}
            </h2>
            <p className='text-xs text-muted-foreground'>
              {t(`companySetup.scale.result.${regime}Law`)}
            </p>
          </div>
          {reason ? (
            <p className='text-13'>
              {t(`companySetup.scale.reasons.${reason}`, { defaultValue: '' })}
            </p>
          ) : null}
          <div className='grid gap-2 border-t border-border pt-3'>
            <p className='text-xs text-muted-foreground'>
              {t('companySetup.scale.result.ready')}
            </p>
            <ul className='grid gap-1.5 text-13'>
              {(['chart', 'journal', 'statements', 'vat'] as const).map((key) => (
                <li key={key} className='flex items-start gap-2'>
                  <CheckIcon aria-hidden className='mt-0.5 size-3.5 shrink-0 text-primary' />
                  {t(`companySetup.scale.result.${key}`)}
                </li>
              ))}
            </ul>
          </div>
          <p className='border-t border-border pt-3 text-13 text-muted-foreground'>
            {draft.bookkeeper === 'elsewhere'
              ? t('companySetup.scale.result.elsewhere')
              : t('companySetup.scale.result.locked')}
          </p>
        </>
      ) : (
        <p className='text-13 text-muted-foreground'>
          {t('companySetup.scale.result.empty')}
        </p>
      )}
    </aside>
  );
}
