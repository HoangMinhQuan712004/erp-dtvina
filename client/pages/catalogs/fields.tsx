import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { DatePicker } from '#components/date-picker';
import { cn } from 'cn';

import type {
  CatalogRefs,
  DescribedField,
  DocumentTypeDescription,
} from '#components/document-list';
import { FormField, FormSection } from '#components/overlay';
import { RecordLink } from '#components/record-link';
import { StatusBadge } from '#components/status-badge';
import { Input } from '#components/ui/input';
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
import { holds, unitOf } from './conditions.js';
import {
  fieldShown,
  formatAmount,
  formFields,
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
import { ACCOUNT_TYPE_HEADINGS, ACCOUNT_TYPE_ROOTS } from './account-types.js';
import { ChoiceCombobox, type ChoiceGroup } from './choice-combobox.js';
import { LinkPicker } from './link-picker.js';
import { useCatalogLinks } from './links.js';
import { MoneyInput } from './money-input.js';
import { catalogModule, type CatalogPlace } from './modules.js';
import { capitalized, fieldId, useCatalogNoun } from './noun.js';
import { CATALOG_PARTS } from './parts.js';
import { useInheritedHints } from './inherited.js';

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
  const inherited = useInheritedHints(config, draft.values);
  // A field shown while a switch is on starts over when the switch is turned off (`showWhen`).
  const shown = (name: string): boolean =>
    fieldShown(config, name, draft.values);
  const set = (name: string, value: string) => {
    const next = { ...draft.values, [name]: value };
    // The party names a record of the type chosen beside it: another type starts it over.
    for (const dependent of byName.values())
      if (dependent.dynamicLink?.typeField === name) next[dependent.name] = '';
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
          {inherited.texts[field.name] ?? t('catalogs.common.unset')}
        </span>
      );
    if (field.dynamicLink)
      return (
        <DynamicLinkText
          type={config.key}
          field={field.name}
          target={draft.values[field.dynamicLink.typeField] ?? ''}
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
    const needed =
      Boolean(field.required) ||
      holds(config.mandatory?.[name], { values: draft.values });
    const lockedByRule =
      holds(config.readOnlyWhen?.[name], { values: draft.values }) ||
      (mode === 'edit' && Boolean(config.lockedOnEdit?.includes(name)));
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
    if (field.dynamicLink) {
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
              : undefined
          }
          emptyText={inherited.texts[name]}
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
          disabled={lockedByRule}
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
              : !needed &&
                field.type !== 'boolean' &&
                !(
                  field.type === 'choice' &&
                  yesNoOf(
                    (field.options ?? []).map((option) => ({
                      value: option.value,
                      label: option.title,
                    })),
                  )
                )
          }
          hint={hint}
          error={error}
        >
          {input}
        </FormField>
      </div>
    );
  };

  // A group of one field whose title only repeats that field's label has no title.
  const groupTitle = (
    group: CatalogConfig['form'][number],
  ): string | undefined => {
    if (!group.title) return undefined;
    const names = group.rows
      .flat()
      .filter((name) => byName.has(name) && shown(name));
    const only = names.length === 1 ? byName.get(names[0]) : undefined;
    const title = t(group.title);
    return only &&
      t(only.title).trim().toLocaleLowerCase() ===
        title.trim().toLocaleLowerCase()
      ? undefined
      : title;
  };

  return (
    <div
      data-slot='catalog-fields'
      className='@container/overlay flex min-w-0 flex-col gap-5 [&>section+section]:border-t [&>section+section]:pt-5'
    >
      {config.form.map((group) => (
        <FormSection
          key={group.rows.flat().join('.')}
          title={groupTitle(group)}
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

/**
 * The party of a bank account: a record of the catalog the type beside it names (a dynamic link). The choices come from
 * `GET /documents/:type/options/:field/linked?target=`; before a type is chosen there is nothing to pick.
 */
function DynamicLinkPicker({
  id,
  label,
  type,
  field,
  target,
  value,
  invalid,
  describedBy,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly type: CatalogKey;
  readonly field: string;
  readonly target: string;
  readonly value: string;
  readonly invalid: boolean;
  readonly describedBy?: string;
  readonly onChange: (value: string) => void;
}): ReactElement {
  const noun = useCatalogNoun();
  const catalog = target as CatalogKey;
  return (
    <LinkPicker
      // A new type is a new list: the picker forgets the record it knew.
      key={target}
      target={catalog}
      id={id}
      label={label}
      noun={target ? noun(catalog) : label.toLocaleLowerCase()}
      source={`documents/${type}/options/${field}/linked`}
      query={{ target }}
      noCreate
      disabled={!target}
      value={value || null}
      onChange={(next) => onChange(next ?? '')}
      icon={CATALOG_ICONS[catalog] ?? CATALOG_ICONS.customer}
      tone={
        catalogModule(CATALOG_SUBSYSTEM[catalog] ?? CATALOG_SUBSYSTEM.customer)
          .tone
      }
      clearable
      invalid={invalid}
      describedBy={describedBy}
    />
  );
}

/** The party of a saved bank account, by name: a link to the customer or the supplier when the viewer may open one. */
function DynamicLinkText({
  type,
  field,
  target,
  value,
}: {
  readonly type: CatalogKey;
  readonly field: string;
  readonly target: string;
  readonly value: string;
}): ReactElement {
  const links = useCatalogLinks('accounting');
  const search = usePageSearch();
  const path = `documents/${type}/options/${field}/linked?target=${encodeURIComponent(target)}&ids=${encodeURIComponent(value)}`;
  const read = useListData<{ data: { id: string; name: string }[] }>(path, {
    active: Boolean(target && value),
  });
  const found = read.path === path ? read.data?.data[0] : undefined;
  const to = links.recordPath(target, value);
  const text = found?.name ?? '…';
  return to ? (
    <RecordLink to={{ pathname: to, search }}>{text}</RecordLink>
  ) : (
    <span>{text}</span>
  );
}
