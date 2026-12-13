import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangle,
  Building2,
  CircleCheck,
  ExternalLink,
} from 'lucide-react';
import { useEffect, type ReactElement, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import { ScrollTabs } from '#components/scroll-tabs';
import { focusSetting } from '#components/settings-form';
import { Button } from '#components/ui/button';
import { Tabs, TabsContent } from '#components/ui/tabs';
import { forgetCurrencies } from '#hooks/use-currencies';
import { forgetErpSettings } from '#hooks/use-erp-settings';

import { useRouteTree } from '../../../routing/route-context.js';
import { findRoute } from '../find-route.js';
import { missingCompanyFields } from '../settings-attention.js';
import { SETTING_GROUPS } from '../general/groups.js';
import { useGeneralRows } from '../general/rows.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { companyBody } from './company-body.js';
import { CompanyPreview } from './company-preview.js';
import { CompanyLog } from './company-log.js';
import { CompanyHintsContext, useCompanyRows } from './company-rows.js';
import { COMPANY_GROUPS } from './fields.js';
import { FormFrame } from './form-frame.js';
import { useAccountingForm } from './use-form.js';

const FIELDS = COMPANY_GROUPS.flatMap((group) => group.rows);
const NUMBERS = SETTING_GROUPS.find((group) => group.key === 'system')!;
const NUMBER_FIELDS = NUMBERS.rows.map((row) => row.name);

const SAMPLE = 1234567.891;

/** The sample amount as the chosen number format shows it, so a change reads at once (the keys are in `general/groups.ts`). */
function sampleNumber(format: string): string {
  const grouped = (value: string, separator: string): string =>
    value.replace(/\B(?=(\d{3})+(?!\d))/gu, separator);
  const [whole, fraction] = SAMPLE.toFixed(3).split('.') as [string, string];
  const two = fraction.slice(0, 2);
  const rounded = String(Math.round(SAMPLE));
  switch (format) {
    case 'dotComma2':
      return `${grouped(whole, '.')},${two}`;
    case 'spaceDot2':
      return `${grouped(whole, ' ')}.${two}`;
    case 'spaceComma2':
      return `${grouped(whole, ' ')},${two}`;
    case 'apostropheDot2':
      return `${grouped(whole, '’')}.${two}`;
    case 'indian': {
      const last = whole.slice(-3);
      const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/gu, ',');
      return `${rest ? `${rest},` : ''}${last}.${two}`;
    }
    case 'commaDot3':
      return `${grouped(whole, ',')}.${fraction}`;
    case 'dot0':
      return grouped(rounded, '.');
    case 'comma0':
      return grouped(rounded, ',');
    default:
      return `${grouped(whole, ',')}.${two}`;
  }
}

/**
 * The form of the company is one card of sections (cai-dat-5-man-v2/01-cong-ty-*.png), each a six-column grid with the
 * label over its box. The shared setting row is label-left and control-right; here it is stacked instead (one left edge for
 * every label and every box, the hint under the box), so the rule lives in one place: this class on the card.
 */
const STACKED_ROWS =
  '[&_[data-slot=setting-row]]:grid-cols-1 [&_[data-slot=setting-row]]:gap-y-1.5 [&_[data-slot=setting-row]]:border-0 [&_[data-slot=setting-row]]:bg-transparent [&_[data-slot=setting-row]]:p-0 ' +
  '[&_[data-slot=setting-row]>div:first-child]:contents [&_[data-slot=setting-row]>div:first-child>p]:order-1 [&_[data-slot=setting-row]>div:first-child>button]:order-1';
