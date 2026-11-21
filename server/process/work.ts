import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

/**
 * Where work assignment, "Phân việc" (docs/design/assignment.md; build-plan.md, phase 10), plugs into the process and
 * the document service. Until a gate is registered under `workGateToken`, no step makes work and anybody with Tạo who
 * can view a source creates from it, as before.
 */
export interface WorkGate {
  /**
   * In the transaction of every step, after the document moved: a source reaching its step makes work; a source
   * cancelled or closed cancels its unfinished work; a document below cancelled gives its item back to its assignee.
   */
  afterStep(
    tx: DatabaseConnection,
    step: {
      readonly type: string;
      readonly id: string;
      readonly transition: string;
      readonly from: string | null;
      readonly to: string;
      readonly record: Readonly<Record<string, unknown>>;
    },
  ): Promise<void>;
  /**
   * Before the transaction of a document created from `sources`: when a source has work of this type, only its
   * assignee (or a dispatcher of the unit holding it) may create it. Throws `DocumentError('WORK_NOT_ASSIGNED')`;
   * returns what `created` needs, or undefined when no work is involved.
   */
  prepareCreate(input: {
    readonly userId: string;
    readonly type: string;
    readonly sources: readonly { readonly type: string; readonly id: string }[];
    readonly workItemId?: string;
  }): Promise<WorkCreatePlan | undefined>;
  /** In the transaction of the creation, after the document was saved: its item is done. */
  created(
    tx: DatabaseConnection,
    plan: WorkCreatePlan,
    document: {
      readonly type: string;
      readonly id: string;
      readonly number: string | null;
    },
  ): Promise<void>;
  /** In the transaction that deletes a document below: its item goes back to its assignee. */
  removed(
    tx: DatabaseConnection,
    document: { readonly type: string; readonly id: string },
  ): Promise<void>;
  /** "Tạo ▾" of a source: whether the person may create `target` from it as far as work goes. */
  creatable(
    userId: string,
    source: { readonly type: string; readonly id: string },
    target: string,
  ): Promise<boolean>;
  /** The source lines one item covers, for the form "Lập B"; undefined for the whole source. */
  itemLines(
    userId: string,
    workItemId: string,
    source: { readonly type: string; readonly id: string },
  ): Promise<readonly string[] | undefined>;
}

/** What `prepareCreate` found: the items the new document does. */
export interface WorkCreatePlan {
  readonly itemIds: readonly string[];
  readonly userId: string;
  /**
   * The source lines the items cover when they were split by lines: the new document takes only these (its default
   * lines are these, and a line from any other is refused). Undefined for the whole source.
   */
  readonly lineIds?: readonly string[];
}

export const workGateToken: ServiceToken<WorkGate> =
  createServiceToken<WorkGate>('erp2.workGate');
