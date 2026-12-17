import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertTriangle,
  Building2,
  CircleCheck,
  ExternalLink,
} from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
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
import { SettingsModulePage } from '../settings-module-page.js';
import { companyBody } from './company-body.js';
import { CompanyPreview } from './company-preview.js';
import { CompanyLog, companyLogRows, useCompanyLog } from './company-log.js';
import { NUMBER_ROWS, NumberRowField } from './company-numbers.js';
import {
  CompanyHintsContext,
  useCompanyRows,
  useOptionName,
} from './company-rows.js';
import { COMPANY_GROUPS } from './fields.js';
import { FormFrame } from './form-frame.js';
import { companyLabel, keyExists } from './row-text.js';
import { useAccountingForm } from './use-form.js';
import { useCompanyItem, useFeatureOff } from '#lib/features';

const FIELDS = COMPANY_GROUPS.flatMap((group) => group.rows);
const NUMBERS = SETTING_GROUPS.find((group) => group.key === 'system')!;
const NUMBER_FIELDS = NUMBERS.rows.map((row) => row.name);
/** The fields the sheet on the right is drawn from: when one of them changes the bar says the sheet changed with it. */
const PREVIEW_FIELDS: readonly string[] = [
  'companyName',
  'taxId',
  'address',
  'phoneNo',
  'email',
  'website',
  'companyLogo',
];
const LETTER_HEAD_SOURCE = 'documents/salesInvoice/options/letterHead';

/**
 * The form of the company is one card of sections (cai-dat-5-man-v2/01-cong-ty-*.png), each a six-column grid with the
 * label over its box. The shared setting row is label-left and control-right; here it is stacked instead (one left edge for
 * every label and every box, the hint under the box), so the rule lives in one place: this class on the card. The label is
 * small and grey as in the drawing, and the "đã sửa" chip and the "Trước khi sửa" line are not drawn: the sheet on the right
 * marks the words being edited and the save bar names the field.
 */
const STACKED_ROWS =
  '[&_[data-slot=setting-row]]:grid-cols-1 [&_[data-slot=setting-row]]:gap-y-1.5 [&_[data-slot=setting-row]]:border-0 [&_[data-slot=setting-row]]:bg-transparent [&_[data-slot=setting-row]]:p-0 ' +
  '[&_[data-slot=setting-row]>div:first-child]:contents [&_[data-slot=setting-row]>div:first-child>div]:min-h-0! [&_[data-slot=setting-row]>div:first-child>p]:order-1 [&_[data-slot=setting-row]>div:first-child>button]:order-1 ' +
  '[&_[data-slot=setting-row]_label]:text-13 [&_[data-slot=setting-row]_label]:font-medium [&_[data-slot=setting-row]_label]:text-muted-foreground ' +
  '[&_[data-slot=changed-chip]]:hidden [&_[data-slot=previous-value]]:hidden';
const SPAN_HALF = 'col-span-6 @[600px]/settings:col-span-3';
const SPAN_THIRD = 'col-span-6 @[600px]/settings:col-span-2';
const SPAN_FULL = 'col-span-6';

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
      className='flex scroll-mt-4 flex-col gap-2.5 p-4'
    >
      <h2
        id={`${id}-title`}
        className='text-13 font-semibold text-muted-foreground'
      >
        {title}
      </h2>
      <div className='grid grid-cols-6 items-start gap-x-4 gap-y-3'>
        {children}
      </div>
    </div>
  );
}