/** The order the drawing reads in: the name, then the tax code beside the country, then the address. */
const ORDER = ['companyName', 'taxId', 'country', 'address', 'defaultCurrency'];
function inOrder(rows: readonly string[]): readonly string[] {
  return rows.includes('taxId')
    ? ORDER.filter((field) => rows.includes(field))
    : rows;
}
const SPAN_HALF = 'col-span-6 @[600px]/settings:col-span-3';
const SPAN_THIRD = 'col-span-6 @[600px]/settings:col-span-2';
const SPAN_FULL = 'col-span-6';
/** How wide each field is in the six columns: the long ones the whole width, a code or a number a third. */
const SPAN: Readonly<Record<string, string>> = {
  companyName: SPAN_FULL,
  address: SPAN_FULL,
  taxId: SPAN_HALF,
  country: SPAN_HALF,
  defaultCurrency: SPAN_HALF,
  companyLogo: SPAN_HALF,
  defaultLetterHead: SPAN_HALF,
  defaultLetterHeadReport: SPAN_HALF,
  brandColor: SPAN_HALF,
  roundingMethod: SPAN_HALF,
  useNumberFormatFromCurrency: SPAN_HALF,
  currencyPrecision: SPAN_HALF,
  floatPrecision: SPAN_HALF,
};

/** One section of the company card: a small title, then its fields in the grid. */
function CompanySection({
  id,
  title,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div
      id={id}
      data-settings-group={id}
      role='group'
      aria-labelledby={`${id}-title`}
      className='flex scroll-mt-4 flex-col gap-3 p-4'
    >
      <h2
        id={`${id}-title`}
        className='text-13 font-semibold text-muted-foreground'
      >
        {title}
      </h2>
      <div className='grid grid-cols-6 items-start gap-x-4 gap-y-4'>
        {children}
      </div>
    </div>
  );
}

/**
 * System settings → Công ty (docs/design/cai-dat-gon.md, "Công ty"): who the company is, how to reach it, what its
 * prints carry, and how it shows numbers. A page of its own, not a tab of the accounting settings. It is short, so it
 * has no index of groups. "Cách hiện số" is the number settings, read and saved at `settings/system`; the page keeps
 * one save bar, one Hoàn tác and one leave question over both.
 */
