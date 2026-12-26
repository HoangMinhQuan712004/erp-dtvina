import type { DatabaseConnection } from '@nocobase/db';
import type { ServiceToken } from '@nocobase/service-provider';

/**
 * What a developer declares about the process of a document type (docs/design/process.md; build-plan.md, phase 8).
 * The states and transitions are not declared here: the approval part is the same for every document type and the
 * execution part is the same for every type that has one; `server/process/lifecycle.ts` builds both on
 * `@nocobase/lifecycle`. A type declares what differs: the parts of its execution, its parameters, how it is created
 * from its sources, the rules of its steps and the follow-up actions they owe.
 */

/** The statuses of the shared approval part (approval.md, "Hai tầng"). */
export const APPROVAL_STATES = [
  'draft',
  'review',
  'returned',
  'approved',
  'cancelled',
] as const;
/** The statuses of the execution part, for a type that declares `execution` (process.md, "Phần thực hiện"). */
export const EXECUTION_STATES = [
  'active',
  'paused',
  'completed',
  'closed',
] as const;
/** A document below counts toward progress from Đã duyệt on (process.md, "Tiến độ tự tính"). */
export const COUNTED_STATUSES: readonly string[] = [
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
];
/** The composite actions a type with an execution part gets, unless it declares them itself. */
export const EXECUTION_ACTIONS = ['pause', 'resume', 'close'] as const;

/** Transitions people fire, and the composite action each one needs; every other transition is the system's. */
export const TRANSITION_ACTIONS: Readonly<Record<string, string>> = {
  submit: 'submit',
  // "Một ô tích gồm cả Rút lại" (approval.md, "Quyền").
  withdraw: 'submit',
  cancel: 'cancel',
  pause: 'pause',
  resume: 'resume',
  close: 'close',
};
/** The transitions a rule may refuse (process.md, "Thao tác và quyền": "Lập trình viên đặt luật nghiệp vụ"). */
export type RuledTransition =
  'submit' | 'withdraw' | 'cancel' | 'pause' | 'resume' | 'close';

export type ProcessParameterType =
  'percent' | 'number' | 'integer' | 'days' | 'boolean';

export interface ProcessParameterDefinition {
  readonly type: ProcessParameterType;
  /** A translation key of the application namespace. */
  readonly title: string;
  readonly description?: string;
  readonly default: number | boolean;
  /** Numbers: the smallest and largest value an administrator may save. Percent defaults to 0..100. */
  readonly min?: number;
  readonly max?: number;
  /**
   * Where the process diagram offers it (Quy trình › a type's page): the steps (`state`) or transitions it governs. A
   * part's `overrun` parameter is offered on the execution step (`active`) when it names none.
   */
  readonly bindings?: readonly {
    readonly state?: string;
    readonly transition?: string;
  }[];
}

/**
 * One part of the execution: a type of document created from this one. Each part has a progress column
 * `progress<Key>` on the type's table (a decimal percent the list filters and sorts on).
 */
export interface ProcessPartDefinition {
  /** Stable: the column `progress<key>` and the key the API reports progress under. */
  readonly key: string;
  /** The document type whose documents do this part; it names this type in its `sources`. */
  readonly type: string;
  readonly title: string;
  /**
   * A `percent` parameter of this type: how far a document of the part may go past what remains ("Cho phép vượt khi
   * lập B"). Without it the remaining quantity is a hard limit.
   */
  readonly overrun?: string;
  /**
   * The part can make work, "Phân việc" (assignment.md): when a document reaches `on` (Đã duyệt by default), an item
   * "Lập <type> từ <number>" goes to a unit, if an administrator turned the step on in Quy trình. `splitLines` lets a
   * dispatcher split the item by the source's lines (the part's type must track a line quantity from this type).
   */
  readonly work?: { readonly on?: string; readonly splitLines?: boolean };
  /**
   * The type works the percent out itself instead of by quantity or count (a purchase order weighs its lines by their
   * money): the percent of each document asked, read through `tx`, after the documents below have written what they did.
   */
  readonly progress?: (
    tx: DatabaseConnection,
    ids: readonly string[],
  ) => Promise<ReadonlyMap<string, number>>;
}

/**
 * How a type is created from one source type (process.md, "Chuỗi chứng từ"): what is copied, and which line quantity
 * is tracked. Unit and owner are never copied: they follow the person creating it.
 */
