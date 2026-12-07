import { FileText } from 'lucide-react';
import type { ReactElement } from 'react';

import { CatalogPicker } from '#components/catalog-picker';
import { RecordLink } from '#components/record-link';
import { useListData } from '#hooks/use-list-data';
import { usePageSearch } from '#hooks/use-page-search';

import { CATALOG_ICONS, CATALOG_SUBSYSTEM, type CatalogKey } from './config.js';
import { LinkPicker } from './link-picker.js';
import { useCatalogLinks } from './links.js';
import { catalogModule } from './modules.js';
import { useCatalogNoun } from './noun.js';

/**
 * The party of a bank account or of a journal entry line: a record of the catalog the type beside it names (a dynamic
 * link). The choices come from `GET /documents/:type/options/:field/linked?target=`; before a type is chosen there is
 * nothing to pick. `field` is `<line>.<field>` for a field of a line table.
 */
export function DynamicLinkPicker({
  id,
  label,
  type,
  field,
  target,
  value,
  invalid,
  describedBy,
  onChange,
  bare,
  triggerClassName,
  clamp,
}: {
  readonly id: string;
  readonly label: string;
  /** The document type or catalog that holds the field. */
  readonly type: string;
  readonly field: string;
  readonly target: string;
  readonly value: string;
  readonly invalid: boolean;
  readonly describedBy?: string;
  readonly onChange: (value: string) => void;
  /** A cell of a line table: no frame until hovered. */
  readonly bare?: boolean;
  readonly triggerClassName?: string;
  /** The closed box shows at most this many lines of the name (the rest is the tooltip): 1 in a band above the tabs (rule 22). */
  readonly clamp?: 1 | 2 | 3;
}): ReactElement {
  const noun = useCatalogNoun();
  const catalog = target as CatalogKey;
  // A document is not a catalog (an auto repeat's source is a journal entry or a payment entry): it is chosen among the
  // vouchers of that type, as the repost tool does.
  if (target && !(catalog in CATALOG_SUBSYSTEM))
    return (
      <CatalogPicker
        key={target}
        id={id}
        label={label}
        noun={label.toLocaleLowerCase()}
        source='accounting/repost/voucherChoices'
        query={{ type: target }}
        value={value || null}
        onChange={(next) => onChange(next ?? '')}
        icon={FileText}
        tone={catalogModule('accounting').tone}
        clearable
        invalid={invalid}
        describedBy={describedBy}
        bare={bare}
        triggerClassName={triggerClassName}
        {...(clamp ? { clamp } : {})}
      />
    );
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
      bare={bare}
      triggerClassName={triggerClassName}
      {...(clamp ? { clamp } : {})}
    />
  );
}

/** The party of a saved record, by name: a link to the customer or the supplier when the viewer may open one. */
export function DynamicLinkText({
  type,
  field,
  target,
  value,
}: {
  readonly type: string;
  readonly field: string;
  readonly target: string;
  readonly value: string;
}): ReactElement {
  const links = useCatalogLinks('accounting');
  const search = usePageSearch();
  const isDocument = Boolean(target) && !(target in CATALOG_SUBSYSTEM);
  const path = isDocument
    ? `documents/${target}/records/${encodeURIComponent(value)}`
    : `documents/${type}/options/${field}/linked?target=${encodeURIComponent(target)}&ids=${encodeURIComponent(value)}`;
  const read = useListData<{
    data: { id: string; name: string }[] | { number?: string };
  }>(path, { active: Boolean(target && value) });
  const body = read.path === path ? read.data?.data : undefined;
  const found = isDocument
    ? body && !Array.isArray(body) && body.number
      ? { name: body.number }
      : undefined
    : Array.isArray(body)
      ? body[0]
      : undefined;
  const to = links.recordPath(target, value);
  const text = found?.name ?? '…';
  return to ? (
    <RecordLink to={{ pathname: to, search }}>{text}</RecordLink>
  ) : (
    <span>{text}</span>
  );
}
