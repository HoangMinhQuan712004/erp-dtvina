import { useCallback } from 'react';

import { usePageSearchParams } from '#hooks/use-page-search';

/** The page sizes a report offers, and the one it opens with (docs/design/accounting-ui.md, "Phân trang báo cáo bằng số trang"). */
export const REPORT_PAGE_SIZES: readonly number[] = [50, 100, 200];
export const REPORT_PAGE_SIZE = 100;

/** The page and the page size on the URL: `?page=3&pageSize=50`, page 1 and the default size are not written. */
export function readPaging(params: URLSearchParams): {
  readonly page: number;
  readonly pageSize: number;
} {
  const page = Number(params.get('page'));
  const size = Number(params.get('pageSize'));
  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    pageSize: REPORT_PAGE_SIZES.includes(size) ? size : REPORT_PAGE_SIZE,
  };
}

/**
 * What a change of the filters, a tab, a toggle, a grouping, a sort or the page size does to the paging: back to page 1.
 * Call it on the `URLSearchParams` a screen is about to write.
 */
export function backToFirstPage(params: URLSearchParams): void {
  params.delete('page');
}

/** The paging of a report on the URL, and the way to move it. A new page size goes back to page 1. */
export function useReportPaging() {
  const [params, setParams] = usePageSearchParams();
  const search = params.toString();
  const { page, pageSize } = readPaging(new URLSearchParams(search));
  const setPaging = useCallback(
    (next: { readonly page?: number; readonly pageSize?: number }) =>
      setParams((current) => {
        const result = new URLSearchParams(current);
        if (next.pageSize !== undefined) {
          if (next.pageSize === REPORT_PAGE_SIZE) result.delete('pageSize');
          else result.set('pageSize', String(next.pageSize));
          result.delete('page');
        }
        if (next.page !== undefined) {
          if (next.page <= 1) result.delete('page');
          else result.set('page', String(next.page));
        }
        return result;
      }),
    [setParams],
  );
  return { page, pageSize, setPaging };
}
