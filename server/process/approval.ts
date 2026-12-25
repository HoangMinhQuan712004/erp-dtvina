import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

/**
 * Where the approval flows of phase 9 plug into the process (docs/design/approval.md). Phase 8 builds the steps
 * Gửi duyệt, Rút lại, Duyệt, Trả lại and Từ chối on every document type, but only Gửi duyệt and Rút lại are people's:
 * the others are the system's, fired by the approval engine. Until a gate is registered under `approvalGateToken`,
 * no type has a flow, so Gửi duyệt approves at once ("Luồng không có cấp nào ... thì chứng từ được duyệt ngay").
 */
export interface ApprovalGate {
  /**
   * Gửi duyệt, before the transition's transaction opens (reads through the root connection): which flow applies, its
   * levels and the approvers of each, and so whether the document goes to `review` or straight to `approved`.
   * Throws a `DocumentError` when a level finds nobody and is set to refuse (`APPROVERS_NOT_FOUND`).
   */
  prepareSubmit(input: {
    readonly type: string;
    readonly record: Readonly<Record<string, unknown>>;
    readonly userId: string;
  }): Promise<SubmitPlan>;
  /** In the transaction of Gửi duyệt, after the document moved: writes the approval run the plan describes. */
  openRun?(
    tx: DatabaseConnection,
    plan: SubmitPlan,
    step: {
      readonly type: string;
      readonly id: string;
      readonly userId: string;
      /** What the submitter wrote when sending again. */
      readonly message?: string;
    },
  ): Promise<void>;
  /** A refusal of Gửi duyệt or Rút lại the flow owes (Rút lại once someone decided); `true` lets it through. */
  guard?(
    connection: DatabaseConnection,
    step: {
      readonly type: string;
      readonly id: string;
      readonly transition: string;
      readonly actorId: string;
    },
  ): Promise<true | { readonly code: string; readonly message: string }>;
  /**
   * The system sends a document that waits for approval back to who sent it, so that it can be changed: the run ends as
   * returned, they are told who did it, and they send it again.
   */
  sendBack?(
    tx: DatabaseConnection,
    step: {
      readonly type: string;
      readonly id: string;
      readonly actorId: string;
    },
  ): Promise<void>;
  /** In the transaction of every step, after the document moved: close the run on Rút lại and Huỷ. */
  afterStep?(
    tx: DatabaseConnection,
    step: {
      readonly type: string;
      readonly id: string;
      readonly transition: string;
      readonly from: string | null;
      readonly to: string;
      readonly actorId: string;
      readonly system: boolean;
    },
  ): Promise<void>;
  /**
   * Whether this person may take over a returned document from its maker: not the one who returned it, and only while
   * the maker is away (account off, or their approvals handed to somebody else).
   */
  standsIn?(
    type: string,
    id: string,
    makerId: string,
    userId: string,
  ): Promise<boolean>;
  /** The flows of a type, for the process page (approval.md, "Màn quản lý luồng duyệt"). */
  flowsOf(type: string): Promise<readonly ApprovalFlowSummary[]>;
  /** The label of Gửi duyệt: "Xác nhận" when no flow applies (approval.md, "Nhãn nút Gửi duyệt"). */
  submitLabel(type: string): Promise<'submit' | 'confirm'>;
}

/** What Gửi duyệt was planned to do; the gate that made it reads the rest of it back in `openRun`. */
export interface SubmitPlan {
  readonly target: 'review' | 'approved';
}

export interface ApprovalFlowSummary {
  readonly id: string;
  readonly title: string;
  readonly active: boolean;
}

/** No flow on any type: Gửi duyệt approves at once and is labelled "Xác nhận". */
export const NO_APPROVAL: ApprovalGate = {
  prepareSubmit: () => Promise.resolve({ target: 'approved' }),
  flowsOf: () => Promise.resolve([]),
  submitLabel: () => Promise.resolve('confirm'),
};

export const approvalGateToken: ServiceToken<ApprovalGate> =
  createServiceToken<ApprovalGate>('erp2.approvalGate');
