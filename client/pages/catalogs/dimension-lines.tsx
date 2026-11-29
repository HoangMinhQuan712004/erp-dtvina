import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Layers, ListChecks } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';

import { holds } from './conditions.js';
import {
  CATALOG_ICONS,
  CATALOG_SUBSYSTEM,
  type CatalogKey,
} from './config.js';
import { LinesEditor, type LinesSpec } from './lines-editor.js';
import { catalogModule } from './modules.js';
import type { CatalogLinesProps } from './parts.js';

/**
 * The line tables of the accounting dimension and of its filter (accounting_dimension.json, accounting_dimension_filter.json).
 * The values of a dimension (its default, the values a filter allows) are records of the catalog the dimension names, which is
 * a field of the record the table belongs to, not of the line: the cell is drawn here (`LinesSpec.custom`) with the catalog
 * read from the parent, as ERPNext's Dynamic Link reads `reference_document`.
 */

type Owner = 'accountingDimension' | 'accountingDimensionFilter';

/** A catalog's icon and tone for a picker whose catalog is known only at run time. */
function lookOf(type: string): {
  readonly icon: (typeof CATALOG_ICONS)[CatalogKey];
  readonly tone: ReturnType<typeof catalogModule>['tone'];
} {
  const key = type as CatalogKey;
  const subsystem = CATALOG_SUBSYSTEM[key] ?? 'accounting';
  return { icon: CATALOG_ICONS[key] ?? Layers, tone: catalogModule(subsystem).tone };
}

/** A value of the dimension's catalog: a picker over `accounting/dimensions/sources/:type/options`. */
function ValuePicker({
  owner,
  type,
  id,
  label,
  value,
  invalid,
  describedBy,
  disabled,
  bare,
  onChange,
}: {
  readonly owner: Owner;
  readonly type: string;
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly invalid: boolean;
  readonly describedBy?: string;
  readonly disabled: boolean;
  readonly bare: boolean;
  readonly onChange: (next: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const look = lookOf(type);
  return (
    <CatalogPicker
      // A new catalog is a new list.
      key={type}
      id={id}
      label={label}
      noun={label.toLocaleLowerCase()}
      source={`accounting/dimensions/sources/${encodeURIComponent(type)}/options`}
      query={{ forType: owner }}
      value={value || null}
      onChange={(next) => onChange(next ?? '')}
      icon={look.icon}
      tone={look.tone}
      clearable
      disabled={disabled || !type}
      invalid={invalid}
      describedBy={describedBy}
      bare={bare}
      emptyText={type ? undefined : t('accounting.dimension.source.needDimension')}
    />
  );
}

/** A saved value as the record's name (one request per distinct value; the id while it loads). */
function ValueText({
  owner,
  type,
  value,
}: {
  readonly owner: Owner;
  readonly type: string;
  readonly value: string;
}): ReactElement {
  const api = useApiClient();
  const [name, setName] = useState<string>();
  useEffect(() => {
    let live = true;
    if (!type || !value) return undefined;
    void api
      .request<{ data: { id: string; code: string; name: string }[] }>({
        path: `accounting/dimensions/sources/${encodeURIComponent(type)}/options`,
        query: { forType: owner, ids: value },
      })
      .then((response) => {
        const found = response.data.find((item) => item.id === value);
        if (live) setName(found ? `${found.code} ${found.name}` : value);
      })
      .catch(() => live && setName(value));
    return () => {
      live = false;
    };
  }, [api, owner, type, value]);
  return <span className='min-w-0 break-words'>{name ?? value}</span>;
}

const DEFAULTS_SPEC: Omit<LinesSpec, 'custom'> = {
  // One company: the one row is a group of fields, not a table (accounting_dimension_detail has a row per company).
  tableFrom: 0,
  single: true,
  fold: true,
  emptyIcon: Layers,
  cells: [
    { fields: ['defaultDimension'], span: 2 },
    { fields: ['mandatoryForBs'], span: 2 },
    { fields: ['mandatoryForPl'], span: 2 },
    { fields: ['automaticallyPostBalancingAccountingEntry'], span: 2 },
    { fields: ['offsettingAccount'], span: 2 },
  ],
};

const FILTER_ACCOUNTS_SPEC: LinesSpec = {
  tableFrom: 560,
  emptyIcon: ListChecks,
  quickRemove: true,
  cells: [
    { fields: ['account'], width: 'minmax(0,1fr)', need: 14, main: true },
    { fields: ['isMandatory'], width: '8rem', need: 8, main: true },
  ],
};

const FILTER_VALUES_SPEC: Omit<LinesSpec, 'custom'> = {
  tableFrom: 560,
  emptyIcon: Layers,
  quickRemove: true,
  cells: [
    { fields: ['dimensionValue'], width: 'minmax(0,1fr)', need: 14, main: true },
  ],
};

/** `CATALOG_PARTS.accountingDimension.Lines`: the defaults of the dimension. */
export function DimensionDefaultsLines(props: CatalogLinesProps): ReactElement {
  const type = props.parent?.documentType ?? '';
  const spec = useMemo<LinesSpec>(
    () => ({
      ...DEFAULTS_SPEC,
      custom: {
        defaultDimension: {
          control: (context) => (
            <ValuePicker
              owner='accountingDimension'
              type={type}
              id={context.id}
              label={context.label}
              value={context.value}
              invalid={context.invalid}
              describedBy={context.describedBy}
              disabled={context.disabled}
              bare={context.bare}
              onChange={context.onChange}
            />
          ),
          text: (value) => (
            <ValueText owner='accountingDimension' type={type} value={value} />
          ),
        },
      },
    }),
    [type],
  );
  return <LinesEditor {...props} spec={spec} catalog='accountingDimension' />;
}

/** `CATALOG_PARTS.accountingDimensionFilter.Lines`: the accounts and the values of the filter. */
export function DimensionFilterLines(props: CatalogLinesProps): ReactElement | null {
  const type = props.parent?.accountingDimension ?? '';
  const spec = useMemo<LinesSpec>(
    () => ({
      ...FILTER_VALUES_SPEC,
      custom: {
        dimensionValue: {
          control: (context) => (
            <ValuePicker
              owner='accountingDimensionFilter'
              type={type}
              id={context.id}
              label={context.label}
              value={context.value}
              invalid={context.invalid}
              describedBy={context.describedBy}
              disabled={context.disabled}
              bare={context.bare}
              onChange={context.onChange}
            />
          ),
          text: (value) => (
            <ValueText
              owner='accountingDimensionFilter'
              type={type}
              value={value}
            />
          ),
        },
      },
    }),
    [type],
  );
  if (props.line.key === 'accounts')
    return (
      <LinesEditor
        {...props}
        spec={FILTER_ACCOUNTS_SPEC}
        catalog='accountingDimensionFilter'
      />
    );
  // `depends_on: eval:doc.accounting_dimension && doc.apply_restriction_on_values`: the table is there only then.
  const shown = holds(
    [{ field: 'accountingDimension', filled: true }],
    { values: props.parent ?? {} },
  ) &&
    holds([{ field: 'applyRestrictionOnValues', filled: true }], {
      values: props.parent ?? {},
    });
  if (!shown) return null;
  return (
    <LinesEditor {...props} spec={spec} catalog='accountingDimensionFilter' />
  );
}
