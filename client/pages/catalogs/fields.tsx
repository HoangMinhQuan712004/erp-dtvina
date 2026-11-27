import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { SegmentedFilter } from '#components/list-detail/tab-parts';
import { FormField, FormSection } from '#components/overlay';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Input } from '#components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { TouchSwitch } from '#components/touch-switch';
import { Textarea } from '#components/ui/textarea';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';
import { recordPath } from '#components/record-page/model';

import {
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
  type CatalogConfig,
  type CatalogKey,
} from './config.js';
import { formatAmount, formFields, type CatalogDraft } from './form-model.js';
import { ACCOUNT_TYPE_HEADINGS, ACCOUNT_TYPE_ROOTS } from './account-types.js';
import { ChoiceCombobox, type ChoiceGroup } from './choice-combobox.js';
import { LinkPicker } from './link-picker.js';
import { useCatalogLinks } from './links.js';
import { MoneyInput, type ControlProps } from './money-input.js';
import { catalogModule, type CatalogPlace } from './modules.js';
import { capitalized, fieldId, useCatalogNoun } from './noun.js';
import { CATALOG_PARTS } from './parts.js';

/** A whole number of days. */
export function DaysInput({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  autoFocus,
}: ControlProps): ReactElement {
  const { t } = useTranslation();
  return (
    <InputGroup className='pointer-coarse:h-11'>
      <InputGroupInput
        id={id}
        autoFocus={autoFocus}
        inputMode='numeric'
        autoComplete='off'
        className='text-right tabular-nums'
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <InputGroupAddon align='inline-end' className='font-normal'>
        {t('catalogs.common.days')}
      </InputGroupAddon>
    </InputGroup>
  );
}

/**
 * A percentage: typed with a comma or a point, kept as "12.5", shown in the language's own way once the person leaves it.
 */
