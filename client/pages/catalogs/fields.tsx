import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';

import { DatePicker } from '#components/date-picker';
import { cn } from 'cn';

import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { DocFold } from '#components/document-form';
import { CatalogFold } from './catalog-fold.js';
import {
  FieldError,
  FieldHint,
  FIELD_GRID,
  FIELD_SPAN as SPAN_CLASS,
  FormField,
} from '#components/overlay';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Input } from '#components/ui/input';
import { Switch } from '#components/ui/switch';
import { TouchSwitch } from '#components/touch-switch';
import { Textarea } from '#components/ui/textarea';
import { useErpSettings, useHideCode } from '#hooks/use-erp-settings';
import { useLatest } from '#hooks/use-latest';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { recordPath } from '#components/record-page/model';

import {
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
  type CatalogConfig,
  type CatalogKey,
} from './config.js';
import { holds, unitOf } from './conditions.js';
import {
  fieldShown,
  formatAmount,
  formFields,
  isBlankLine,
  type CatalogDraft,
} from './form-model.js';
import {
  ChoiceField,
  DaysInput,
  PercentInput,
  UnitInput,
  YesNoField,
} from './inputs.js';
import { yesNoOf } from './choice-rules.js';
import { isSwitch, readingOrder, spanOf } from './field-layout.js';
import { ACCOUNT_TYPE_HEADINGS, ACCOUNT_TYPE_ROOTS } from './account-types.js';
import { DocCurrencyProvider } from '../../hooks/doc-currency.js';
import { useMoneyUnit } from '../../hooks/use-money-unit.js';
import { CurrencyField } from './currency-field.js';
import { ImageField } from './image-field.js';
import { ChoiceCombobox, type ChoiceGroup } from './choice-combobox.js';
import { DynamicLinkPicker, DynamicLinkText } from './dynamic-link.js';
import { LinkPicker } from './link-picker.js';
import { useCatalogLinks } from './links.js';
import { MoneyInput } from './money-input.js';
import { catalogModule, type CatalogPlace } from './modules.js';
import { capitalized, fieldId, useCatalogNoun } from './noun.js';
import { CATALOG_PARTS } from './parts.js';
import { useInheritedHints } from './inherited.js';
import { RoleField } from '../settings/accounting/form.js';
import { PersonCell } from '../accounting/assets/people.js';
import { afterSet } from './form-derive.js';
import { SourceField, SourceText } from './source-field.js';

export { ChoiceField, DaysInput, PercentInput, YesNoField };

export interface CatalogFieldsProps {
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly description: DocumentTypeDescription;
  readonly draft: CatalogDraft;
  /** Left out, the record reads only: labels over values. */
  readonly onChange?: (draft: CatalogDraft) => void;
  /** Translated problems by field path; a node may hold a link, as a taken code does. */
  readonly problems?: Readonly<Record<string, ReactNode>>;
  /** The names of the records the saved values point to. */
  readonly refs?: CatalogRefs;
  /** `create` offers an empty code; `edit` keeps the code as given. */
  readonly mode: 'create' | 'edit';
  /** Distinguishes the ids of two forms of one page. */
  readonly idPrefix: string;
  /** The field focused when the form appears. */
  readonly autoFocus?: string;
  /** The record being edited: a tree catalog's parent picker leaves it and what lies below it out. */
  readonly recordId?: string;
  /** Catalog-link fields shown as fixed text, such as the parent of a child added from a row's menu. */
  readonly locked?: readonly string[];
  /** A line under a field in the place of its hint (a posting date inside a closed period says so), by field name. */
  readonly notes?: Readonly<Record<string, ReactNode>>;
  /** Extra query of a catalog picker's options, by field name (a payment's account fields narrow to types of account). */
  readonly pickQuery?: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >;
}

/** The shared field grid with tighter rows: a customer's edit page has to stay near one screen (design table, "Làm lại 4"). */
const CATALOG_GRID = cn(FIELD_GRID, 'gap-y-3');

