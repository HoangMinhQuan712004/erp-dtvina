/* eslint-disable react-refresh/only-export-components -- the cell, the head and the side of an attribute page are read together by parts.ts */
import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import { useContext, type ReactElement } from 'react';
import { Link } from 'react-router';

import { ReadRow } from './side-groups.js';
import { RecordPageContext } from '#components/record-page/context';
import type { RecordSummaryItem } from '#components/record-page/context';
import type { RecordPageBundle } from '#components/record-page/model';
import { StatusBadge } from '#components/status-badge';
import { useListData } from '#hooks/use-list-data';

import type { LineDraft } from '../../catalogs/form-model.js';
import type { CatalogHead } from '../../catalogs/parts.js';
import { HeadFact } from '../head-fact.js';
import { GRID_SCOPES } from './use-variant-grid.js';

const ITEM_PATH = '/stock/items';

interface Usage {
  readonly templates: readonly { readonly id: string; readonly name: string }[];
  readonly variants: number;
  readonly values: Readonly<Record<string, number>>;
}

/** What uses an attribute (`GET stock/variants/attributes/:id/usage`): the templates, the variants and the variants of each value. */
function useAttributeUsage(id: string): Usage | undefined {
  return useListData<{ data: Usage }>(
    `stock/variants/attributes/${encodeURIComponent(id)}/usage`,
    { active: id !== '', scopes: [...GRID_SCOPES] },
  ).data?.data;
}

/** The cell "Biến thể dùng" of a value's line: how many variants carry this value (nothing before the line is saved). */
export function ValueUsage({ row }: { readonly row: LineDraft }): ReactElement {
  // The form of a new attribute has no record page yet: no variant carries any value of it, so the cell stays empty
  // (`useRecordPage()` throws outside a page, which took the whole form down when a value line was added).
  const page = useContext(RecordPageContext);
  const usage = useAttributeUsage(page ? String(page.bundle.record.id) : '');
  const value = row.values.attributeValue ?? '';
  return <span>{value ? (usage?.values[value] ?? 0) : ''}</span>;
}

/** The head of an attribute (mock bien-the.html "tt"): its status and the facts "Giá trị 3, Dùng ở 1 mẫu, 6 biến thể". */
export function useAttributeHead(bundle: RecordPageBundle | undefined): CatalogHead {
  const { t } = useTranslation();
  const id = bundle ? String(bundle.record.id) : '';
  const usage = useAttributeUsage(id);
  const held = (bundle?.record.lines ?? {}) as Record<string, readonly unknown[] | undefined>;
  const rows = held.values ?? [];
  const badge = bundle ? (
    <StatusBadge tone='success' size='sm'>
      {t('stockUi.item.inUse')}
    </StatusBadge>
  ) : undefined;
  return {
    badge,
    purpose: bundle ? (
      <span className='flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm'>
        <HeadFact label={t('k57.attribute.facts.values')}>
          {bundle.record.numericValues === true
            ? t('k57.attribute.numeric')
            : rows.length}
        </HeadFact>
        {usage ? (
          <HeadFact label={t('k57.attribute.facts.usedIn')}>
            {t('k57.attribute.facts.usedInValue', {
              templates: usage.templates.length,
              variants: usage.variants,
            })}
          </HeadFact>
        ) : null}
      </span>
    ) : undefined,
  };
}

/** The side of an attribute: the kind of value (locked once used) and the templates that use it. */
export function useAttributeSummary(
  bundle: RecordPageBundle | undefined,
): readonly RecordSummaryItem[] {
  const { t } = useTranslation();
  const usage = useAttributeUsage(bundle ? String(bundle.record.id) : '');
  if (!bundle) return [];
  const numeric = bundle.record.numericValues === true;
  const used = (usage?.templates.length ?? 0) > 0;
  return [
    {
      label: t('k57.attribute.side.kind'),
      section: true,
      value: (
        <div className='flex flex-col gap-1.5'>
          <ReadRow label={t('k57.attribute.side.numeric')}>
            <span className='inline-flex items-center gap-1.5'>
              {used ? (
                <Lock aria-hidden className='size-3.5 text-muted-foreground' />
              ) : null}
              {numeric ? t('k57.attribute.side.yes') : t('k57.attribute.side.no')}
            </span>
          </ReadRow>
          {used ? (
            <p className='text-12 leading-5 text-muted-foreground'>
              {t('k57.attribute.side.lockedNote')}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      label: t('k57.attribute.side.usedIn'),
      section: true,
      value: (
        <div className='flex flex-col gap-1.5'>
          {(usage?.templates ?? []).map((template) => (
            <ReadRow key={template.id} label={t('k57.attribute.side.template')}>
              <Link
                to={`${ITEM_PATH}/${template.id}`}
                className='font-medium text-primary hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
              >
                {template.name}
              </Link>
            </ReadRow>
          ))}
          <ReadRow label={t('k57.attribute.side.variants')}>
            <span className='tabular-nums'>{usage?.variants ?? 0}</span>
          </ReadRow>
        </div>
      ),
    },
  ];
}