export default function AccountingCompanyPage(): ReactElement {
  const { t } = useTranslation();
  const readsNumbers = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'read',
  }).can;
  const title = t('settingsHome.company');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'log' ? 'log' : 'info';
  const letterHeads = findRoute(useRouteTree(), 'accountingLetterHeads');
  const form = useAccountingForm('accounting/company', companyBody, {
    tab: title,
    groupOf: (field) => {
      if (NUMBER_FIELDS.includes(field))
        return t('ownPages.company.numbers.title');
      const group = COMPANY_GROUPS.find((item) => item.rows.includes(field));
      return group
        ? t(`accounting.company.groups.${group.id}.title`)
        : undefined;
    },
    logPath: '/settings/accounting/company?tab=log',
    also: {
      path: 'settings/system',
      fields: NUMBER_FIELDS,
      body: (draft) => draft,
      active: readsNumbers,
    },
  });
  const rowFor = useCompanyRows(form, { fields: FIELDS, hints: false });
  const numberRow = useGeneralRows(form, 'system');
  // What other screens read of the number settings is read again after the page is left.
  useEffect(
    () => () => {
      forgetErpSettings();
      forgetCurrencies();
    },
    [],
  );

  // What the saved record lacks, not the draft: the sentence under the title answers "is what prints right?" for now.
  const missing = missingCompanyFields(form.current);
  const complete = form.current !== undefined && missing.length === 0;
  const printedWith = String(form.value('defaultLetterHead') ?? '').trim();
  return (
    <SettingsModulePage
      layout='form'
      ownPage
      title={title}
      icon={Building2}
      tone='green'
      description={
        complete ? (
          <span className='flex items-center gap-2 text-foreground'>
            <CircleCheck
              aria-hidden
              className='size-4 shrink-0 text-(--status-success)'
            />
            {t('companyPage.complete')}
          </span>
        ) : undefined
      }
    >
      <FormFrame form={form}>
        {form.current ? (
          <CompanyHintsContext.Provider value={false}>
            {missing.length > 0 ? (
              <section
                aria-label={t('settingsAttention.company.label')}
                data-slot='company-missing'
                // Density rule (components.md "Mật độ"): a suggestion is one line of text and one button, about 56px high.
                className='flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2'
              >
                <AlertTriangle
                  aria-hidden
                  className='size-4 shrink-0 text-(--status-warning)'
                />
                <div className='flex min-w-0 flex-1 basis-60 flex-col'>
                  <h2 className='text-14 font-semibold'>
                    {missing.length === 2
                      ? t('settingsAttention.company.titleBoth')
                      : t(`settingsAttention.company.title.${missing[0]}`)}
                  </h2>
                  <p className='text-12 text-muted-foreground'>
                    {t('settingsAttention.company.effect')}
                  </p>
                </div>
                <Button
                  className='shrink-0'
                  onClick={() => {
                    setParams({}, { replace: true });
                    // From the log tab the form is drawn first.
                    window.setTimeout(() => focusSetting(missing[0]), 60);
                  }}
                >
                  {t(`companyPage.fill.${missing[0]}`)}
                </Button>
              </section>
            ) : null}
            <Tabs
              value={tab}
              onValueChange={(next) =>
                setParams(next === 'log' ? { tab: 'log' } : {}, {
                  replace: true,
                })
              }
              className='gap-4'
            >
              <ScrollTabs
                value={tab}
                label={title}
                tabs={[
                  { value: 'info', label: t('companyPage.tabs.info') },
                  { value: 'log', label: t('companyPage.tabs.log') },
                ]}
              />
              <TabsContent value='log'>
                <CompanyLog />
              </TabsContent>
              <TabsContent value='info'>
                {/* The form on the left; on the right the printed header it fills in, which stays in view while the form scrolls. */}
                <div className='grid items-start gap-5 @[960px]/settings:grid-cols-[minmax(0,1fr)_21rem]'>
                  <section
                    aria-label={title}
                    data-slot='company-form'
                    className={`order-2 flex min-w-0 flex-col divide-y overflow-hidden rounded-xl border bg-card @[960px]/settings:order-1 ${STACKED_ROWS}`}
                  >
                    {COMPANY_GROUPS.map((group) => (
                      <CompanySection
                        key={group.id}
                        id={`company-group-${group.id}`}
                        title={t(`accounting.company.groups.${group.id}.title`)}
                      >
                        {inOrder(group.rows).map((field) => (
                          <div
                            key={field}
                            className={SPAN[field] ?? SPAN_THIRD}
                          >
                            {rowFor(field)}
                          </div>
                        ))}
                      </CompanySection>
                    ))}
                    {readsNumbers ? (
                      <CompanySection
                        id='company-group-numbers'
                        title={t('ownPages.company.numbers.title')}
                      >
                        {NUMBERS.rows.map((row) => (
                          <div
                            key={row.name}
                            className={SPAN[row.name] ?? SPAN_THIRD}
                          >
                            {numberRow(row)}
                          </div>
                        ))}
                        <p
                          className='col-span-full text-sm text-muted-foreground'
                          aria-live='polite'
                        >
                          {t('chungTu.company.sample', {
                            sample: sampleNumber(
                              String(form.value('numberFormat') ?? 'commaDot2'),
                            ),
                          })}
                        </p>
                      </CompanySection>
                    ) : null}
                  </section>
                  <div className='order-1 @[960px]/settings:sticky @[960px]/settings:top-4 @[960px]/settings:order-2'>
                    <CompanyPreview
                      form={form}
                      footer={
                        <p className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border bg-card px-3 py-2 text-13 text-muted-foreground'>
                          <span>
                            {printedWith
                              ? t('companyPage.printedWith', {
                                  name: printedWith,
                                })
                              : t('companyPage.noLetterHead')}
                          </span>
                          {letterHeads ? (
                            <Link
                              to={letterHeads.path}
                              className='inline-flex items-center gap-1 text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 pointer-coarse:items-center'
                            >
                              {t('companyPage.changeLetterHead')}
                              <ExternalLink aria-hidden className='size-3.5' />
                            </Link>
                          ) : null}
                        </p>
                      }
                    />
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </CompanyHintsContext.Provider>
        ) : null}
      </FormFrame>
    </SettingsModulePage>
  );
}