/**
 * A catalog record's fields in the configured groups (docs/design/catalogs.md, "Ngăn bản ghi"), shared by the record's
 * "Thông tin" tab and the add form. Pairs share a row from 30rem of the form's own width.
 */
export function CatalogFields({
  place,
  config,
  description,
  draft,
  onChange,
  problems = {},
  refs,
  mode,
  idPrefix,
  autoFocus,
  recordId,
  locked,
  notes,
  pickQuery,
}: CatalogFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
  const outerUnit = useMoneyUnit();
  // A catalog whose amounts are in a currency of its own (a subscription plan's cost) names that currency, not the company's.
  const ownCurrency = config.amountCurrency ? draft.values[config.amountCurrency] : undefined;
  const unit = ownCurrency || outerUnit;
  const accountLine = useAccountLine(
    config.key === 'account' ? draft.values.parentAccount : undefined,
  );
  const noun = useCatalogNoun();
  const links = useCatalogLinks(place.module);
  const search = usePageSearch();
  const byName = new Map(
    formFields(description).map((field) => [field.name, field]),
  );
  const Lines = CATALOG_PARTS[config.key]?.Lines;
  const inherited = useInheritedHints(config, draft.values);
  // A field shown while a switch is on starts over when the switch is turned off (`showWhen`).
  const shown = (name: string): boolean =>
    fieldShown(config, name, draft.values);
  // The value an empty cell will take is said once, under the cell the cursor is in; the cell itself only says "Mặc định".
  const [focused, setFocused] = useState<string>();
  // A record that exists shows its code above its name, not as a box that cannot be changed; only a new one has the box.
  const hideCode = useHideCode(config);
  const stock = useErpSettings('stock');
  const codeShown =
    byName.has('code') && shown('code') && mode === 'create' && !hideCode;
  const api = useApiClient();
  const latest = useLatest(draft);
  /**
   * `voucher_type` of a journal entry template (journal_entry_template.js): another kind of entry clears the account rows, and a
   * bank or cash entry starts with the company's default account of that kind. Rows the person typed are kept: ERPNext clears
   * them silently, here only the rows nobody typed (none, or the default row an earlier choice added) are replaced.
   */
  const startTemplateRows = (
    base: CatalogDraft,
    voucherType: string,
  ): CatalogDraft => {
    const rows = base.lines.accounts ?? [];
    const untouched = rows.every(
      (row) => row.key.startsWith('default-') || isBlankLine(row),
    );
    if (!untouched) return base;
    const kind =
      voucherType === 'bankEntry'
        ? 'bank'
        : voucherType === 'cashEntry'
          ? 'cash'
          : undefined;
    if (kind)
      void api
        .request<{ data: { account: string | null } }>({
          path: 'accounting/journalEntryTemplates/defaultAccount',
          query: { accountType: kind },
        })
        .then(({ data }) => {
          const now = latest();
          if (data.account && now.values.voucherType === voucherType)
            onChange?.({
              ...now,
              lines: {
                ...now.lines,
                accounts: [
                  { key: 'default-account', values: { account: data.account } },
                ],
              },
            });
        })
        .catch(() => undefined);
    return { ...base, lines: { ...base.lines, accounts: [] } };
  };
  const set = (name: string, value: string, extra?: { title?: string }) => {
    const next = { ...draft.values, [name]: value };
    // The party names a record of the type chosen beside it: another type starts it over.
    for (const dependent of byName.values())
      if (dependent.dynamicLink?.typeField === name) next[dependent.name] = '';
    if (value !== 'true')
      for (const [dependent, master] of Object.entries(config.showWhen ?? {}))
        if (master === name) next[dependent] = '';
    const after = afterSet(config, { ...draft, values: next }, name, {
      creating: mode === 'create',
      title: extra?.title ? t(extra.title) : undefined,
    });
    onChange?.(
      config.key === 'journalEntryTemplate' && name === 'voucherType'
        ? startTemplateRows(after, value)
        : after,
    );
  };

  const read = (field: DescribedField): ReactNode => {
    const value = draft.values[field.name] ?? '';
    if (field.type === 'boolean')
      return t(
        value === 'true' ? 'dataTable.filter.yes' : 'dataTable.filter.no',
      );
    if (field.type === 'choice' && isSwitch(field, config))
      return t(
        value === 'yes' ? 'dataTable.filter.yes' : 'dataTable.filter.no',
      );
    if (!value)
      return (
        <span className='text-muted-foreground'>
          {inherited.texts[field.name] ?? t('catalogs.common.unset')}
        </span>
      );
    const sourceMode = config.sourceFields?.[field.name];
    if (sourceMode) return <SourceText mode={sourceMode} value={value} />;
    if (field.dynamicLink)
      return (
        <DynamicLinkText
          type={config.key}
          field={field.name}
          target={draft.values[field.dynamicLink.typeField] ?? ''}
          value={value}
        />
      );
    // A person (ERPNext's Link to User: the account manager): read as the name, never the id.
    if (field.ref === 'user')
      return (
        <PersonCell
          source={`documents/${config.key}/options/${field.name}`}
          id={fieldId(idPrefix, field.name)}
          label={t(field.title)}
          value={value}
        />
      );
    if (field.type === 'catalog' && field.catalog) {
      const known = refs?.[field.catalog]?.[value];
      if (!known) return value;
      const path = links.recordPath(field.catalog, value);
      const text = known.name;
      return (
        <span className='inline-flex min-w-0 flex-wrap items-center gap-2'>
          {path ? (
            <RecordLink
              to={{ pathname: path, search }}
              className='pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center'
            >
              {text}
            </RecordLink>
          ) : (
            text
          )}
          {!known.active ? (
            <StatusBadge tone='neutral' size='sm'>
              {t('catalogs.common.inactive')}
            </StatusBadge>
          ) : null}
        </span>
      );
    }
    if (field.type === 'choice') {
      const option = field.options?.find((item) => item.value === value);
      return option ? t(option.title) : value;
    }
    if (field.type === 'date' && /^\d{4}-\d{2}-\d{2}/u.test(value))
      return (
        <span className='tabular-nums'>
          {new Intl.DateTimeFormat(i18n.language, {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            timeZone: 'UTC',
          }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`))}
        </span>
      );
    if (config.money?.includes(field.name))
      return (
        <span className='tabular-nums'>
          {formatAmount(value, i18n.language)} {unit}
        </span>
      );
    // A rate (an exchange rate): the language's grouping, no unit.
    if (config.rates?.includes(field.name))
      return (
        <span className='tabular-nums'>{formatAmount(value, i18n.language)}</span>
      );
    if (config.days?.includes(field.name))
      return t('catalogs.common.dayCount', { count: Number(value) });
    if (config.percent?.includes(field.name))
      return (
        <span className='tabular-nums'>
          {formatAmount(value, i18n.language)}%
        </span>
      );
    return <span className='whitespace-pre-wrap'>{value}</span>;
  };

  /** Whether a field is asked for: by its type, or by the other values of the record (`mandatory`, `expected`). */
  const isNeeded = (name: string): boolean =>
    Boolean(byName.get(name)?.required) ||
    holds(config.mandatory?.[name], { values: draft.values }) ||
    holds(config.expected?.[name], { values: draft.values });

  /** Whether a reading has anything to say about a field: a value, and for a switch only when it is on. */
  const viewValue = (field: DescribedField, value: string): boolean => {
    if (!value) return false;
    if (!isSwitch(field, config)) return true;
    const yes = yesNoOf(
      (field.options ?? []).map((option) => ({
        value: option.value,
        label: option.title,
      })),
    );
    return value === (yes?.on ?? (field.type === 'choice' ? 'yes' : 'true'));
  };

  const control = (name: string): ReactNode => {
    const field = byName.get(name);
    if (!field || !shown(name)) return null;
    if (mode !== 'create' && config.createOnly?.includes(name)) return null;
    const label = t(field.title);
    const id = fieldId(idPrefix, name);
    const value = draft.values[name] ?? '';
    const error = problems[name];
    const code = name === 'code';
    // Item Code naming (Stock Settings, `item_naming_by`): the code is typed and required (`item.py:185-186`).
    const typedCode = code && config.key === 'item' && stock?.itemNamingBy === 'code';
    const needed = isNeeded(name) || (mode === 'create' && typedCode);
    const lockedByRule =
      holds(config.readOnlyWhen?.[name], { values: draft.values }) ||
      (mode === 'edit' && Boolean(config.lockedOnEdit?.includes(name)));
    const span = spanOf(field, config, codeShown);
    if (!onChange) {
      // Reading shows only what the record has: no "Chưa đặt", and a switch that is off says nothing (docs/design/
      // accounting-ui.md, "Làm lại 4", luật "ô trống không hiện ở chế độ xem").
      if (!viewValue(field, value)) return null;
      return (
        <dl
          key={name}
          data-field={name}
          className={cn('flex min-w-0 flex-col', SPAN_CLASS[span])}
        >
          <dt className='text-[13px] leading-5 text-muted-foreground'>
            {label}
          </dt>
          <dd className='min-w-0 text-sm leading-6 break-words'>
            {read(field)}
          </dd>
        </dl>
      );
    }
    const retired =
      field.type === 'catalog' &&
      field.catalog &&
      value &&
      refs?.[field.catalog]?.[value]?.active === false;
    const hint = code
      ? mode === 'create'
        ? typedCode
          ? t('catalogs.common.codeTyped')
          : t('catalogs.common.codeHint', { noun: noun(config.key) })
        : t('catalogs.common.codeLocked')
      : retired && field.catalog
        ? t('catalogs.picker.retired', {
            noun: noun(field.catalog),
            Noun: capitalized(noun(field.catalog)),
          })
        : name === 'parentAccount'
          ? accountLine
          : (focused === name && !value ? inherited.texts[name] : undefined) ??
            (config.fieldHints?.[name] ? t(config.fieldHints[name]) : undefined);
    const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
    const shared = {
      id,
      value,
      invalid: Boolean(error),
      describedBy,
      autoFocus: autoFocus === name,
      onChange: (next: string) => set(name, next),
    };
    let input: ReactNode;
    const sourceMode = config.sourceFields?.[name];
    if (sourceMode) {
      input = (
        <SourceField
          mode={sourceMode}
          id={id}
          label={label}
          value={value}
          invalid={Boolean(error)}
          describedBy={describedBy}
          disabled={lockedByRule}
          clearable={!needed}
          onChange={(next, title) => set(name, next, { title })}
        />
      );
    } else if (field.dynamicLink) {
      const target = draft.values[field.dynamicLink.typeField] ?? '';
      input = (
        <DynamicLinkPicker
          id={id}
          label={label}
          type={config.key}
          field={name}
          target={target}
          value={value}
          invalid={Boolean(error)}
          describedBy={describedBy}
          onChange={(next) => set(name, next)}
        />
      );
    } else if (
      field.type === 'catalog' &&
      field.catalog &&
      locked?.includes(name)
    ) {
      input = (
        <LockedRecord
          id={id}
          label={label}
          source={`documents/${config.key}/options/${name}`}
          value={value}
          describedBy={describedBy}
        />
      );
    } else if (field.type === 'catalog' && field.catalog) {
      const target = field.catalog as CatalogKey;
      input = (
        <LinkPicker
          target={target}
          id={id}
          label={label}
          noun={noun(target)}
          source={`documents/${config.key}/options/${name}`}
          noCreate={field.catalog === config.key}
          // A tree's own parent field: not the record itself, nor anything below it (customer_group.js).
          query={
            recordId && field.catalog === config.key
              ? { exclude: recordId }
              : pickQuery?.[name]
          }
          // An empty cell says what it will take ("Công ty: 511"), short enough to read in the cell itself.
          emptyText={inherited.texts[name]}
          value={value || null}
          selected={value ? refs?.[target]?.[value] : undefined}
          onChange={(next) => set(name, next ?? '')}
          icon={CATALOG_ICONS[target]}
          tone={catalogModule(CATALOG_SUBSYSTEM[target]).tone}
          clearable={!needed}
          invalid={Boolean(error)}
          describedBy={describedBy}
        />
      );
    } else if (field.ref === 'user')
      input = (
        <PersonCell
          source={`documents/${config.key}/options/${name}`}
          id={id}
          label={label}
          value={value}
          invalid={Boolean(error)}
          onChange={(next) => set(name, next)}
        />
      );
    else if (field.type === 'boolean')
      input = (
        <YesNoField
          id={id}
          label={label}
          value={value}
          describedBy={describedBy}
          disabled={lockedByRule}
          onChange={shared.onChange}
        />
      );
    else if (field.type === 'choice' && config.switches?.includes(name))
      input = (
        <TouchSwitch
          id={id}
          ariaLabel={label}
          describedBy={describedBy}
          disabled={lockedByRule}
          checked={value === 'yes'}
          onCheckedChange={(next) => set(name, next ? 'yes' : 'no')}
          label={t(
            value === 'yes' ? 'dataTable.filter.yes' : 'dataTable.filter.no',
          )}
        />
      );
    else if (config.currencyFields?.includes(name))
      input = (
        <CurrencyField
          id={id}
          label={label}
          value={value}
          invalid={Boolean(error)}
          describedBy={describedBy}
          disabled={lockedByRule}
          clearable={!needed}
          onChange={shared.onChange}
        />
      );
    else if (config.roleFields?.includes(name))
      input = (
        <RoleField
          id={id}
          label={label}
          value={value}
          disabled={lockedByRule}
          onChange={shared.onChange}
        />
      );
    else if (field.type === 'choice' && config.searchChoices?.includes(name))
      input = (
        <ChoiceCombobox
          id={id}
          label={label}
          value={value}
          groups={accountTypeGroups(field.options ?? [], t)}
          // One word for one thing: the box names the field as its label does ("Loại tài khoản").
          placeholder={t('catalogs.tree.choosePlaceholder', {
            field: label.toLocaleLowerCase(),
          })}
          searchLabel={t('catalogs.tree.chooseSearch', {
            field: label.toLocaleLowerCase(),
          })}
          clearLabel={t('catalogs.tree.chooseClear', { field: label })}
          empty={(query) =>
            query
              ? t('catalogs.tree.chooseNone', {
                  q: query,
                  field: label.toLocaleLowerCase(),
                })
              : t('catalogs.tree.chooseEmpty', {
                  field: label.toLocaleLowerCase(),
                })
          }
          invalid={Boolean(error)}
          describedBy={describedBy}
          clearable={!needed}
          disabled={lockedByRule}
          onChange={shared.onChange}
        />
      );
    else if (field.type === 'choice')
      input = (
        <ChoiceField
          id={id}
          label={label}
          value={value}
          options={(field.options ?? []).map((option) => ({
            value: option.value,
            label: t(option.title),
          }))}
          invalid={Boolean(error)}
          describedBy={describedBy}
          disabled={lockedByRule}
          clearable={!needed}
          onChange={shared.onChange}
        />
      );
    else if (field.type === 'date')
      input = (
        <DatePicker
          id={id}
          label={label}
          value={value}
          disabled={lockedByRule}
          clearable={!needed}
          onChange={shared.onChange}
        />
      );
    else if (config.units?.[name])
      input = (
        <UnitInput
          {...shared}
          readOnly={lockedByRule}
          unit={unitOf(config.units[name], draft.values)}
        />
      );
    else if (config.money?.includes(name))
      input = (
        <DocCurrencyProvider currency={ownCurrency}>
          <MoneyInput {...shared} />
        </DocCurrencyProvider>
      );
    else if (config.days?.includes(name)) input = <DaysInput {...shared} />;
    else if (config.percent?.includes(name))
      input = <PercentInput {...shared} />;
    else if (config.imageFields?.includes(name))
      input = (
        <ImageField
          id={id}
          label={label}
          value={value}
          describedBy={describedBy}
          disabled={lockedByRule}
          onChange={shared.onChange}
        />
      );
    else if (field.type === 'text')
      input = (
        <Textarea
          id={id}
          rows={config.textareas?.[name]?.rows ?? 1}
          // The box grows with its text (`field-sizing`), so `rows` alone does not give a long text its room: its height is set.
          style={
            (config.textareas?.[name]?.rows ?? 1) > 1
              ? { minHeight: `${(config.textareas?.[name]?.rows ?? 1) * 1.5 + 0.75}rem` }
              : undefined
          }
          className={cn(
            'min-h-9 pointer-coarse:min-h-11',
            config.textareas?.[name]?.code && 'font-mono text-xs',
          )}
          maxLength={field.maxLength}
          autoFocus={shared.autoFocus}
          aria-invalid={shared.invalid || undefined}
          aria-describedby={describedBy}
          value={value}
          onChange={(event) => set(name, event.target.value)}
        />
      );
    else
      input = (
        <Input
          id={id}
          type={name === 'email' ? 'email' : name === 'phone' ? 'tel' : 'text'}
          autoComplete='off'
          maxLength={field.maxLength}
          autoFocus={shared.autoFocus}
          readOnly={code && mode === 'edit'}
          placeholder={
            code && mode === 'create' && !typedCode
              ? t('catalogForm.create.codeAuto')
              : undefined
          }
          aria-invalid={shared.invalid || undefined}
          aria-describedby={describedBy}
          className={cn(
            'pointer-coarse:h-11',
            code && 'tabular-nums',
            code && mode === 'edit' && 'bg-muted/60 text-muted-foreground',
          )}
          value={value}
          onChange={(event) => set(name, event.target.value)}
        />
      );
    const message = error ? (
      <FieldError id={`${id}-error`}>{error}</FieldError>
    ) : (notes?.[name] ?? hint) ? (
      <FieldHint id={`${id}-hint`}>{notes?.[name] ?? hint}</FieldHint>
    ) : null;
    if (isSwitch(field, config)) {
      const yesNo = yesNoOf(
        (field.options ?? []).map((option) => ({
          value: option.value,
          label: option.title,
        })),
      );
      const choice = field.type === 'choice';
      const on = yesNo ? yesNo.on : choice ? 'yes' : 'true';
      const off = yesNo ? yesNo.off : choice ? 'no' : 'false';
      // A switch is one cell of the grid: its label beside it, in a box as tall as a text box (no "Có" or "Không": the switch
      // says it).
      return (
        <div
          key={name}
          data-field={name}
          className={cn('flex min-w-0 flex-col gap-1.5', SPAN_CLASS[span])}
        >
          <label
            htmlFor={id}
            data-slot='switch-cell'
            className={cn(
              'flex min-h-8 cursor-pointer items-center justify-between gap-3 rounded-lg border border-input px-2.5 text-[13px] leading-5 pointer-coarse:min-h-11',
              lockedByRule && 'cursor-default opacity-60',
              Boolean(error) && 'border-destructive',
            )}
          >
            <span className='min-w-0 break-words'>{label}</span>
            <Switch
              id={id}
              aria-label={label}
              aria-describedby={describedBy}
              checked={value === on}
              disabled={lockedByRule}
              onCheckedChange={(next) => set(name, next ? on : off)}
              className='shrink-0 pointer-coarse:after:-inset-y-[13px]'
            />
          </label>
          {message}
        </div>
      );
    }
    return (
      <FormField
        key={name}
        id={id}
        fieldName={name}
        label={label}
        span={span}
        required={needed && !code}
        markOptional={false}
        hint={notes?.[name] ?? hint}
        error={error}
      >
        <div
          className='min-w-0'
          onFocusCapture={() => setFocused(name)}
          onBlurCapture={() => setFocused(undefined)}
        >
          {input}
        </div>
      </FormField>
    );
  };

  /** The fields of a group that are on the form now, in reading order. */
  const namesOf = (group: CatalogConfig['form'][number]): string[] =>
    [...readingOrder(group.rows.flat())].filter(
      (name) =>
        byName.has(name) && shown(name) && !(name === 'code' && !codeShown),
    );

  /** What a field says as one short piece of the closed fold's summary; nothing when it is empty. */
  const piece = (name: string): string => {
    const field = byName.get(name);
    const value = draft.values[name] ?? '';
    if (!field || !value) return '';
    if (isSwitch(field, config)) {
      const yes = yesNoOf(
        (field.options ?? []).map((option) => ({
          value: option.value,
          label: option.title,
        })),
      );
      return value === (yes?.on ?? (field.type === 'choice' ? 'yes' : 'true'))
        ? t(field.title)
        : '';
    }
    // A person's name needs a read of its own: the summary of a fold leaves it out.
    if (field.ref === 'user') return '';
    if (field.type === 'catalog' && field.catalog) {
      const known = refs?.[field.catalog]?.[value];
      return known
        ? known.number
          ? `${known.number} ${known.name}`
          : known.name
        : '';
    }
    if (field.type === 'choice') {
      const option = field.options?.find((item) => item.value === value);
      return option ? t(option.title) : value;
    }
    if (config.money?.includes(name))
      return `${formatAmount(value, i18n.language)} ${unit}`;
    if (config.percent?.includes(name))
      return `${formatAmount(value, i18n.language)}%`;
    if (config.rates?.includes(name)) return formatAmount(value, i18n.language);
    if (field.type === 'date')
      return value.slice(0, 10).split('-').reverse().join('/');
    return value.length > 40 ? `${value.slice(0, 40)}…` : value;
  };

  /** "Doanh thu 511, Chi phí 6417" : up to three filled fields and "+N" for the rest. */
  const summaryOf = (names: readonly string[]): string => {
    const filled = names.map(piece).filter(Boolean);
    if (!filled.length) return t('catalogForm.foldNone');
    const rest = filled.length - 3;
    return `${filled.slice(0, 3).join(', ')}${rest > 0 ? ` +${rest}` : ''}`;
  };

  const fieldProblem = (name: string): boolean => Boolean(problems[name]);

  // Open groups run together in one four-part grid; a fold (docs/design/accounting-ui.md, "Làm lại 4") closes its fields
  // behind a title and a line of what they hold. Config order is kept, so a fold sits where its group does.
  const blocks: ReactNode[] = [];
  let run: ReactNode[] = [];
  const flush = (key: string) => {
    if (run.length)
      blocks.push(
        <div
          key={`grid-${key}`}
          data-slot='catalog-grid'
          className={CATALOG_GRID}
        >
          {run}
        </div>,
      );
    run = [];
  };
  config.form.forEach((group, at) => {
    const names = namesOf(group);
    if (!names.length) return;
    if (!group.fold || !group.title) {
      run.push(...names.map(control).filter((node) => node !== null));
      return;
    }
    flush(String(at));
    const missing = names.some(
      (name) => !(draft.values[name] ?? '') && isNeeded(name),
    );
    const filledAny = names.some((name) => {
      const field = byName.get(name);
      return field ? viewValue(field, draft.values[name] ?? '') : false;
    });
    const failed = names.some(fieldProblem);
    const content = <div className={CATALOG_GRID}>{names.map(control)}</div>;
    // Reading: the fields with nothing are not drawn, and one line says how many took the default instead.
    const leftEmpty = names.filter((name) => {
      const field = byName.get(name);
      return field && !viewValue(field, draft.values[name] ?? '');
    }).length;
    blocks.push(
      !onChange ? (
        <DocFold
          key={`fold-${at}`}
          view
          empty={!filledAny}
          title={t(group.title)}
        >
          {content}
          {leftEmpty && config.inherits ? (
            <p
              data-slot='catalog-view-defaults'
              className='text-[12.5px] text-muted-foreground'
            >
              {t('catalogForm.view.defaults', { count: leftEmpty })}
            </p>
          ) : null}
        </DocFold>
      ) : (
        <CatalogFold
          key={`fold-${at}`}
          title={t(group.title)}
          summary={summaryOf(names)}
          openAtStart={missing || failed}
          forceOpen={failed}
        >
          {content}
        </CatalogFold>
      ),
    );
  });
  flush('end');

  return (
    <div
      data-slot='catalog-fields'
      className='@container/overlay flex min-w-0 flex-col gap-3'
    >
      {blocks}
      {Lines
        ? description.lines.map((line) => (
            <Lines
              key={line.key}
              place={place}
              line={line}
              rows={draft.lines[line.key] ?? []}
              onChange={
                onChange
                  ? (rows) =>
                      onChange({
                        ...draft,
                        lines: { ...draft.lines, [line.key]: rows },
                      })
                  : undefined
              }
              problems={Object.fromEntries(
                Object.entries(problems).flatMap(([path, node]) =>
                  path.startsWith(`lines.${line.key}.`) &&
                  typeof node === 'string'
                    ? [[path, node]]
                    : [],
                ),
              )}
              refs={refs}
              rules={config.lineRules?.[line.key]}
              parent={draft.values}
              hints={inherited.forLines}
            />
          ))
        : null}
    </div>
  );
}

/** The uses of an account under the headings of the five root types, then the rest; an empty heading is left out. */
function accountTypeGroups(
  options: readonly { readonly value: string; readonly title: string }[],
  t: (key: string) => string,
): ChoiceGroup[] {
  return ACCOUNT_TYPE_HEADINGS.flatMap((heading) => {
    const items = options
      .filter(
        (option) => (ACCOUNT_TYPE_ROOTS[option.value] ?? 'other') === heading,
      )
      .map((option) => ({ value: option.value, label: t(option.title) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
    return items.length
      ? [
          {
            value: heading,
            label: t(
              heading === 'other'
                ? 'catalogs.tree.otherUses'
                : `catalogs.options.rootType.${heading}`,
            ),
            items,
          },
        ]
      : [];
  });
}

/** A new account's root and report type follow its parent: "Thuộc gốc Tài sản, lên Bảng cân đối kế toán". */
function useAccountLine(parent: string | undefined): string | undefined {
  const { t } = useTranslation();
  const path = recordPath('account', parent ?? '');
  const read = useListData<{ data: Record<string, unknown> }>(path, {
    active: Boolean(parent),
  });
  if (!parent || read.path !== path) return undefined;
  const record = read.data?.data;
  const root = typeof record?.rootType === 'string' ? record.rootType : '';
  const report =
    typeof record?.reportType === 'string' ? record.reportType : '';
  return root && report
    ? t('catalogs.tree.accountLine', {
        root: t(`catalogs.options.rootType.${root}`),
        report: t(`catalogs.options.reportType.${report}`),
      })
    : undefined;
}

/** A record the form may not change, named: the parent of a child added from a row's menu. */
function LockedRecord({
  id,
  label,
  source,
  value,
  describedBy,
}: {
  readonly id: string;
  readonly label: string;
  readonly source: string;
  readonly value: string;
  readonly describedBy?: string;
}): ReactElement {
  const path = `${source}?ids=${encodeURIComponent(value)}`;
  const read = useListData<{
    data: { id: string; name: string; number?: string | null }[];
  }>(path, { active: Boolean(value) });
  const found = read.path === path ? read.data?.data[0] : undefined;
  const text = found
    ? found.number
      ? `${found.number} ${found.name}`
      : found.name
    : '…';
  return (
    <div
      id={id}
      role='textbox'
      aria-readonly
      aria-label={label}
      aria-describedby={describedBy}
      data-slot='locked-record'
      title={text}
      className='flex min-h-9 items-center rounded-lg border border-input bg-muted/60 px-2.5 text-sm text-muted-foreground pointer-coarse:min-h-11'
    >
      <span className='min-w-0 truncate'>{text}</span>
    </div>
  );
}
