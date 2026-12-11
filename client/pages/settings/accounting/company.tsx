import { useTranslation } from '@nocobase/i18n/client';
import { BookMarked, Globe, Lock, ScrollText, Stamp } from 'lucide-react';
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Link, useLocation } from 'react-router';

import { Button } from '#components/ui/button';
import { Textarea } from '#components/ui/textarea';

import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';
import {
  GroupIndex,
  ReadOnlyValue,
  RevealRows,
  SettingRow,
  SettingsGroup,
  SettingsLayout,
  SwitchSettingRow,
  type GroupIndexItem,
} from '#components/settings-form';

import {
  COMPANY_GROUPS,
  LINK_KINDS,
  type FieldGroup,
} from './fields.js';
import {
  AccountPicker,
  ChoiceField,
  DateField,
  MoneyField,
  RoleField,
  TextInput,
  type AccountFilter,
} from './form.js';
import { FormFrame } from './form-frame.js';
import { AccountingSettingsPage } from './frame.js';
import { LinkValue, optionText } from './link-value.js';
import { companyHint, companyLabel, keyExists } from './row-text.js';
import { asText, useAccountingForm } from './use-form.js';
import { useHasChoices, useOptionLookup } from './use-has-choices.js';
import { useRoles, useTitle } from '../permissions/data.js';

const RECONCILIATION = [
  'advancePaymentDate',
  'oldestOfInvoiceOrAdvance',
  'reconciliationDate',
] as const;

/**
 * The filter of each account field, as ERPNext's `setup_queries` (company.js 292 to 342) gives it; the values are the stored
 * keys of the account's use and root. A field with no entry takes any ledger account.
 */
// eslint-disable-next-line react-refresh/only-export-components -- shared with the search values, not a component
export const FILTERS: Readonly<Record<string, AccountFilter>> = {
  defaultReceivableAccount: {
    rootType: ['asset'],
    accountType: ['receivable'],
  },
  defaultPayableAccount: {
    rootType: ['liability'],
    accountType: ['payable'],
  },
  defaultIncomeAccount: { rootType: ['income'] },
  defaultExpenseAccount: { rootType: ['expense'] },
  defaultDiscountAccount: { rootType: ['expense'] },
  writeOffAccount: { rootType: ['expense'] },
  bankChargesAccount: { rootType: ['expense'] },
  roundOffAccount: { rootType: ['expense', 'income'] },
  roundOffForOpening: {
    rootType: ['liability'],
    accountType: ['roundOffForOpening'],
  },
  defaultCashAccount: { accountType: ['cash'] },
  defaultBankAccount: { accountType: ['bank'] },
  defaultAdvanceReceivedAccount: {
    rootType: ['liability'],
    accountType: ['receivable'],
  },
  defaultAdvancePaidAccount: {
    rootType: ['asset'],
    accountType: ['payable'],
  },
  // company.js 310 to 316: the gain, loss and unrealized accounts are Income or Expense accounts.
  exchangeGainAccount: { rootType: ['income', 'expense'] },
  exchangeLossAccount: { rootType: ['income', 'expense'] },
  unrealizedExchangeGainLossAccount: { rootType: ['income', 'expense'] },
  // company.js 305 to 306: no filter but a ledger account (the holding account is a balance sheet one by use, not by rule).
  defaultDeferredRevenueAccount: {},
  defaultDeferredExpenseAccount: {},
  // The taxes of imported goods are owed to the State (333x); the deductible VAT is an asset (133x).
  importDutyAccount: { rootType: ['liability'] },
  importExciseAccount: { rootType: ['liability'] },
  importEnvironmentTaxAccount: { rootType: ['liability'] },
  importVatAccount: { rootType: ['liability'] },
  importVatDeductibleAccount: { rootType: ['asset'] },
  importVatAssetAccount: { rootType: ['asset'] },
  // company.js (asset accounts): the account's use is its kind; the disposal gain is income and the loss an expense (TT99: 711, 811).
  accumulatedDepreciationAccount: { accountType: ['accumulatedDepreciation'] },
  depreciationExpenseAccount: { accountType: ['depreciation'] },
  capitalWorkInProgressAccount: { accountType: ['capitalWorkInProgress'] },
  assetReceivedButNotBilled: { accountType: ['assetReceivedButNotBilled'] },
  disposalGainAccount: { rootType: ['income'] },
  disposalLossAccount: { rootType: ['expense'] },
};

const FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;

/** The logo is read as a data URL; the server keeps at most 300 KB of image. */
const LOGO_MAX_BYTES = 300 * 1024;

/** The name of a saved record a link points at, for a reader who may not change it (`source` is the field's options path). */
function useOptionName(source: string, id: string): string {
  const api = useApiClient();
  const [found, setFound] = useState<{ id: string; name: string }>();
  useEffect(() => {
    if (!id) return;
    let live = true;
    void api
      .request<{ data: { id: string; name: string }[] }>({
        path: source,
        query: { ids: id },
      })
      .then(
        ({ data }) => {
          if (live && data[0]) setFound({ id, name: data[0].name });
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [api, source, id]);
  return found?.id === id ? found.name : '';
}

/** Where the pickers of the company's links to the masters read their choices, and what they are called. */
const MASTER_PICKS = {
  country: {
    source: 'documents/supplier/options/country',
    icon: Globe,
    tone: 'blue',
    noun: 'country',
  },
  defaultLetterHead: {
    source: 'documents/salesInvoice/options/letterHead',
    icon: Stamp,
    tone: 'violet',
    noun: 'letterHead',
    // company.js:79-95: the letter head for documents, and the one for reports, are two pickers.
    query: { letterHeadFor: 'docType' },
  },
  defaultLetterHeadReport: {
    source: 'documents/salesInvoice/options/letterHead',
    icon: Stamp,
    tone: 'violet',
    noun: 'letterHead',
    query: { letterHeadFor: 'report' },
  },
  defaultSellingTerms: {
    source: 'documents/salesInvoice/options/tcName',
    icon: ScrollText,
    tone: 'orange',
    noun: 'termsAndConditions',
  },
  defaultBuyingTerms: {
    source: 'documents/purchaseInvoice/options/tcName',
    icon: ScrollText,
    tone: 'orange',
    noun: 'termsAndConditions',
  },
} as const;

type Form = ReturnType<typeof useAccountingForm>;
type Lookup = ReadonlyMap<string, CatalogOption>;

const CATALOG_PATHS = {
  account: '/accounting/accounts',
  costCenter: '/accounting/cost-centers',
  paymentTermsTemplate: '/accounting/payment-terms-templates',
} as const;

/** The filter in words: the use ("Phải thu") when it has one, else the root ("Chi phí / Doanh thu"). */
function filterWords(
  t: (key: string, options?: Record<string, string>) => string,
  filter: AccountFilter | undefined,
): { names: string; what: string } | undefined {
  if (!filter) return undefined;
  const types = (filter.accountType ?? []).map((key) =>
    t(`accounting.company.types.${key}`),
  );
  const roots = (filter.rootType ?? []).map((key) =>
    t(`accounting.company.roots.${key}`),
  );
  const names = (types.length ? types : roots).join(' / ');
  return {
    names,
    what: t(
      types.length ? 'accounting.company.byType' : 'accounting.company.byRoot',
      { names },
    ),
  };
}

/**
 * One row that picks a record of a catalog: an account, a cost centre or a payment terms template. An empty row says why
 * when the catalog has nothing for it.
 */
function LinkRow({
  name,
  form,
  lookup,
  filled,
  onPicked,
}: {
  readonly name: string;
  /** The chart load just filled this row (route state from the Sơ đồ tab). */
  readonly filled: boolean;
  readonly form: Form;
  readonly lookup: Lookup;
  readonly onPicked: (name: string, option: CatalogOption | undefined) => void;
}): ReactElement {
  const { t } = useTranslation();
  const kind = LINK_KINDS[name];
  const filter = FILTERS[name];
  const label = companyLabel(t, keyExists(t), name);
  const chosen = (form.value(name) as string | null) || null;
  const saved = (form.current?.[name] as string | null | undefined) || null;
  const controlId = `company-${name}`;
  const empty = chosen === null && form.canUpdate;
  const has = useHasChoices(`accounting/options/${kind}`, filter, empty);
  const path = CATALOG_PATHS[kind];
  const words = filterWords(t, filter);
  const picked = chosen ? lookup.get(chosen) : undefined;
  let note: ReactElement | undefined;
  if (empty && has === false) {
    note = (
      <span data-slot='no-choices'>
        {kind === 'account'
          ? t('accounting.company.noChoices', { what: words?.what ?? '' })
          : kind === 'costCenter'
            ? t('accounting.company.noCostCenters')
            : t('accounting.company.noTemplates')}{' '}
        <Link
          to={path}
          data-slot='note-link'
          className='font-medium underline underline-offset-2'
        >
          {kind === 'account'
            ? t('accounting.company.noChoicesOpen')
            : kind === 'costCenter'
              ? t('accounting.company.noCostCentersOpen')
              : t('accounting.company.noTemplatesOpen')}
        </Link>
        {kind === 'account' && words
          ? ` ${t('accounting.company.noChoicesAfter', { how: words.what })}`
          : null}
      </span>
    );
  }
  const hasFilterNote = kind === 'account' && filter;
  return (
    <SettingRow
      id={name}
      controlId={controlId}
      label={label}
      hint={companyHint(t, name)}
      {...(filled ? { badge: t('accounting.company.justFilled') } : {})}
      changed={form.changed(name)}
      previous={
        optionText(saved ? lookup.get(saved) : undefined) ??
        (saved ? '' : t('accounting.company.unset'))
      }
      error={form.error(name)}
      {...(note ? { note } : {})}
      control={
        form.canUpdate ? (
          <AccountPicker
            id={controlId}
            kind={kind}
            label={label}
            value={chosen}
            invalid={form.error(name) !== undefined}
            {...(filter ? { filter } : {})}
            {...(hasFilterNote && words
              ? {
                  filterNote: t('accounting.company.filterNote', {
                    what: words.names,
                  }),
                  footerNote: t('accounting.company.footerNote'),
                }
              : {})}
            onChange={(next, option) => {
              onPicked(name, option);
              form.set(name, next);
            }}
          />
        ) : (
          <ReadOnlyValue empty={t('accounting.company.unset')}>
            {picked ? <LinkValue option={picked} /> : undefined}
          </ReadOnlyValue>
        )
      }
    />
  );
}

/**
 * System settings → Kế toán → Công ty (docs/design/accounting-ui.md, "Tab Công ty"; docs/design/accounting-fields/
 * khai-bao.md, Company, stage 1). The frozen date and its role are the Khoá sổ tab; the chart the company was built on is
 * the Sơ đồ tài khoản tab.
 */
export default function AccountingCompanyPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const exists = keyExists(t);
  const pickedRef = useRef<Record<string, CatalogOption | undefined>>({});
  const groupTitle = (group: FieldGroup) =>
    t(`accounting.company.groups.${group.id}.title`);
  const groupOf = (field: string) => {
    const group = COMPANY_GROUPS.find((item) => item.rows.includes(field));
    return group ? groupTitle(group) : undefined;
  };
  const form = useAccountingForm(
    'accounting/company',
    (draft) => {
      const json: Record<string, unknown> = {};
      for (const [name, next] of Object.entries(draft)) {
        if (name === 'creditLimit')
          json[name] = next === '' || next === null ? null : Number(next);
        else json[name] = next === '' ? null : next;
      }
      return json;
    },
    {
      tab: t('accounting.company.tab'),
      groupOf,
      consequence: (fields) => {
        const only = fields.length === 1 ? fields[0] : undefined;
        const option = only ? pickedRef.current[only] : undefined;
        return only && option && LINK_KINDS[only] === 'account'
          ? t('accounting.company.savedAccount', {
              account: optionText(option) ?? option.name,
            })
          : undefined;
      },
    },
  );
  const { current, canUpdate, value, set, error } = form;
  const [logoError, setLogoError] = useState<string>();
  // Right after a chart load the Sơ đồ tab sends the names of the rows it filled in the route's state (`JustFilledState`).
  const routeState = useLocation().state as { justFilled?: unknown } | null;
  const justFilled: readonly string[] = Array.isArray(routeState?.justFilled)
    ? (routeState.justFilled as string[])
    : [];

  // The saved records, to name what a row held before it was edited and to show them to a reader.
  const idsOf = (kind: string): string[] =>
    Object.entries(LINK_KINDS).flatMap(([name, k]) => {
      const id = current?.[name];
      return k === kind && typeof id === 'string' && id ? [id] : [];
    });
  const accounts = useOptionLookup('account', idsOf('account'));
  const centers = useOptionLookup('costCenter', idsOf('costCenter'));
  const templates = useOptionLookup(
    'paymentTermsTemplate',
    idsOf('paymentTermsTemplate'),
  );
  const lookupOf = (name: string): Lookup =>
    LINK_KINDS[name] === 'account'
      ? accounts
      : LINK_KINDS[name] === 'costCenter'
        ? centers
        : templates;

  const financeBookName = useOptionName(
    'documents/journalEntry/options/financeBook',
    asText(current?.defaultFinanceBook),
  );
  // The three links to the masters the invoices read (company.json `country`, `default_letter_head`, `default_selling_terms`,
  // `default_buying_terms`): each is picked from the options of the invoice or supplier field of the same catalog.
  const pickedNames: Readonly<Record<string, string>> = {
    country: useOptionName(MASTER_PICKS.country.source, asText(current?.country)),
    defaultLetterHead: useOptionName(
      MASTER_PICKS.defaultLetterHead.source,
      asText(current?.defaultLetterHead),
    ),
    defaultLetterHeadReport: useOptionName(
      MASTER_PICKS.defaultLetterHeadReport.source,
      asText(current?.defaultLetterHeadReport),
    ),
    defaultSellingTerms: useOptionName(
      MASTER_PICKS.defaultSellingTerms.source,
      asText(current?.defaultSellingTerms),
    ),
    defaultBuyingTerms: useOptionName(
      MASTER_PICKS.defaultBuyingTerms.source,
      asText(current?.defaultBuyingTerms),
    ),
  };
  const roles = useRoles().data?.data;
  const roleTitle = useTitle();
  const roleName = (raw: unknown): string => {
    const key = asText(raw);
    const found = roles?.find((role) => role.key === key);
    return found ? roleTitle(found.title, found.key) : key;
  };
  const label = (name: string) => companyLabel(t, exists, name);
  const text = (name: string): string => asText(value(name));
  const savedText = (name: string): string => asText(current?.[name]);

  const link = (name: string): ReactElement => (
    <LinkRow
      key={name}
      name={name}
      form={form}
      lookup={lookupOf(name)}
      filled={justFilled.includes(name)}
      onPicked={(field, option) => {
        pickedRef.current[field] = option;
      }}
    />
  );

  const textRow = (name: 'companyName' | 'taxId'): ReactElement => (
    <SettingRow
      key={name}
      id={name}
      controlId={`company-${name}`}
      label={label(name)}
      hint={companyHint(t, name)}
      changed={form.changed(name)}
      previous={savedText(name) || t('accounting.company.unset')}
      error={error(name)}
      control={
        canUpdate ? (
          <TextInput
            id={`company-${name}`}
            value={text(name)}
            invalid={error(name) !== undefined}
            onChange={(next) => set(name, next)}
          />
        ) : (
          <ReadOnlyValue empty={t('accounting.company.unset')}>
            {savedText(name) || undefined}
          </ReadOnlyValue>
        )
      }
    />
  );

  const plainRow = (
    name: string,
    kind: 'text' | 'area' | 'date',
  ): ReactElement => {
    const shown = (raw: string): string => {
      if (!raw) return '';
      if (kind === 'date') {
        const [y, m, d] = raw.split('-').map(Number);
        return y && m && d
          ? new Intl.DateTimeFormat(i18n.language).format(new Date(y, m - 1, d))
          : raw;
      }
      return raw;
    };
    return (
      <SettingRow
        key={name}
        id={name}
        controlId={`company-${name}`}
        label={label(name)}
        hint={companyHint(t, name)}
        changed={form.changed(name)}
        previous={shown(savedText(name)) || t('accounting.company.unset')}
        error={error(name)}
        control={
          !canUpdate ? (
            <ReadOnlyValue empty={t('accounting.company.unset')}>
              {shown(savedText(name)) || undefined}
            </ReadOnlyValue>
          ) : kind === 'area' ? (
            <Textarea
              id={`company-${name}`}
              rows={3}
              value={text(name)}
              aria-invalid={error(name) !== undefined || undefined}
              onChange={(event) => set(name, event.target.value)}
            />
          ) : kind === 'date' ? (
            <DateField
              id={`company-${name}`}
              label={label(name)}
              value={text(name)}
              onChange={(next) => set(name, next)}
            />
          ) : (
            <TextInput
              id={`company-${name}`}
              value={text(name)}
              invalid={error(name) !== undefined}
              onChange={(next) => set(name, next)}
            />
          )
        }
      />
    );
  };

  const logoRow = (): ReactElement => {
    const picked = text('companyLogo');
    const change = (file: File | undefined): void => {
      if (!file) return;
      if (file.size > LOGO_MAX_BYTES) {
        set('companyLogo', '');
        setLogoError(t('accounting.company.logoTooBig'));
        return;
      }
      setLogoError(undefined);
      const reader = new FileReader();
      reader.onload = () => set('companyLogo', typeof reader.result === 'string' ? reader.result : '');
      reader.readAsDataURL(file);
    };
    return (
      <SettingRow
        key='companyLogo'
        id='companyLogo'
        controlId='company-companyLogo'
        label={label('companyLogo')}
        hint={companyHint(t, 'companyLogo')}
        changed={form.changed('companyLogo')}
        previous={
          savedText('companyLogo')
            ? t('accounting.company.logoSet')
            : t('accounting.company.unset')
        }
        error={logoError ?? error('companyLogo')}
        control={
          <div className='flex flex-wrap items-center gap-3'>
            {picked ? (
              <img
                data-slot='company-logo'
                src={picked}
                alt={label('companyLogo')}
                className='h-14 max-w-40 rounded-md border border-border bg-background object-contain p-1'
              />
            ) : (
              <ReadOnlyValue empty={t('accounting.company.unset')}>
                {undefined}
              </ReadOnlyValue>
            )}
            {canUpdate ? (
              <>
                <input
                  id='company-companyLogo'
                  type='file'
                  accept='image/png,image/jpeg,image/webp,image/gif'
                  className='sr-only'
                  onChange={(event) => {
                    change(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
                <Button
                  type='button'
                  variant='outline'
                  className='pointer-coarse:min-h-11'
                  onClick={() => document.getElementById('company-companyLogo')?.click()}
                >
                  {t(picked ? 'accounting.company.logoChange' : 'accounting.company.logoPick')}
                </Button>
                {picked ? (
                  <Button
                    type='button'
                    variant='ghost'
                    className='pointer-coarse:min-h-11'
                    onClick={() => set('companyLogo', '')}
                  >
                    {t('accounting.company.logoRemove')}
                  </Button>
                ) : null}
              </>
            ) : null}
          </div>
        }
      />
    );
  };

  const rowFor = (name: string): ReactElement | null => {
    if (name === 'companyName' || name === 'taxId') return textRow(name);
    if (name === 'phoneNo' || name === 'email' || name === 'website')
      return plainRow(name, 'text');
    if (name === 'registrationDetails' || name === 'companyDescription')
      return plainRow(name, 'area');
    if (name in MASTER_PICKS) {
      const pick = MASTER_PICKS[name as keyof typeof MASTER_PICKS];
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={`company-${name}`}
          label={label(name)}
          hint={companyHint(t, name)}
          changed={form.changed(name)}
          error={error(name)}
          control={
            !canUpdate ? (
              <ReadOnlyValue empty={t('accounting.company.unset')}>
                {pickedNames[name] || undefined}
              </ReadOnlyValue>
            ) : (
              <CatalogPicker
                id={`company-${name}`}
                label={label(name)}
                noun={t(`catalogs.types.${pick.noun}`).toLocaleLowerCase()}
                source={pick.source}
                {...('query' in pick ? { query: pick.query } : {})}
                invalid={error(name) !== undefined}
                value={(value(name) as string | null) || null}
                icon={pick.icon}
                tone={pick.tone}
                clearable={name !== 'country'}
                onChange={(next) => set(name, next ?? '')}
              />
            )
          }
        />
      );
    }
    if (name === 'dateOfEstablishment') return plainRow(name, 'date');
    if (name === 'companyLogo') return logoRow();
    // company.py:732: the reporting currency is the company's currency, set when the company is saved.
    if (name === 'reportingCurrency')
      return (
        <SettingRow
          key={name}
          id={name}
          label={label(name)}
          hint={companyHint(t, name)}
          control={
            <ReadOnlyValue empty={t('accounting.company.unset')}>
              {asText(current?.reportingCurrency) ||
                asText(current?.defaultCurrency) ||
                undefined}
            </ReadOnlyValue>
          }
        />
      );
    // "Budget Detail": the role that may go over a budget set to Stop (a Link to Role in company.json).
    if (name === 'exceptionBudgetApproverRole')
      return (
        <SettingRow
          key={name}
          id={name}
          controlId='company-exceptionBudgetApproverRole'
          label={label(name)}
          hint={companyHint(t, name)}
          changed={form.changed(name)}
          previous={roleName(savedText(name)) || t('accounting.company.unset')}
          error={error(name)}
          control={
            canUpdate ? (
              <RoleField
                id='company-exceptionBudgetApproverRole'
                label={label(name)}
                value={text(name)}
                onChange={(next) => set(name, next)}
              />
            ) : (
              <ReadOnlyValue empty={t('accounting.company.unset')}>
                {roleName(savedText(name)) || undefined}
              </ReadOnlyValue>
            )
          }
        />
      );
    if (name === 'defaultCurrency')
      return (
        <SettingRow
          key={name}
          id={name}
          label={label(name)}
          hint={companyHint(t, name)}
          control={
            <span
              data-slot='currency-value'
              className='flex min-h-8 items-center gap-2 rounded-lg border border-input bg-muted/60 px-2.5 text-sm pointer-coarse:min-h-11'
            >
              <b className='rounded-sm bg-background px-1.5 py-0.5 text-xs font-semibold'>
                {asText(current?.defaultCurrency) ||
                  t('accounting.company.unit')}
              </b>
              <span className='min-w-0 flex-1'>
                {t('accounting.company.currencyName')}
              </span>
              <Lock aria-hidden className='size-3.5 text-muted-foreground' />
            </span>
          }
        />
      );
    if (name === 'creditLimit')
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={`company-${name}`}
          label={label(name)}
          hint={companyHint(t, name)}
          changed={form.changed(name)}
          previous={
            savedText(name)
              ? `${Number(savedText(name)).toLocaleString(i18n.language)} ${t('accounting.company.unit')}`
              : t('accounting.company.unset')
          }
          error={error(name)}
          control={
            canUpdate ? (
              <MoneyField
                id={`company-${name}`}
                label={label(name)}
                value={text(name)}
                invalid={error(name) !== undefined}
                onChange={(next) => set(name, next)}
              />
            ) : (
              <ReadOnlyValue empty={t('accounting.company.unset')}>
                {savedText(name)
                  ? `${Number(savedText(name)).toLocaleString(i18n.language)} ${t('accounting.company.unit')}`
                  : undefined}
              </ReadOnlyValue>
            )
          }
        />
      );
    if (name === 'bookAdvancePaymentsInSeparatePartyAccount')
      return (
        <SwitchSettingRow
          key={name}
          id={name}
          controlId='company-bookAdvance'
          label={label(name)}
          hint={companyHint(t, name)}
          checked={value(name) === true}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          previous={
            current?.[name] === true
              ? t('settingsForm.yes')
              : t('settingsForm.no')
          }
          error={error(name)}
          onChange={(next) => set(name, next)}
        />
      );
    if (name === 'reconcileOnAdvancePaymentDate')
      return (
        <SwitchSettingRow
          key={name}
          id={name}
          controlId='company-reconcileOnAdvance'
          label={label(name)}
          hint={companyHint(t, name)}
          checked={value(name) === true}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          previous={
            current?.[name] === true
              ? t('settingsForm.yes')
              : t('settingsForm.no')
          }
          error={error(name)}
          onChange={(next) => set(name, next)}
        />
      );
    if (name === 'reconciliationTakesEffectOn') {
      const options = RECONCILIATION.map((option) => ({
        value: option,
        label: t(`accounting.company.reconciliation.${option}`),
      }));
      return (
        <SettingRow
          key={name}
          id={name}
          controlId='company-reconciliation'
          label={label(name)}
          hint={companyHint(t, name)}
          changed={form.changed(name)}
          previous={
            options.find((option) => option.value === savedText(name))?.label
          }
          error={error(name)}
          control={
            canUpdate ? (
              <ChoiceField
                id='company-reconciliation'
                label={label(name)}
                value={text(name)}
                options={options}
                onChange={(next) => set(name, next)}
              />
            ) : (
              <ReadOnlyValue>
                {
                  options.find((option) => option.value === savedText(name))
                    ?.label
                }
              </ReadOnlyValue>
            )
          }
        />
      );
    }
    if (name === 'autoExchangeRateRevaluation' || name === 'submitErrJv')
      return (
        <SwitchSettingRow
          key={name}
          id={name}
          controlId={`company-${name}`}
          label={label(name)}
          hint={companyHint(t, name)}
          checked={value(name) === true}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          previous={
            current?.[name] === true
              ? t('settingsForm.yes')
              : t('settingsForm.no')
          }
          error={error(name)}
          onChange={(next) => set(name, next)}
        />
      );
    if (name === 'autoErrFrequency') {
      const options = FREQUENCIES.map((option) => ({
        value: option,
        label: t(`accounting.company.frequency.${option}`),
      }));
      return (
        <SettingRow
          key={name}
          id={name}
          controlId='company-autoErrFrequency'
          label={label(name)}
          hint={companyHint(t, name)}
          changed={form.changed(name)}
          previous={
            options.find((option) => option.value === savedText(name))
              ?.label ?? t('accounting.company.unset')
          }
          error={error(name)}
          control={
            canUpdate ? (
              <ChoiceField
                id='company-autoErrFrequency'
                label={label(name)}
                value={text(name)}
                options={options}
                onChange={(next) => set(name, next)}
              />
            ) : (
              <ReadOnlyValue empty={t('accounting.company.unset')}>
                {
                  options.find((option) => option.value === savedText(name))
                    ?.label
                }
              </ReadOnlyValue>
            )
          }
        />
      );
    }
    if (name === 'defaultFinanceBook')
      return (
        <SettingRow
          key={name}
          id={name}
          controlId='company-defaultFinanceBook'
          label={label(name)}
          hint={companyHint(t, name)}
          changed={form.changed(name)}
          error={error(name)}
          control={
            !canUpdate ? (
              <ReadOnlyValue empty={t('accounting.company.unset')}>
                {financeBookName || undefined}
              </ReadOnlyValue>
            ) : (
            <CatalogPicker
              id='company-defaultFinanceBook'
              label={label(name)}
              noun={t('accounting.company.financeBookNoun')}
              source='documents/journalEntry/options/financeBook'
              invalid={error(name) !== undefined}
              value={(value(name) as string | null) || null}
              icon={BookMarked}
              tone='teal'
              clearable
              onChange={(next) => set(name, next ?? '')}
            />
            )
          }
        />
      );
    return link(name);
  };

  const separate = value('bookAdvancePaymentsInSeparatePartyAccount') === true;
  const indexItems: GroupIndexItem[] = COMPANY_GROUPS.map((group) => {
    const changed = group.rows.filter((row) => form.changed(row)).length;
    const errors = group.rows.filter((row) => error(row) !== undefined).length;
    return {
      id: `company-group-${group.id}`,
      tone: group.tone,
      icon: group.icon,
      title: t(`accounting.company.groups.${group.id}.short`),
      ...(changed ? { changed } : {}),
      ...(errors ? { errors } : {}),
    };
  });
  const rowsTotal = COMPANY_GROUPS.reduce(
    (sum, group) => sum + group.rows.length,
    0,
  );

  return (
    <AccountingSettingsPage>
      <FormFrame form={form}>
        {current ? (
          <SettingsLayout
            index={
              <GroupIndex
                groups={indexItems}
                footer={t('accounting.company.footerIndex', {
                  count: rowsTotal,
                })}
              />
            }
          >
            {COMPANY_GROUPS.map((group) => (
              <SettingsGroup
                key={group.id}
                id={`company-group-${group.id}`}
                tone={group.tone}
                icon={group.icon}
                title={groupTitle(group)}
                description={t(
                  `accounting.company.groups.${group.id}.description`,
                )}
              >
                {group.id === 'advance' ? (
                  <>
                    {rowFor('bookAdvancePaymentsInSeparatePartyAccount')}
                    {/* Off: the three rows are hidden but keep their values (depends_on of company.json). */}
                    <RevealRows
                      caption={t('accounting.company.revealAdvance')}
                      open={separate}
                    >
                      {rowFor('defaultAdvanceReceivedAccount')}
                      {rowFor('defaultAdvancePaidAccount')}
                      {rowFor('reconcileOnAdvancePaymentDate')}
                    </RevealRows>
                    {rowFor('reconciliationTakesEffectOn')}
                  </>
                ) : (
                  group.rows.map(rowFor)
                )}
              </SettingsGroup>
            ))}
          </SettingsLayout>
        ) : null}
      </FormFrame>
    </AccountingSettingsPage>
  );
}
