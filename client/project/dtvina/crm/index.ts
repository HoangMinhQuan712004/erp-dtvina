import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';

import type { DocumentTypeRoutes } from '#lib/document-links';

import { activityPart } from '../activity/index.js';
import { cashPart } from '../cash/index.js';
import { contractPart } from '../contract/index.js';
import { costingPart } from '../costing/index.js';
import { customerPart } from '../customer/index.js';
import { itemSpecsPart } from '../item-specs/index.js';
import { overviewPart } from '../overview/index.js';
import type { ClientPart } from './part.js';

const CRM_PARTS: readonly ClientPart[] = [
  itemSpecsPart,
  costingPart,
  customerPart,
  activityPart,
  contractPart,
  overviewPart,
  cashPart,
];

export const crmRoutes = (
  parent: AppClientRegisteredRoute,
): readonly AppClientRegisteredRoute[] =>
  CRM_PARTS.flatMap((part) => part.routes(parent));

export const CRM_LINKS: readonly DocumentTypeRoutes[] = CRM_PARTS.flatMap(
  (part) => part.links,
);

/** The pages with a row in the menu, for the column of Bán hàng (`../menu.ts`). */
export const CRM_PAGES = [
  'dtvOverview',
  'dtvActivities',
  'dtvCostings',
  'dtvContracts',
  'dtvCashBook',
] as const;
