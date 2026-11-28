/** What `GET /api/accounting/invoices/salesInvoice/:id/creditCheck` answers when the person presses Duyệt. */
export interface CreditCheck {
  readonly isCreditController: boolean;
  readonly canBypassOverdue: boolean;
  readonly customer: string | null;
  readonly customerName: string | null;
  readonly credit: {
    readonly limit: number;
    readonly current: number;
    readonly after: number;
    readonly excess: number;
  } | null;
  readonly overdue: {
    readonly overdue: number;
    readonly threshold: number;
  } | null;
}

/** Whether approving would be refused for this person: the limit crossed without the controller's role, or the overdue limit without its role. */
export const creditBlocks = (check: CreditCheck): boolean =>
  (check.credit !== null && !check.isCreditController) ||
  (check.overdue !== null && !check.canBypassOverdue);

/** Whether there is anything to say at all before approving. */
export const creditCrossed = (check: CreditCheck): boolean =>
  check.credit !== null || check.overdue !== null;
