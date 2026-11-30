import { useResolvedPath } from 'react-router';

import { usePageSearch } from '#hooks/use-page-search';

import { useDocumentCan } from '../../../routing/document-view-access.js';

/** The address of a card's drawer over the report, or nothing when the person may not view cards. */
export function useAssetHref(): (id: string) => string | undefined {
  const base = useResolvedPath('.').pathname.replace(/\/$/u, '');
  const search = usePageSearch();
  const can = useDocumentCan('asset', 'view');
  const open = can.can || can.isPending;
  return (id) =>
    open ? `${base}/assets/${encodeURIComponent(id)}${search}` : undefined;
}