export interface ProcessSourceDefinition {
  /** Header fields copied: this type's field → the source's field. */
  readonly fields?: Readonly<Record<string, string>>;
  /** Lines copied from a line table of the source, with the quantity tracked against it. */
  readonly lines?: {
    /** This type's line key. */
    readonly line: string;
    /** The source's line key. */
    readonly from: string;
    /** This type's line field → the source line's field. */
    readonly fields?: Readonly<Record<string, string>>;
    /** The tracked quantity: the source line's field and this type's line field. */
    readonly quantity: { readonly from: string; readonly to: string };
    /**
     * The source line field that holds what has been done of it, which the type keeps itself (a goods receipt writes
     * `receivedQty` in the order's unit): "còn lại" is read from it instead of the links, a draft takes nothing, and a
     * write is never refused for taking too much; the type judges that when the document is approved.
     */
    readonly takenFrom?: string;
    /** Only goods move on this paper: a service line of the source is not copied onto it (#277). */
    readonly goodsOnly?: boolean;
    /** This type's line fields the server writes the source document and line into, from the line's source. */
    readonly into?: { readonly document: string; readonly line: string };
  };
}

/** What a rule sees: the document, who asks, its parameters (of its own version) and the documents below it. */
export interface ProcessRuleContext {
  readonly type: string;
  readonly record: Readonly<Record<string, unknown>>;
  readonly actor: { readonly id: string; readonly system?: boolean };
  readonly parameters: Readonly<Record<string, number | boolean>>;
  /** How many lines of the document's table `key` it has, read through the transition's own transaction. */
  readonly lineCount: (key: string) => Promise<number>;
  /** The step runs in the submission queue's job (`server/process/queued-step.ts`), not in the person's click. */
  readonly queued: boolean;
  /** The documents created from it, any status, read through the transition's own transaction. */
  below(): Promise<
    readonly {
      readonly type: string;
      readonly id: string;
      readonly number: string | null;
      readonly status: string | null;
    }[]
  >;
}
/** `true` to allow; a refusal shows on the disabled button (process.md, "rê chuột vào thấy lý do"). */
/**
 * An object is a refusal. Its `code` is the reason the API answers with when it is a document reason (`ACCOUNTING_*`, the
 * four of `processError`), else `RULE_REJECTED`; `field` is where a form shows it, as a header field or
 * `lines.<line>.<index>.<field>` (`fieldLocation`). The disabled button shows `message` and ignores `field`.
 */
export type ProcessRuleVerdict =
  | boolean
  | {
      readonly code: string;
      readonly message: string;
      readonly field?: string;
    };
export type ProcessRule = (
  context: ProcessRuleContext,
) => ProcessRuleVerdict | Promise<ProcessRuleVerdict>;

/** What a follow-up action receives. It runs after the transition committed, in the background, at least once. */
export interface FollowUpContext {
  readonly type: string;
  readonly record: Readonly<Record<string, unknown>>;
  readonly transition: string;
  readonly from: string | null;
  readonly to: string;
  /** 1 for the first attempt. */
  readonly attempt: number;
  /** Pass it to the outside system so a repeated attempt takes effect once. */
  readonly idempotencyKey: string;
  readonly signal: AbortSignal;
  /** A service of the application, such as the notification service. */
  resolve<T>(token: ServiceToken<T>): T;
}

/**
 * Work a step owes outside the document's tables (process.md, "Việc kéo theo"): a notification, a posting, a call to
 * another system. It runs after the transition is saved; a failure is retried and never undoes the transition, and a
 * run that fails every attempt shows in the run history with "Chạy lại".
 */
export interface FollowUpDefinition {
  /** Stable: stored on every run as `doc.<type>.<name>`. */
  readonly name: string;
  /** Runs each time the document enters this status. */
  readonly on: string;
  readonly title: string;
  /** Defaults to 3 attempts, 30 s apart, doubling. */
  readonly retry?: {
    readonly attempts: number;
    readonly backoffMs?: number;
    readonly factor?: number;
    readonly maxMs?: number;
  };
  /** Below the five-minute lease. Defaults to 60 s. */
  readonly timeoutMs?: number;
  run(context: FollowUpContext): unknown;
}

/** One version of the steps (process.md: "đổi các bước sinh ra một phiên bản quy trình mới"). */
export interface ProcessVersionDefinition {
  /** Starts at 1; a new one is a new lifecycle version, and documents keep the version that created them. */
  readonly version?: number;
  /** The execution part after Đã duyệt; without it the type ends at Đã duyệt. */
  readonly execution?: { readonly parts: readonly ProcessPartDefinition[] };
  readonly rules?: Partial<Readonly<Record<RuledTransition, ProcessRule>>>;
  readonly followUps?: readonly FollowUpDefinition[];
}

export interface DocumentProcessDefinition extends ProcessVersionDefinition {
  /** What administrators may change (process.md, "Tham số"); saved as versions, a document keeps its own. */
  readonly parameters?: Readonly<Record<string, ProcessParameterDefinition>>;
  /** How this type is created from each of its `sources`. */
  readonly from?: Readonly<Record<string, ProcessSourceDefinition>>;
  /**
   * A draft or returned document below does not count: it neither starts this document nor keeps it from being
   * cancelled, and the type's own `cancel` rule says what does.
   */
  readonly draftsBelowDoNotCount?: boolean;
  /** With `draftsBelowDoNotCount`: a draft below still refuses a person's Huỷ (the record page offers none then). */
  readonly draftsBelowStopCancel?: boolean;
  /** Pause and close also from Đã duyệt, with nothing below; a closed document can be resumed. */
  readonly closeWithoutBelow?: boolean;
  /** Earlier versions that documents still run; keep them until no document of them is left. */
  readonly previous?: readonly ProcessVersionDefinition[];
}

