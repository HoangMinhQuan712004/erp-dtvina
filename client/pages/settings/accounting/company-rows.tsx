/* eslint-disable react-refresh/only-export-components -- a hook and the rows only it renders */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  BookMarked,
  Globe,
  ImageIcon,
  Loader2,
  Lock,
  Mail,
  Phone,
  ScrollText,
  Stamp,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { CatalogPicker, type CatalogOption } from '#components/catalog-picker';
import {
  ReadOnlyValue,
  SettingRow,
  SwitchSettingRow,
} from '#components/settings-form';
import { Button } from '#components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { useRoleNames, useTitle } from '../permissions/data.js';
import { LINK_KINDS } from './fields.js';
import {
  AccountPicker,
  ChoiceField,
  MoneyField,
  RoleField,
  TextInput,
  type AccountFilter,
} from './form.js';
import { LinkValue, optionText } from './link-value.js';
import { companyHint, companyLabel, keyExists } from './row-text.js';
import { createContext, useContext } from 'react';
import { asText, type useAccountingForm } from './use-form.js';
import { useHasChoices, useOptionLookup } from './use-has-choices.js';

/**
 * The rows of the company record, drawn the same wherever they stand (docs/design/thiet-lap-cong-ty.md): Công ty, Tài
 * khoản mặc định, Thiết lập kế toán, and the terms rows of Thiết lập bán hàng and mua hàng. A page gives its form (whose
 * fields of the company are saved at `accounting/company`) and asks for a row by the field's name.
 */

/**
 * Whether a row prints its one-line hint under the label. The Công ty page turns them off (docs/design/soat-phien-truoc-lam.md:
 * the label and the box say what to type, the preview says what it does); the accounting settings keep them.
 */
export const CompanyHintsContext = createContext(true);

function useHint(): (name: string) => string | undefined {
  const { t } = useTranslation();
  const on = useContext(CompanyHintsContext);
  return (name) => (on ? companyHint(t, name) : undefined);
}

type Form = ReturnType<typeof useAccountingForm>;
type Lookup = ReadonlyMap<string, CatalogOption>;

const FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;

/** The logo is read as a data URL; the server keeps at most 300 KB of image. */
const LOGO_MAX_BYTES = 300 * 1024;

/**
 * The filter of each account field, as ERPNext's `setup_queries` (company.js 292 to 342) gives it; the values are the stored
 * keys of the account's use and root. A field with no entry takes any ledger account.
 */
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
  // company.js 310 to 316: the gain and loss accounts are Income or Expense accounts.
  exchangeGainAccount: { rootType: ['income', 'expense'] },
  exchangeLossAccount: { rootType: ['income', 'expense'] },
  // Both circulars keep the unrealized difference in equity (413).
  unrealizedExchangeGainLossAccount: {
    rootType: ['equity', 'income', 'expense'],
  },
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

/**
 * The plain text rows of the company record: which are required (a red `*`, cai-dat-5-man-v2/01-cong-ty-1440.png) and which
 * carry an icon in the box. The server needs only the name; the tax code and the address are what a document prints.
 */
const TEXT_ROWS: Readonly<
  Record<string, { readonly required?: boolean; readonly icon?: LucideIcon }>
> = {
  companyName: { required: true },
  taxId: { required: true },
  address: { required: true },
  phoneNo: { icon: Phone },
  email: { icon: Mail },
  website: { icon: Globe },
};