/** The letter head the documents print with: the company's own choice, else the "Mặc định" one of In ấn for documents. */
function useDocumentLetterHead(id: string): string {
  const api = useApiClient();
  const own = useOptionName(LETTER_HEAD_SOURCE, id);
  const [fallback, setFallback] = useState('');
  useEffect(() => {
    if (id) return;
    let live = true;
    void api
      .request<{ data: { items: { name?: string }[] } }>({
        path: 'documents/letterHead/records',
        query: {
          limit: 1,
          filter: JSON.stringify([
            { field: 'isDefault', op: 'eq', value: true },
            { field: 'letterHeadFor', op: 'eq', value: 'docType' },
          ]),
        },
      })
      .then(
        ({ data }) => {
          if (live) setFallback(data.items[0]?.name ?? '');
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [api, id]);
  return id ? own : fallback;
}

/**
 * System settings → Công ty (docs/design/cai-dat-gon.md, "Công ty"): who the company is, how to reach it, what its
 * prints carry, and how it shows numbers. A page of its own, not a tab of the accounting settings. It is short, so it
 * has no index of groups. "Cách hiện số" is the number settings, read and saved at `settings/system`; the page keeps
 * one save bar, one Hoàn tác and one leave question over both.
 */
export default function AccountingCompanyPage(): ReactElement {
  const { t } = useTranslation();
  const companyItem = useCompanyItem();
  // Kế toán off (.agents/rules/features.md, "Phần client"): no books' currency.
  const noAccounting = useFeatureOff('accounting');
  const readsNumbers = useCan({
    resource: { type: 'settings', id: companyItem },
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
  // Read once the form is on screen: the saves are only counted beside the tab's name until the tab is opened.
  const log = useCompanyLog(form.current !== undefined);
  // Fifty saves are loaded at a time: "50+" says there are more than the page holds.
  const logCount = log.data
    ? `${companyLogRows(log).length}${log.hasNextPage ? '+' : ''}`
    : undefined;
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
  const printedWith = useDocumentLetterHead(
    String(form.value('defaultLetterHead') ?? '').trim(),
  );
  const exists = keyExists(t);
  const nameOf = (field: string): string =>
    NUMBER_FIELDS.includes(field)
      ? t(`companyPage.numbers.${field}`)
      : companyLabel(t, exists, field);
  const changed = form.changedFields;
  // The bar says which box was edited, and when the sheet on the right is drawn from it, that the sheet changed too
  // (cai-dat-5-man-v2/01-cong-ty-sua-1440.png); after a refused save it says how many boxes to fix.
  const barTitle =
    form.problems.length > 0 ? (
      <span className='text-destructive'>
        {t('companyPage.bar.failed', { count: form.problems.length })}
      </span>
    ) : changed.length === 1 ? (
      t('companyPage.bar.edited', { name: nameOf(changed[0]) })
    ) : (
      t('companyPage.bar.editedMany', { count: changed.length })
    );
  const barText = changed.some((field) => PREVIEW_FIELDS.includes(field))
    ? t('companyPage.bar.follows')
    : undefined;
  const [before, after] = printedWith
    ? t('companyPage.printedWith', { name: '\u0000' }).split('\u0000')
    : ['', ''];
  return (
    <SettingsModulePage
      layout='form'
      wide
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
      <FormFrame form={form} barTitle={barTitle} barText={barText}>
        {form.current ? (
          <CompanyHintsContext.Provider value={false}>
            {missing.length > 0 ? (
              <section
                aria-label={t('settingsAttention.company.label')}
                data-slot='company-missing'
                // Kept as one line of text and one button, about 56px high, not the taller block of the drawing: the density
                // rule of components.md "Mật độ" (owner order 2026-12-13) says a suggestion block ("Còn thiếu", the yellow
                // "Chưa có …" strip) is at most about 64px, and it is the later of the two.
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
                    {t(
                      noAccounting
                        ? 'settingsAttention.company.effectPlain'
                        : 'settingsAttention.company.effect',
                    )}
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
                  {
                    value: 'log',
                    label: t('companyPage.tabs.log'),
                    ...(logCount !== undefined ? { count: logCount } : {}),
                  },
                ]}
              />
              <TabsContent value='log'>
                <CompanyLog log={log} />
              </TabsContent>
              <TabsContent value='info'>
                {/* The form on the left; on the right the printed header it fills in, which stays in view while the form scrolls. */}
                <div className='grid items-start gap-4 @[960px]/settings:grid-cols-[minmax(0,1fr)_25rem]'>
                  <section
                    aria-label={title}
                    data-slot='company-form'
                    className={`flex min-w-0 flex-col divide-y overflow-hidden rounded-xl border bg-card ${STACKED_ROWS}`}
                  >
                    <CompanySection
                      id='company-group-general'
                      title={t('accounting.company.groups.general.title')}
                    >
                      <div className={SPAN_FULL}>{rowFor('companyName')}</div>
                      <div className={SPAN_HALF}>{rowFor('taxId')}</div>
                      <div className={SPAN_HALF}>{rowFor('country')}</div>
                      <div className={SPAN_FULL}>{rowFor('address')}</div>
                      <div className={SPAN_HALF}>{rowFor('vatMethod')}</div>
                      {noAccounting ? null : (
                        <div className={SPAN_HALF}>
                          {rowFor('defaultCurrency')}
                        </div>
                      )}
                      {/* The logo has a row to itself under the currency, so no column stands empty beside it. */}
                      <div className={SPAN_FULL}>{rowFor('companyLogo')}</div>
                    </CompanySection>
                    <CompanySection
                      id='company-group-contact'
                      title={t('accounting.company.groups.contact.title')}
                    >
                      {['phoneNo', 'email', 'website'].map((field) => (
                        <div key={field} className={SPAN_THIRD}>
                          {rowFor(field)}
                        </div>
                      ))}
                    </CompanySection>
                    {readsNumbers ? (
                      <CompanySection
                        id='company-group-numbers'
                        title={t('ownPages.company.numbers.title')}
                      >
                        {NUMBER_ROWS.map((name) => (
                          <div key={name} className={SPAN_THIRD}>
                            <NumberRowField name={name} form={form} />
                          </div>
                        ))}
                      </CompanySection>
                    ) : null}
                  </section>
                  <div className='@[960px]/settings:sticky @[960px]/settings:top-4'>
                    <CompanyPreview
                      form={form}
                      footer={
                        <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t px-3.5 py-2.5 text-13'>
                          <span className='min-w-45 flex-1 text-muted-foreground'>
                            {printedWith ? (
                              <>
                                {before}
                                <b className='font-medium text-foreground'>
                                  {printedWith}
                                </b>
                                {after}
                              </>
                            ) : (
                              t('companyPage.noLetterHead')
                            )}
                          </span>
                          {letterHeads ? (
                            <Link
                              to={letterHeads.path}
                              className='inline-flex items-center gap-1 font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 pointer-coarse:items-center'
                            >
                              {t('companyPage.changeLetterHead')}
                              <ExternalLink aria-hidden className='size-3.5' />
                            </Link>
                          ) : null}
                        </div>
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