/** The checked process of a type: its current version first, every version it still runs, and its parameters. */
export interface NormalizedProcess {
  readonly version: number;
  readonly versions: readonly (ProcessVersionDefinition & {
    readonly version: number;
  })[];
  readonly parts: readonly ProcessPartDefinition[];
  readonly parameters: Readonly<Record<string, ProcessParameterDefinition>>;
  readonly from: Readonly<Record<string, ProcessSourceDefinition>>;
  /** Every progress column of every version, `progress<Key>`. */
  readonly progressColumns: readonly string[];
  readonly hasExecution: boolean;
  readonly draftsBelowDoNotCount: boolean;
  readonly draftsBelowStopCancel: boolean;
  readonly closeWithoutBelow: boolean;
}

const KEY = /^[A-Za-z][A-Za-z0-9_]{0,31}$/u;

export const progressColumnOf = (partKey: string): string =>
  `progress${partKey.charAt(0).toUpperCase()}${partKey.slice(1)}`;

/** Checks a type's process declaration on its own; the registry checks it against the other types. */
export function normalizeProcess(
  typeKey: string,
  declared: DocumentProcessDefinition | undefined,
  fail: (message: string) => never,
): NormalizedProcess {
  const current = { ...(declared ?? {}), version: declared?.version ?? 1 };
  const versions = [
    current,
    ...(declared?.previous ?? []).map((item) => ({
      ...item,
      version: item.version ?? 1,
    })),
  ];
  const numbers = versions.map((item) => item.version);
  if (numbers.some((value) => !Number.isSafeInteger(value) || value < 1))
    fail('a process version is a whole number from 1');
  if (new Set(numbers).size !== numbers.length) fail('process versions repeat');
  if (numbers.some((value) => value > current.version))
    fail('the current process version must be the highest');
  const parameters = declared?.parameters ?? {};
  for (const [name, parameter] of Object.entries(parameters)) {
    if (!KEY.test(name)) fail(`parameter ${name} must match ${KEY.source}`);
    if (parameter.type === 'boolean') {
      if (typeof parameter.default !== 'boolean')
        fail(`parameter ${name}: a boolean default`);
    } else {
      const { min, max } = bounds(parameter);
      if (
        typeof parameter.default !== 'number' ||
        parameter.default < min ||
        parameter.default > max
      )
        fail(`parameter ${name}: a default between ${min} and ${max}`);
    }
    // Only a step a version of the type has: the diagram offers the parameter there.
    const steps: readonly string[] = [
      ...APPROVAL_STATES,
      ...(versions.some((version) => version.execution)
        ? EXECUTION_STATES
        : []),
    ];
    for (const binding of parameter.bindings ?? [])
      if (
        (binding.state === undefined) === (binding.transition === undefined) ||
        (binding.state !== undefined && !steps.includes(binding.state)) ||
        (binding.transition !== undefined && !KEY.test(binding.transition))
      )
        fail(`parameter ${name}: a binding names one step or one transition`);
  }
  const parts = new Map<string, ProcessPartDefinition>();
  for (const version of versions) {
    const own = version.execution?.parts ?? [];
    if (version.execution && !own.length)
      fail(`process version ${version.version}: an execution part has parts`);
    if (new Set(own.map((part) => part.key)).size !== own.length)
      fail(`process version ${version.version}: part keys repeat`);
    for (const part of own) {
      if (!KEY.test(part.key))
        fail(`part ${part.key} must match ${KEY.source}`);
      if (!KEY.test(part.type)) fail(`part ${part.key}: type ${part.type}`);
      if (part.type === typeKey) fail(`part ${part.key} names the type itself`);
      if (
        part.work?.on !== undefined &&
        !(APPROVAL_STATES as readonly string[]).includes(part.work.on) &&
        !(EXECUTION_STATES as readonly string[]).includes(part.work.on)
      )
        fail(`part ${part.key}: work on ${part.work.on} is not a status`);
      if (part.overrun && parameters[part.overrun]?.type !== 'percent')
        fail(
          `part ${part.key}: overrun ${part.overrun} is not a percent parameter`,
        );
      const seen = parts.get(part.key);
      if (seen && seen.type !== part.type)
        fail(`part ${part.key} names two types across versions`);
      parts.set(part.key, part);
    }
    // One part per type below: the type's `process.from` declares one tracked quantity per source.
    if (new Set(own.map((part) => part.type)).size !== own.length)
      fail(`process version ${version.version}: two parts name one type`);
    const followUps = version.followUps ?? [];
    if (new Set(followUps.map((item) => item.name)).size !== followUps.length)
      fail(`process version ${version.version}: follow-up names repeat`);
    for (const followUp of followUps) {
      if (!KEY.test(followUp.name))
        fail(`follow-up ${followUp.name} must match ${KEY.source}`);
      const states: readonly string[] = [
        ...APPROVAL_STATES,
        ...(version.execution ? EXECUTION_STATES : []),
      ];
      if (!states.includes(followUp.on))
        fail(`follow-up ${followUp.name}: ${followUp.on} is not a status`);
      if (followUp.retry && followUp.retry.attempts < 1)
        fail(`follow-up ${followUp.name}: at least one attempt`);
      if ((followUp.timeoutMs ?? 60_000) >= 5 * 60_000)
        fail(`follow-up ${followUp.name}: a timeout below five minutes`);
    }
  }
  const progressColumns = [...parts.keys()].map(progressColumnOf);
  return {
    version: current.version,
    versions,
    parts: [...parts.values()],
    parameters,
    from: declared?.from ?? {},
    progressColumns,
    hasExecution: versions.some((version) => version.execution),
    draftsBelowDoNotCount: declared?.draftsBelowDoNotCount === true,
    draftsBelowStopCancel: declared?.draftsBelowStopCancel === true,
    closeWithoutBelow: declared?.closeWithoutBelow === true,
  };
}

