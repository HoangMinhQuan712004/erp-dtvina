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
   * In the transaction of every step, after the document moved: a source cancelled or closed cancels its
   * unfinished work.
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
   * At the very end of every step, after the ledger and the type wrote what follows from it: a source reaching its step
   * makes work, and work is measured again against what is now confirmed below.
   */
  /** The roles' queues the person shares out: their sources open to them as a unit's do (assignment.md). */
  roleQueuesOf?(userId: string): Promise<readonly string[]>;
  settled?(
    tx: DatabaseConnection,
    step: Parameters<WorkGate['afterStep']>[1],
  ): Promise<void>;
  /** The sources a document without a chain names by field (a sales invoice's order or note). */
  namedSources?(
    type: string,
    values: Readonly<Record<string, unknown>>,
    lines?: Readonly<Record<string, unknown>>,
  ): readonly { readonly type: string; readonly id: string }[];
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
  /** In the transaction of the creation, after the document was saved: the creator has its item, still open. */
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
  /** Whether the person holds an open item of `target` on the source, or may claim one from a queue of theirs. */
  holdsOpen(
    userId: string,
    source: { readonly type: string; readonly id: string },
    target: string,
  ): Promise<boolean>;
  /**
   * For the cards and forms that name who has the work: of the sources whose work of `target` is someone else's or not
   * yet handed out, who has it, and whether the person may still create it (a dispatcher, an administrator).
   */
  holders?(
    userId: string,
    sourceType: string,
    sourceIds: readonly string[],
    target: string,
  ): Promise<ReadonlyMap<string, WorkHolder>>;
  /** The source lines one item covers, for the form "Lập B"; undefined for the whole source. */
  itemLines(
    userId: string,
    workItemId: string,
    source: { readonly type: string; readonly id: string },
  ): Promise<readonly string[] | undefined>;
}

/** Who has a piece of work that is not the reader's own. */
export interface WorkHolder {
  readonly holder?: string;
  /** Whether the reader may still write the paper (an administrator). */
  readonly may: boolean;
  /** The item and its unit, for the reader who may give it to someone else. */
  readonly reassign?: { readonly itemId: string; readonly unitId: string };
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
