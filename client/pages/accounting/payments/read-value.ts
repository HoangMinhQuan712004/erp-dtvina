import { createElement, Fragment, type ReactNode } from 'react';

import type { CatalogRefs, DescribedField } from '#components/document-list';

import { dayText } from '#lib/day-text';

/**
 * What a field reads as in a view, as text: a link by its name (account numbers first), a choice by its label, a switch as
 * "Có" when it is on and as nothing when it is off. A view never prints a raw `true` or `false` (components.md, "Không
 * bao giờ hiện giá trị logic thô"): a switch that is off carries no information, so its row is left out by the caller.
 */
export function readValue(
  field: DescribedField | undefined,
  value: string,
  refs: CatalogRefs | undefined,
  t: (key: string, options?: Record<string, unknown>) => string,
): ReactNode {
  if (!value) return '';
  if (field?.type === 'boolean' || value === 'true' || value === 'false')
    return isOn(value) ? t('dataTable.filter.yes') : '';
  if (field?.type === 'catalog' && field.catalog) {
    const known = refs?.[field.catalog]?.[value];
    if (!known) return '';
    return known.number
      ? createElement(
          Fragment,
          null,
          createElement(
            'b',
            { className: 'font-semibold tabular-nums' },
            known.number,
          ),
          ` ${known.name}`,
        )
      : known.name;
  }
  if (field?.type === 'date') return dayText(value);
  if (field?.type === 'choice') {
    const option = field.options?.find((item) => item.value === value);
    return option ? t(option.title) : value;
  }
  return value;
}

/** Whether a stored switch value is on (`true`, `yes`, `1`); anything else, including `false`, is off. */
export function isOn(value: string | boolean | undefined): boolean {
  return value === true || value === 'true' || value === 'yes' || value === '1';
}
