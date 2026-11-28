import { createElement, Fragment, type ReactNode } from 'react';

import type { CatalogRefs, DescribedField } from '#components/document-list';

/** What a field reads as in a view, as text: a link by its name (account numbers first), a choice by its label. */
export function readValue(
  field: DescribedField | undefined,
  value: string,
  refs: CatalogRefs | undefined,
  t: (key: string, options?: Record<string, unknown>) => string,
): ReactNode {
  if (!value) return '';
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
  if (field?.type === 'choice') {
    const option = field.options?.find((item) => item.value === value);
    return option ? t(option.title) : value;
  }
  return value;
}
