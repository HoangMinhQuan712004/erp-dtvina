import { activityPart } from './activity/register.js';
import { cashPart } from './cash/register.js';
import { contractPart } from './contract/register.js';
import { costingPart } from './costing/register.js';
import { customerPart } from './customer/register.js';
import { itemSpecsPart } from './item-specs/register.js';
import { overviewPart } from './overview/register.js';
import type { ServerPart } from './part.js';

/** The parts of the CRM, in the order they join: a type comes after those it is made from. */
export const CRM_PARTS: readonly ServerPart[] = [
  itemSpecsPart,
  costingPart,
  customerPart,
  activityPart,
  contractPart,
  overviewPart,
  cashPart,
];