/** Where the pickers of the company's links to the masters read their choices, and what they are called. */
const MASTER_PICKS = {
  country: {
    // Its own path, not a supplier's field: the company stays when Mua hàng is off or not granted.
    source: 'accounting/company/countries',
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
  defaultFinanceBook: {
    source: 'documents/journalEntry/options/financeBook',
    icon: BookMarked,
    tone: 'teal',
    noun: 'financeBook',
  },
} as const;

type MasterName = keyof typeof MASTER_PICKS;

const CATALOG_PATHS = {
  account: '/accounting/accounts',
  costCenter: '/accounting/cost-centers',
  paymentTermsTemplate: '/accounting/payment-terms-templates',
} as const;

/** The name of a saved record a link points at: what a reader sees, and what an edited row held before. */
export function useOptionName(source: string, id: string): string {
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
  readonly form: Form;
  readonly lookup: Lookup;
  /** The chart load just filled this row (route state from the Sơ đồ tab). */
  readonly filled: boolean;
  readonly onPicked?: (name: string, option: CatalogOption | undefined) => void;
}): ReactElement {
  const { t } = useTranslation();
  const hint = useHint();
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
      hint={hint(name)}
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
              onPicked?.(name, option);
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

/** A link to one of the masters: a country, a letter head, terms and conditions or a finance book. */
function MasterRow({
  name,
  form,
}: {
  readonly name: MasterName;
  readonly form: Form;
}): ReactElement {
  const { t } = useTranslation();
  const hint = useHint();
  const pick = MASTER_PICKS[name];
  const label = companyLabel(t, keyExists(t), name);
  const saved = asText(form.current?.[name]);
  const savedName = useOptionName(pick.source, saved);
  return (
    <SettingRow
      id={name}
      controlId={`company-${name}`}
      label={label}
      hint={hint(name)}
      changed={form.changed(name)}
      previous={savedName || (saved ? '' : t('accounting.company.unset'))}
      error={form.error(name)}
      control={
        !form.canUpdate ? (
          <ReadOnlyValue empty={t('accounting.company.unset')}>
            {savedName || undefined}
          </ReadOnlyValue>
        ) : (
          <CatalogPicker
            id={`company-${name}`}
            label={label}
            noun={
              name === 'defaultFinanceBook'
                ? t('accounting.company.financeBookNoun')
                : t(`catalogs.types.${pick.noun}`).toLocaleLowerCase()
            }
            source={pick.source}
            {...('query' in pick ? { query: pick.query } : {})}
            invalid={form.error(name) !== undefined}
            value={(form.value(name) as string | null) || null}
            icon={pick.icon}
            tone={pick.tone}
            clearable={name !== 'country'}
            onChange={(next) => form.set(name, next ?? '')}
          />
        )
      }
    />
  );
}

/** The formats a printed report can draw (server/print/letter-head.ts); WebP and SVG are refused before they are sent. */
const LOGO_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif'];

/**
 * The logo, a row of its own under the currency (owner, 2026-12-15): a 176x72 tile that shows the whole image in
 * proportion (a wide wordmark is not squeezed), says where it is used and what it may be, and takes a click or a dropped
 * file. "Thay ảnh" is the quiet secondary button, "Gỡ" a plain red text button.
 */
function LogoRow({ form }: { readonly form: Form }): ReactElement {
  const { t } = useTranslation();
  const [problem, setProblem] = useState<string>();
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  const label = companyLabel(t, keyExists(t), 'companyLogo');
  const picked = asText(form.value('companyLogo'));
  const canPick = form.canUpdate;
  const change = (file: File | undefined): void => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      setProblem(t('accounting.company.logoBadType'));
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setProblem(t('accounting.company.logoTooBig'));
      return;
    }
    setProblem(undefined);
    setReading(true);
    const reader = new FileReader();
    reader.onload = () => {
      setReading(false);
      form.set(
        'companyLogo',
        typeof reader.result === 'string' ? reader.result : '',
      );
    };
    reader.onerror = () => setReading(false);
    reader.readAsDataURL(file);
  };
  const open = (): void =>
    document.getElementById('company-companyLogo')?.click();
  const tile = picked ? (
    <img
      data-slot='company-logo'
      src={picked}
      alt={label}
      className='max-h-full max-w-full object-contain'
    />
  ) : (
    <span className='flex flex-col items-center gap-1 px-2 text-center text-12 leading-tight text-muted-foreground'>
      <ImageIcon aria-hidden className='size-5' />
      {t('accounting.company.logoDrop')}
    </span>
  );
  const frame = `relative grid h-18 w-full shrink-0 place-items-center overflow-hidden rounded-lg border p-2 sm:w-44 ${
    picked ? 'bg-muted/40' : 'border-dashed bg-muted/40'
  } ${over ? 'border-primary bg-accent' : ''}`;
  return (
    <SettingRow
      id='companyLogo'
      controlId='company-companyLogo'
      label={label}
      changed={form.changed('companyLogo')}
      previous={
        asText(form.current?.companyLogo)
          ? t('accounting.company.logoSet')
          : t('accounting.company.unset')
      }
      error={problem ?? form.error('companyLogo')}
      control={
        <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4'>
          {canPick ? (
            <>
              <input
                id='company-companyLogo'
                type='file'
                accept='image/png,image/jpeg,image/gif'
                className='sr-only'
                tabIndex={-1}
                onChange={(event) => {
                  change(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              <button
                type='button'
                data-slot='company-logo-tile'
                aria-label={t(
                  picked
                    ? 'accounting.company.logoChange'
                    : 'accounting.company.logoPick',
                )}
                className={`${frame} cursor-pointer outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50`}
                onClick={open}
                onDragOver={(event) => {
                  event.preventDefault();
                  setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setOver(false);
                  change(event.dataTransfer.files?.[0]);
                }}
              >
                {tile}
                {reading ? (
                  <span
                    role='status'
                    aria-label={t('accounting.company.logoReading')}
                    className='absolute inset-0 grid place-items-center bg-background/70'
                  >
                    <Loader2
                      aria-hidden
                      className='size-5 animate-spin text-muted-foreground'
                    />
                  </span>
                ) : null}
              </button>
            </>
          ) : (
            <div className={frame}>{tile}</div>
          )}
          <div className='flex min-w-0 flex-col gap-2'>
            <p className='text-13 leading-snug text-foreground'>
              {t('accounting.company.logoUse')}
            </p>
            <p className='text-12 leading-snug text-muted-foreground'>
              {companyHint(t, 'companyLogo')}
            </p>
            {canPick ? (
              <div className='flex flex-wrap items-center gap-2'>
                <Button
                  type='button'
                  variant='outline'
                  className='pointer-coarse:min-h-11'
                  onClick={open}
                >
                  <Upload aria-hidden className='size-4' />
                  {t(
                    picked
                      ? 'accounting.company.logoChange'
                      : 'accounting.company.logoPick',
                  )}
                </Button>
                {picked ? (
                  <Button
                    type='button'
                    variant='ghost'
                    className='text-destructive hover:text-destructive pointer-coarse:min-h-11'
                    onClick={() => {
                      setProblem(undefined);
                      form.set('companyLogo', '');
                    }}
                  >
                    {t('accounting.company.logoRemove')}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      }
    />
  );
}

/** "Budget Detail": the role that may go over a budget set to Stop (a Link to Role in company.json). */
function BudgetRoleRow({ form }: { readonly form: Form }): ReactElement {
  const { t } = useTranslation();
  const hint = useHint();
  const name = 'exceptionBudgetApproverRole';
  const label = companyLabel(t, keyExists(t), name);
  const roles = useRoleNames().data?.data;
  const title = useTitle();
  const saved = asText(form.current?.[name]);
  const found = roles?.find((role) => role.key === saved);
  const savedName = found ? title(found.title, found.key) : saved;
  return (
    <SettingRow
      id={name}
      controlId={`company-${name}`}
      label={label}
      hint={hint(name)}
      changed={form.changed(name)}
      previous={savedName || t('accounting.company.unset')}
      error={form.error(name)}
      control={
        form.canUpdate ? (
          <RoleField
            id={`company-${name}`}
            label={label}
            value={asText(form.value(name))}
            onChange={(next) => form.set(name, next)}
          />
        ) : (
          <ReadOnlyValue empty={t('accounting.company.unset')}>
            {savedName || undefined}
          </ReadOnlyValue>
        )
      }
    />
  );
}

/**
 * The renderer of the company's rows for one page. `fields` are the ones the page shows, so the accounts and cost centres
 * they hold are named in one read of each kind.
 */
export function useCompanyRows(
  form: Form,
  {
    fields,
    filled = [],
    onPicked,
    hints = true,
  }: {
    /** `false` leaves the one-line hint out of every row (the Công ty page). */
    readonly hints?: boolean;
    readonly fields: readonly string[];
    readonly filled?: readonly string[];
    readonly onPicked?: (
      name: string,
      option: CatalogOption | undefined,
    ) => void;
  },
): (name: string) => ReactElement {
  const { t, i18n } = useTranslation();
  const ctxHint = useHint();
  const hint = hints ? ctxHint : () => undefined;
  const exists = keyExists(t);
  const { current, canUpdate } = form;

  // The saved records, to name what a row held before it was edited and to show them to a reader.
  const idsOf = (kind: string): string[] =>
    fields.flatMap((name) => {
      const id = current?.[name];
      return LINK_KINDS[name] === kind && typeof id === 'string' && id
        ? [id]
        : [];
    });
  const accounts = useOptionLookup('account', idsOf('account'));
  const centers = useOptionLookup('costCenter', idsOf('costCenter'));
  const templates = useOptionLookup(
    'paymentTermsTemplate',
    idsOf('paymentTermsTemplate'),
  );

  const label = (name: string) => companyLabel(t, exists, name);
  const unset = () => t('accounting.company.unset');
  const savedText = (name: string): string => asText(current?.[name]);

  return (name: string): ReactElement => {
    if (name in MASTER_PICKS)
      return <MasterRow key={name} name={name as MasterName} form={form} />;
    if (name === 'companyLogo') return <LogoRow key={name} form={form} />;
    if (name === 'exceptionBudgetApproverRole')
      return <BudgetRoleRow key={name} form={form} />;
    if (name in TEXT_ROWS) {
      const { required, icon: Icon } = TEXT_ROWS[name];
      const placeholder = exists(`accounting.company.placeholders.${name}`)
        ? t(`accounting.company.placeholders.${name}`)
        : undefined;
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={`company-${name}`}
          label={label(name)}
          required={required === true}
          hint={hint(name)}
          changed={form.changed(name)}
          previous={savedText(name) || unset()}
          error={form.error(name)}
          control={
            canUpdate ? (
              <div className='relative'>
                {Icon ? (
                  <Icon
                    aria-hidden
                    className='pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground'
                  />
                ) : null}
                <TextInput
                  id={`company-${name}`}
                  value={asText(form.value(name))}
                  invalid={form.error(name) !== undefined}
                  {...(placeholder ? { placeholder } : {})}
                  {...(Icon ? { className: 'pl-8' } : {})}
                  onChange={(next) => form.set(name, next)}
                />
              </div>
            ) : (
              <ReadOnlyValue empty={unset()}>
                {savedText(name) || undefined}
              </ReadOnlyValue>
            )
          }
        />
      );
    }
    if (name === 'vatMethod') {
      const items = (['deduction', 'direct'] as const).map((value) => ({
        value,
        label: t(`homeSetup.form.vatOptions.${value}`),
      }));
      const textOf = (value: string) =>
        items.find((item) => item.value === value)?.label;
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={`company-${name}`}
          label={label(name)}
          hint={hint(name)}
          changed={form.changed(name)}
          previous={textOf(savedText(name)) ?? unset()}
          error={form.error(name)}
          control={
            canUpdate ? (
              <Select
                value={asText(form.value(name)) || 'deduction'}
                items={items}
                onValueChange={(next) => {
                  if (next) form.set(name, String(next));
                }}
              >
                <SelectTrigger
                  id={`company-${name}`}
                  className='w-full pointer-coarse:min-h-11'
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <ReadOnlyValue empty={unset()}>
                {textOf(savedText(name))}
              </ReadOnlyValue>
            )
          }
        />
      );
    }
    if (name === 'defaultCurrency')
      return (
        <SettingRow
          key={name}
          id={name}
          label={label(name)}
          // The reason the currency cannot be changed is said under the box on every page that shows it.
          hint={companyHint(t, name)}
          control={
            <span
              data-slot='currency-value'
              className='flex min-h-8 items-center gap-2 rounded-(--radius-control) border border-input bg-card px-2.5 text-sm pointer-coarse:min-h-11'
            >
              <span className='min-w-0 flex-1 truncate'>
                {savedText('defaultCurrency') || t('accounting.company.unit')},{' '}
                {t('accounting.company.currencyName')}
              </span>
              <Lock aria-hidden className='size-3.5 text-muted-foreground' />
            </span>
          }
        />
      );
    if (name === 'creditLimit') {
      const raw = savedText(name);
      const shown = raw
        ? `${Number(raw).toLocaleString(i18n.language)} ${t('accounting.company.unit')}`
        : undefined;
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={`company-${name}`}
          label={label(name)}
          hint={hint(name)}
          changed={form.changed(name)}
          previous={shown ?? unset()}
          error={form.error(name)}
          control={
            canUpdate ? (
              <MoneyField
                id={`company-${name}`}
                label={label(name)}
                value={asText(form.value(name))}
                invalid={form.error(name) !== undefined}
                onChange={(next) => form.set(name, next)}
              />
            ) : (
              <ReadOnlyValue empty={unset()}>{shown}</ReadOnlyValue>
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
          hint={hint(name)}
          checked={form.value(name) === true}
          readOnly={!canUpdate}
          changed={form.changed(name)}
          previous={
            current?.[name] === true
              ? t('settingsForm.yes')
              : t('settingsForm.no')
          }
          error={form.error(name)}
          onChange={(next) => form.set(name, next)}
        />
      );
    if (name === 'autoErrFrequency') {
      const options = FREQUENCIES.map((option) => ({
        value: option,
        label: t(`accounting.company.frequency.${option}`),
      }));
      const was = options.find(
        (option) => option.value === savedText(name),
      )?.label;
      return (
        <SettingRow
          key={name}
          id={name}
          controlId={`company-${name}`}
          label={label(name)}
          hint={hint(name)}
          changed={form.changed(name)}
          previous={was ?? unset()}
          error={form.error(name)}
          control={
            canUpdate ? (
              <ChoiceField
                id={`company-${name}`}
                label={label(name)}
                value={asText(form.value(name))}
                options={options}
                onChange={(next) => form.set(name, next)}
              />
            ) : (
              <ReadOnlyValue empty={unset()}>{was}</ReadOnlyValue>
            )
          }
        />
      );
    }
    return (
      <LinkRow
        key={name}
        name={name}
        form={form}
        lookup={
          LINK_KINDS[name] === 'account'
            ? accounts
            : LINK_KINDS[name] === 'costCenter'
              ? centers
              : templates
        }
        filled={filled.includes(name)}
        {...(onPicked ? { onPicked } : {})}
      />
    );
  };
}