export function PercentInput({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  autoFocus,
}: ControlProps): ReactElement {
  const { i18n } = useTranslation();
  const [typed, setTyped] = useState<string>();
  const shown = formatAmount(value, i18n.language);
  return (
    <InputGroup className='pointer-coarse:h-11'>
      <InputGroupInput
        id={id}
        autoFocus={autoFocus}
        inputMode='decimal'
        autoComplete='off'
        className='text-right tabular-nums'
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={typed ?? shown}
        onFocus={() => setTyped(shown)}
        onBlur={() => setTyped(undefined)}
        onChange={(event) => {
          setTyped(event.target.value);
          onChange(event.target.value.replace(/\s/gu, '').replace(',', '.'));
        }}
      />
      <InputGroupAddon align='inline-end' className='font-normal'>
        %
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A yes/no switch with its answer written beside it; the value is the text "true" or "false". */
export function YesNoField({
  id,
  label,
  value,
  onChange,
  describedBy,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly describedBy?: string;
}): ReactElement {
  const { t } = useTranslation();
  const on = value === 'true';
  return (
    <TouchSwitch
      id={id}
      ariaLabel={label}
      describedBy={describedBy}
      checked={on}
      onCheckedChange={(next) => onChange(next ? 'true' : 'false')}
      label={t(on ? 'dataTable.filter.yes' : 'dataTable.filter.no')}
    />
  );
}

/** A fixed choice: joined buttons for up to three values, a select beyond. */
export function ChoiceField({
  id,
  label,
  value,
  options,
  onChange,
  invalid,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly onChange: (value: string) => void;
  readonly invalid?: boolean;
}): ReactElement {
  if (options.length <= 3)
    return (
      <div
        id={id}
        data-slot='choice-field'
        data-invalid={invalid || undefined}
        className='flex min-w-0 max-sm:[&_[data-slot=toggle-group-item]]:flex-1 max-sm:[&_[data-slot=toggle-group]]:w-full pointer-coarse:[&_[data-slot=toggle-group-item]]:min-h-11'
      >
        <SegmentedFilter
          label={label}
          value={value}
          options={options}
          onChange={onChange}
        />
      </div>
    );
  return (
    <Select
      value={value || null}
      items={options}
      onValueChange={(next) => onChange(String(next ?? ''))}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        className='w-full pointer-coarse:min-h-11'
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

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
}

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
}: CatalogFieldsProps): ReactElement {
  const { t, i18n } = useTranslation();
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
  // A field shown while a switch is on starts over when the switch is turned off (`showWhen`).
  const shown = (name: string): boolean => {
    const master = config.showWhen?.[name];
    return !master || draft.values[master] === 'true';
  };
  const set = (name: string, value: string) => {
    const next = { ...draft.values, [name]: value };
    if (value !== 'true')
      for (const [dependent, master] of Object.entries(config.showWhen ?? {}))
        if (master === name) next[dependent] = '';
    onChange?.({ ...draft, values: next });
  };

  const read = (field: DescribedField): ReactNode => {
    const value = draft.values[field.name] ?? '';
    if (field.type === 'boolean')
      return t(
        value === 'true' ? 'dataTable.filter.yes' : 'dataTable.filter.no',
      );
    if (!value)
      return (
        <span className='text-muted-foreground'>
          {t('catalogs.common.unset')}
        </span>
      );
    if (field.type === 'catalog' && field.catalog) {
      const known = refs?.[field.catalog]?.[value];
      if (!known) return value;
      const path = links.recordPath(field.catalog, value);
      const text = known.name;
      return (
        <span className='inline-flex min-w-0 flex-wrap items-center gap-2'>
          {path ? (
            <RecordLink to={{ pathname: path, search }}>{text}</RecordLink>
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
    if (config.money?.includes(field.name))
      return (
        <span className='tabular-nums'>
          {formatAmount(value, i18n.language)} {t('catalogs.common.currency')}
        </span>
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

  const control = (name: string): ReactNode => {
    const field = byName.get(name);
    if (!field || !shown(name)) return null;
    const label = t(field.title);
    const id = fieldId(idPrefix, name);
    const value = draft.values[name] ?? '';
    const error = problems[name];
    const code = name === 'code';
    if (!onChange)
      return (
        <dl key={name} data-field={name} className='flex min-w-0 flex-col'>
          <dt className='text-[13px] leading-5 text-muted-foreground'>
            {label}
          </dt>
          <dd className='min-w-0 text-sm leading-6 break-words'>
            {read(field)}
          </dd>
        </dl>
      );
    const retired =
      field.type === 'catalog' &&
      field.catalog &&
      value &&
      refs?.[field.catalog]?.[value]?.active === false;
    const hint = code
      ? mode === 'create'
        ? t('catalogs.common.codeHint', { noun: noun(config.key) })
        : t('catalogs.common.codeLocked')
      : retired && field.catalog
        ? t('catalogs.picker.retired', {
            noun: noun(field.catalog),
            Noun: capitalized(noun(field.catalog)),
          })
        : name === 'parentAccount'
          ? accountLine
          : undefined;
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
    if (field.type === 'catalog' && field.catalog && locked?.includes(name)) {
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
              : undefined
          }
          value={value || null}
          selected={value ? refs?.[target]?.[value] : undefined}
          onChange={(next) => set(name, next ?? '')}
          icon={CATALOG_ICONS[target]}
          tone={catalogModule(CATALOG_SUBSYSTEM[target]).tone}
          clearable={!field.required}
          invalid={Boolean(error)}
          describedBy={describedBy}
        />
      );
    } else if (field.type === 'boolean')
      input = (
        <YesNoField
          id={id}
          label={label}
          value={value}
          describedBy={describedBy}
          onChange={shared.onChange}
        />
      );
    else if (field.type === 'choice' && config.switches?.includes(name))
      input = (
        <TouchSwitch
          id={id}
          ariaLabel={label}
          describedBy={describedBy}
          checked={value === 'yes'}
          onCheckedChange={(next) => set(name, next ? 'yes' : 'no')}
          label={t(
            value === 'yes' ? 'dataTable.filter.yes' : 'dataTable.filter.no',
          )}
        />
      );
    else if (field.type === 'choice' && config.searchChoices?.includes(name))
      input = (
        <ChoiceCombobox
          id={id}
          label={label}
          value={value}
          groups={accountTypeGroups(field.options ?? [], t)}
          placeholder={t('catalogs.tree.choosePlaceholder')}
          searchLabel={t('catalogs.tree.chooseSearch')}
          clearLabel={t('catalogs.tree.chooseClear', { field: label })}
          empty={(query) =>
            query
              ? t('catalogs.tree.chooseNone', { q: query })
              : t('catalogs.tree.chooseEmpty')
          }
          invalid={Boolean(error)}
          describedBy={describedBy}
          clearable={!field.required}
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
          onChange={shared.onChange}
        />
      );
    else if (config.money?.includes(name)) input = <MoneyInput {...shared} />;
    else if (config.days?.includes(name)) input = <DaysInput {...shared} />;
    else if (config.percent?.includes(name))
      input = <PercentInput {...shared} />;
    else if (field.type === 'text')
      input = (
        <Textarea
          id={id}
          rows={2}
          className='min-h-14'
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
            code && mode === 'create'
              ? t('catalogs.common.codePlaceholder')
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
    return (
      <div key={name} data-field={name} className='min-w-0'>
        <FormField
          id={id}
          label={label}
          optional={
            code
              ? mode === 'create'
              : !field.required && field.type !== 'boolean'
          }
          hint={hint}
          error={error}
        >
          {input}
        </FormField>
      </div>
    );
  };

  return (
    <div
      data-slot='catalog-fields'
      className='@container/overlay flex min-w-0 flex-col gap-5 [&>section+section]:border-t [&>section+section]:pt-5'
    >
      {config.form.map((group) => (
        <FormSection
          key={group.rows.flat().join('.')}
          title={group.title ? t(group.title) : undefined}
        >
          {group.rows.map((row) =>
            typeof row === 'string' ? (
              control(row)
            ) : (
              <div
                key={row.join('.')}
                className='grid items-start gap-4 @[30rem]/overlay:grid-cols-2'
              >
                {row.map(control)}
              </div>
            ),
          )}
        </FormSection>
      ))}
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
      .filter((option) => (ACCOUNT_TYPE_ROOTS[option.value] ?? 'other') === heading)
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
  const report = typeof record?.reportType === 'string' ? record.reportType : '';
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
