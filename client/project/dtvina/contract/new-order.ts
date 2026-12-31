import {
  FROM_QUOTATION_PARAM,
  ORDER_PATH,
} from '../../../pages/sales/selling/config.js';

/** Names the contract a new order is made for, beside what the core's form reads. */
export const CONTRACT_PARAM = 'contract';

/** A new order of a contract: from its quotation, or for its customer when it was written by hand. */
export const newOrderPath = (contract: {
  readonly id: string;
  readonly quotation: string;
  readonly customerId: string;
}): string =>
  `${ORDER_PATH}/new?${new URLSearchParams({
    ...(contract.quotation
      ? { [FROM_QUOTATION_PARAM]: contract.quotation }
      : { customer: contract.customerId }),
    [CONTRACT_PARAM]: contract.id,
  }).toString()}`;

/** The form and then the page of the order it saved follow each other at once; a visit later is another story. */
const FOLLOWS_WITHIN = 10_000;
const JUST_MADE = 5 * 60_000;

let leaving: { readonly contractId: string; readonly at: number } | undefined;

/** The form of a new order made for a contract is gone: saved, or left. */
export function leaveNewOrder(contractId: string): void {
  leaving = { contractId, at: Date.now() };
}

/**
 * The contract the order on screen was just made for. The core's form knows nothing of contracts, so it is told once, on the page
 * that opens when the form has saved. An order that was there before is not taken for it.
 */
export function takeNewOrder(createdAt: string): string | undefined {
  const held = leaving;
  leaving = undefined;
  if (!held || Date.now() - held.at > FOLLOWS_WITHIN) return undefined;
  return Math.abs(Date.now() - Date.parse(createdAt)) < JUST_MADE
    ? held.contractId
    : undefined;
}
