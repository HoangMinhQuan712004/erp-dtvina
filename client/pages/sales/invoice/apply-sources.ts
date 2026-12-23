import { useApiClient } from '@nocobase/app-client';

import { useFeatureOff } from '#lib/features';

import type { CatalogDraft } from '../../catalogs/form-model.js';
import {
  textOf,
  withSources,
  type SourceDocument,
} from './source-lines.js';

export interface ApplySources {
  readonly draft: () => CatalogDraft;
  /** Takes the draft as it is, without filling anything from the catalogs (the source's price stands). */
  readonly commit: (draft: CatalogDraft) => void;
  /** Takes the draft and fills what follows from the change (the tax rows of a template). */
  readonly change: (draft: CatalogDraft) => void;
}

export function useApplySources({ draft, commit, change }: ApplySources) {
  const api = useApiClient();
  // A project of short forms takes what the customer paid ahead for an order by itself, when the invoice is saved.
  const shortEntry = useFeatureOff('fullEntry');
  return async (picked: readonly SourceDocument[], customerId: string) => {
    const { data } = await api.request<{ data: Record<string, unknown> }>({
      path: `documents/customer/records/${encodeURIComponent(customerId)}`,
    });
    const next = withSources(
      draft(),
      {
        customer: customerId,
        customerName: textOf(data.name),
        taxId: textOf(data.taxId),
        paymentTermsTemplate: textOf(data.paymentTerms),
        taxCategory: textOf(data.taxCategory),
      },
      picked,
    );
    commit(
      shortEntry && next.lines.items?.some((row) => row.values.salesOrder)
        ? {
            ...next,
            values: { ...next.values, allocateAdvancesAutomatically: 'true' },
          }
        : next,
    );
    const template = textOf(picked[0]?.taxesAndCharges);
    if (template && template !== draft().values.taxesAndCharges)
      change({
        ...draft(),
        values: { ...draft().values, taxesAndCharges: template },
      });
  };
}
