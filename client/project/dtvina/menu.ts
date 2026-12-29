import type { PageRow } from '#lib/module-map';

import { activeCeiling } from '../../../server/features/project.js';
import { ISSUES_PAGE, RECEIPTS_PAGE } from './goods/routes.js';

/** The slips' rows, first in the column of Kho. None while the core's own tests run: their menu is the core's. */
export const SLIP_ROWS: readonly PageRow[] = activeCeiling().includes(
  'dtvPapers',
)
  ? [RECEIPTS_PAGE, ISSUES_PAGE].map((page): PageRow => ({
      kind: 'page',
      page,
    }))
  : [];
