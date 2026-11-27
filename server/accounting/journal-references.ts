import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

/**
 * Where a journal entry line learns about the voucher it refers to (`reference_type`, `reference_name`;
 * erpnext `journal_entry/services/reference_validator.py`). The invoices and orders are B6's, so the check is written once
 * here against this small contract and each type plugs in with `JournalReferences.register(type, resolver)`.
 *
 * - An **invoice** (`salesInvoice`, `purchaseInvoice`) must be approved, name the same party and receivable or payable account
 *   as the line (`debit_to` / `credit_to`), and take no more than its outstanding amount in total (not for Debit and Credit
 *   Notes); a purchase invoice may be blocked until a date.
 * - An **order** (`salesOrder`, `purchaseOrder`) must be approved, not fully billed, not closed, name the same party as the
 *   line, and take advances no larger than its grand total. A sales order is linked on the Có side only, a purchase order on
 *   the Nợ side only (`_validate_order_direction`).
 * - A journal entry is checked by the rules themselves (`validate_against_jv`) and needs no resolver; a payment entry has no
 *   check beyond being stored (`REFERENCE_PARTY_ACCOUNT_FIELDS` leaves it out).
 *
 * A line that names a type nobody registered is refused (`ACCOUNTING_JE_REFERENCE_UNAVAILABLE`), as ERPNext refuses a name it
 * cannot read (`Invalid reference`).
 */

export interface ReferencedInvoice {
  readonly kind: 'invoice';
  readonly number: string | null;
  /** Approved (`docstatus = 1`). */
  readonly approved: boolean;
  /** The customer or supplier, as the id of the party. */
  readonly party: string | null;
  /** `debit_to` of a sales invoice, `credit_to` of a purchase invoice. */
  readonly partyAccount: string | null;
  readonly outstanding: number;
  /** A purchase invoice on hold: the day the hold ends (`invoice_is_blocked`), else null. */
  readonly blockedUntil?: string | null;
}

export interface ReferencedOrder {
  readonly kind: 'order';
  readonly number: string | null;
  readonly approved: boolean;
  readonly party: string | null;
  /** 100 % or more billed. */
  readonly fullyBilled: boolean;
  readonly closed: boolean;
  /** `base_grand_total` and `advance_paid`, in the company currency. */
  readonly total: number;
  readonly advancePaid: number;
}

export type ReferencedVoucher = ReferencedInvoice | ReferencedOrder;

export interface JournalReferenceResolver {
  /** The voucher, or `null` when none has that id. Reads through `tx`. */
  read(
    tx: DatabaseConnection,
    id: string,
  ): Promise<ReferencedVoucher | null | undefined>;
}

export class JournalReferences {
  private readonly resolvers = new Map<string, JournalReferenceResolver>();

  /** B6 and later steps register the type they own; returns the way back. */
  register(type: string, resolver: JournalReferenceResolver): () => void {
    this.resolvers.set(type, resolver);
    return () => {
      if (this.resolvers.get(type) === resolver) this.resolvers.delete(type);
    };
  }

  get(type: string): JournalReferenceResolver | undefined {
    return this.resolvers.get(type);
  }
}

export const journalReferencesToken: ServiceToken<JournalReferences> =
  createServiceToken<JournalReferences>('erp2.journalReferences');
