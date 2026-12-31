import type { PageRow } from '#lib/module-map';

import { activeCeiling } from '../../../server/features/project.js';
import { CRM_PAGES } from './crm/index.js';
import { ISSUES_PAGE, RECEIPTS_PAGE, STOCK_PAGE } from './goods/routes.js';
import { QUALITY_PAGES } from './quality/index.js';

/** None while the core's own tests run: their menu is the core's. */
const rows = (pages: readonly string[]): readonly PageRow[] =>
  activeCeiling().includes('dtvPapers')
    ? pages.map((page): PageRow => ({ kind: 'page', page }))
    : [];

/** What there is and the slips, first in the column of Kho. */
export const SLIP_ROWS = rows([STOCK_PAGE, RECEIPTS_PAGE, ISSUES_PAGE]);

/** The pages of the CRM, first in the column of Bán hàng. */
export const CRM_ROWS = rows(CRM_PAGES);

/** The plan and the pages of quality, last in the column of Sản xuất. */
export const QUALITY_ROWS = rows(['dtvPlan', ...QUALITY_PAGES]);