/**
 * The parameter bindings of a type for the lifecycle diagram (`LifecycleDescription.parameterConfiguration`): one
 * group, the type's parameters with where each is offered. The diagram shows a configure affordance on those steps; the
 * values themselves live in the type's parameter versions (`engine.parameters`), never in the lifecycle's own store.
 */
export function diagramParameterConfiguration(
  model: Pick<NormalizedProcess, 'parameters' | 'parts'>,
):
  | {
      readonly groups: readonly {
        readonly key: string;
        readonly title: string;
        readonly schemaVersion: number;
        readonly fields: Readonly<
          Record<
            string,
            {
              readonly type: 'number' | 'boolean';
              readonly title: string;
              readonly bindings: readonly {
                readonly state?: string;
                readonly transition?: string;
              }[];
              readonly minimum?: number;
              readonly maximum?: number;
            }
          >
        >;
      }[];
    }
  | undefined {
  const overruns = new Set(
    model.parts.flatMap((part) => (part.overrun ? [part.overrun] : [])),
  );
  const fields = Object.fromEntries(
    Object.entries(model.parameters).flatMap(([name, parameter]) => {
      const bindings =
        parameter.bindings ?? (overruns.has(name) ? [{ state: 'active' }] : []);
      if (!bindings.length) return [];
      const { min, max } = bounds(parameter);
      return [
        [
          name,
          parameter.type === 'boolean'
            ? { type: 'boolean' as const, title: parameter.title, bindings }
            : {
                type: 'number' as const,
                title: parameter.title,
                bindings,
                minimum: min,
                maximum: max,
              },
        ],
      ];
    }),
  );
  return Object.keys(fields).length
    ? {
        groups: [
          {
            key: 'process',
            title: 'process.admin.parameters.title',
            schemaVersion: 1,
            fields,
          },
        ],
      }
    : undefined;
}

export function bounds(parameter: ProcessParameterDefinition): {
  min: number;
  max: number;
} {
  if (parameter.type === 'percent')
    return { min: parameter.min ?? 0, max: parameter.max ?? 100 };
  return {
    min: parameter.min ?? (parameter.type === 'number' ? -1e12 : 0),
    max: parameter.max ?? 1e12,
  };
}

/** One value checked against its declaration; `undefined` when it does not fit. */
export function parameterValue(
  parameter: ProcessParameterDefinition,
  value: unknown,
): number | boolean | undefined {
  if (parameter.type === 'boolean')
    return typeof value === 'boolean' ? value : undefined;
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (
    (parameter.type === 'integer' || parameter.type === 'days') &&
    !Number.isInteger(value)
  )
    return undefined;
  const { min, max } = bounds(parameter);
  return value < min || value > max ? undefined : value;
}

/** The declared defaults, overlaid with the saved values that still fit the declaration. */
export function effectiveParameters(
  declared: Readonly<Record<string, ProcessParameterDefinition>>,
  saved: Readonly<Record<string, unknown>> | null | undefined,
): Record<string, number | boolean> {
  const values: Record<string, number | boolean> = {};
  for (const [name, parameter] of Object.entries(declared)) {
    const value = saved ? parameterValue(parameter, saved[name]) : undefined;
    values[name] = value ?? parameter.default;
  }
  return values;
}
