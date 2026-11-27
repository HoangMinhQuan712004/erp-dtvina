import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

/**
 * Where the ledger plugs into the process (docs/design/accounting.md 3.4), next to the approval gate and the work gate.
 * Until a gate is registered under `postingGateToken`, no step posts anything.
 */
export interface PostingGate {
  /**
   * Before the transaction of a step a person fires (Gửi duyệt, Huỷ): what the posting path needs and would read through the
   * root connection, which SQLite does not allow inside a transaction: the company and the settings (from a 30 s cache) and
   * whether the person may write to frozen accounts. Returned as JSON and handed to the step as its input `$posting`.
   * `undefined` when the type posts nothing.
   */
  prepare(input: {
    readonly type: string;
    readonly userId: string;
  }): Promise<Readonly<Record<string, unknown>> | undefined>;
  /**
   * In the transaction of every step, after the document moved: Đã duyệt posts the document to the ledger, Đã huỷ writes
   * its reversing entries. A refusal (`AccountingError`) rolls the step back.
   */
  afterStep(
    tx: DatabaseConnection,
    step: {
      readonly type: string;
      readonly id: string;
      readonly transition: string;
      readonly from: string | null;
      readonly to: string;
      readonly actorId: string;
      readonly system: boolean;
      readonly record: Readonly<Record<string, unknown>>;
      /** The step's input: `$posting` is what `prepare` returned. */
      readonly input: Readonly<Record<string, unknown>>;
    },
  ): Promise<void>;
}

export const postingGateToken: ServiceToken<PostingGate> =
  createServiceToken<PostingGate>('erp2.postingGate');

/** The key of the step's input the plan travels under. */
export const POSTING_INPUT = '$posting';
