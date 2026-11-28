import { useListData } from '#hooks/use-list-data';

/**
 * What the books say about the person who writes in them (`GET /api/accounting/controls`): the day they are closed up to, whether
 * the person holds the role allowed to write in a closed period, and whether they are the credit controller. The server still
 * checks everything when it writes; this lets a date field say so before the person gets that far.
 */
export interface AccountingControls {
  readonly frozenTillDate: string | null;
  readonly mayWriteFrozen: boolean;
  readonly isCreditController: boolean;
}

const NONE: AccountingControls = {
  frozenTillDate: null,
  mayWriteFrozen: false,
  isCreditController: false,
};

/** Read once per form; a person who may not read it (a 403) gets "nothing closed", and the server still decides. */
export function useAccountingControls(): AccountingControls {
  const read = useListData<{ data: AccountingControls }>('accounting/controls');
  return read.data?.data ?? NONE;
}

/** Whether a posting date falls on or before the day the books are closed up to. */
export const isFrozenDay = (
  posting: string | undefined,
  frozenTill: string | null | undefined,
): boolean =>
  Boolean(frozenTill) &&
  Boolean(posting) &&
  (posting ?? '').slice(0, 10) <= (frozenTill ?? '');
