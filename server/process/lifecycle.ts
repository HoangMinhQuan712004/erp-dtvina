import {
  defineEffect,
  defineLifecycle,
  type EffectContext,
  type EffectDefinition,
  type GuardVerdict,
  type JsonObject,
  type Lifecycle,
  type LifecycleRecord,
  type TransitionDefinition,
  type TransitionHookContext,
} from '@nocobase/lifecycle';

import type { DocumentType } from '../documents/registry.js';
import {
  type FollowUpDefinition,
  type ProcessVersionDefinition,
  type RuledTransition,
} from './declaration.js';

/**
 * The lifecycle of one version of a document type's process, built from its declaration (process.md, "Hai phần của
 * một quy trình"). Everything here is stored: the lifecycle name in `processDefinition` and in the log, transition
 * names in the log, effect names on every run. Changing what a version builds changes documents already running it,
 * so a change of steps is a new version of the type's process, and this file only ever adds.
 */

export interface DocumentRecord extends LifecycleRecord {
  readonly status: string;
}

export interface ProcessServices {
  /** The transition's transaction while one is decided; undefined for a preview (`available`, `can`). */
  readonly handle: unknown;
}

export interface DocumentLifecycleTypes {
  record: DocumentRecord;
  state: string;
  services: ProcessServices;
}

/** What the engine provides to every lifecycle it builds. */
export interface ProcessHooks {
  /** In the transition's transaction, once the record was written: registry, audit trail, documents above. */
  afterTransition(
    type: DocumentType,
    context: TransitionHookContext<DocumentLifecycleTypes>,
  ): Promise<void>;
  /** Documents below that are not cancelled, read through `handle` when given. */
  effectiveBelow(
    handle: unknown,
    type: DocumentType,
    id: string,
  ): Promise<number>;
  /** The type's own rule for a step; `true` when it declares none. */
  rule(
    handle: unknown,
    type: DocumentType,
    transition: RuledTransition,
    record: DocumentRecord,
    actor: { readonly id: string; readonly system?: boolean },
  ): Promise<GuardVerdict>;
  runFollowUp(
    type: DocumentType,
    followUp: FollowUpDefinition,
    context: EffectContext<DocumentLifecycleTypes>,
  ): Promise<unknown>;
}

/** `doc.<type>`: the process key every version shares, also the composite and audit module of the type. */
export const processKeyOf = (typeKey: string): string => `doc.${typeKey}`;
/** `doc.<type>.v<n>`: the lifecycle name a document stores in `processDefinition`. */
export const lifecycleNameOf = (typeKey: string, version: number): string =>
  `doc.${typeKey}.v${version}`;
/** The field a document stores its lifecycle name in. */
export const DEFINITION_FIELD = 'processDefinition';

/** Transitions only the system fires: the approval engine (phase 9) and the automatic steps (process.md). */
export const SYSTEM_TRANSITIONS = [
  'approve',
  'return',
  'reject',
  'start',
  'revert',
  'complete',
  'reopen',
] as const;

const REASON_MAX = 500;

function reasonRequired(input: JsonObject) {
  const reason = input.reason;
  return typeof reason === 'string' &&
    reason.trim() &&
    reason.length <= REASON_MAX
    ? null
    : [{ field: 'reason', message: 'Give a reason (at most 500 characters).' }];
}

function reasonOptional(input: JsonObject) {
  const reason = input.reason;
  return reason === undefined ||
    reason === null ||
    (typeof reason === 'string' && reason.length <= REASON_MAX)
    ? null
    : [{ field: 'reason', message: 'At most 500 characters.' }];
}

const DEFAULT_RETRY = { attempts: 3, backoffMs: 30_000, factor: 2 };

export function buildProcessLifecycle(
  type: DocumentType,
  version: ProcessVersionDefinition & { readonly version: number },
  hooks: ProcessHooks,
): Lifecycle<DocumentLifecycleTypes> {
  type Transition = TransitionDefinition<DocumentLifecycleTypes>;
  const after = (context: TransitionHookContext<DocumentLifecycleTypes>) =>
    hooks.afterTransition(type, context);
  const ruled =
    (name: RuledTransition): Transition['guard'] =>
    ({ record, actor, services }) =>
      hooks.rule(services.handle, type, name, record, actor);
  const step = (
    definition: Omit<Transition, 'onTransition'>,
    meta: JsonObject,
  ): Transition => ({ ...definition, meta, onTransition: after });

  const transitions: Record<string, Transition> = {
    // The shared approval part (approval.md, "Hai tầng"). Phase 9 decides where submit goes and fires the rest.
    submit: step(
      {
        title: 'process.transitions.submit',
        from: ['draft', 'returned'],
        to: ['review', 'approved'],
        // `$target` is set by the server from the approval flow, never by the client: a flow with no level, or every
        // level skipped, approves at once (process.md, "Phần duyệt").
        route: ({ input }) =>
          input.$target === 'review' ? 'review' : 'approved',
        guard: ruled('submit'),
      },
      { action: 'submit' },
    ),
    withdraw: step(
      {
        title: 'process.transitions.withdraw',
        from: 'review',
        to: 'draft',
        guard: ruled('withdraw'),
      },
      { action: 'submit' },
    ),
    approve: step(
      {
        title: 'process.transitions.approve',
        from: 'review',
        to: 'approved',
        manual: false,
      },
      { system: true },
    ),
    return: step(
      {
        title: 'process.transitions.return',
        from: 'review',
        to: 'returned',
        manual: false,
      },
      { system: true },
    ),
    // A level set to "kết thúc luôn" ends the document (approval.md, "Thao tác của người duyệt").
    reject: step(
      {
        title: 'process.transitions.reject',
        from: 'review',
        to: 'cancelled',
        manual: false,
      },
      { system: true },
    ),
    cancel: step(
      {
        title: 'process.transitions.cancel',
        // Not from 'draft': Frappe refuses docstatus 0 to 2 (`document.py:1809`); a draft is deleted.
        from: [
          'review',
          'returned',
          'approved',
          ...(version.execution ? ['paused'] : []),
          // In progress too, for a type that judges its own cancel: its rule answers with the documents in the way.
          ...(type.processModel.draftsBelowDoNotCount ? ['active'] : []),
        ],
        to: 'cancelled',
        // Frappe's "Cancel?" asks for nothing; a reason that arrives (an automatic cancel names its own) is kept.
        validate: reasonOptional,
        // "Huỷ ... với điều kiện chứng từ chưa có chứng từ phía dưới nào còn hiệu lực" (process.md, "Huỷ, Đóng, Xoá").
        guard: async (context) => {
          const below = await hooks.effectiveBelow(
            context.services.handle,
            type,
            String(context.record.id),
          );
          // A type that does not count drafts says itself what keeps it from being cancelled, naming the documents.
          if (below > 0 && !type.processModel.draftsBelowDoNotCount)
            return {
              code: 'HAS_EFFECTIVE_DESCENDANTS',
              message: 'Cancel the documents below it first.',
              kind: 'precondition',
            };
          return hooks.rule(
            context.services.handle,
            type,
            'cancel',
            context.record,
            context.actor,
          );
        },
      },
      { action: 'cancel' },
    ),
  };
  const states: string[] = [
    'draft',
    'review',
    'returned',
    'approved',
    'cancelled',
  ];
  if (version.execution) {
    states.push('active', 'paused', 'completed', 'closed');
    const early = type.processModel.closeWithoutBelow ? ['approved'] : [];
    Object.assign(transitions, {
      // The automatic steps (process.md, "Phần thực hiện"): the system fires them when what is below changes.
      start: step(
        {
          title: 'process.transitions.start',
          from: 'approved',
          to: 'active',
          manual: false,
        },
        { system: true },
      ),
      revert: step(
        {
          title: 'process.transitions.revert',
          from: 'active',
          to: 'approved',
          manual: false,
        },
        { system: true },
      ),
      complete: step(
        {
          title: 'process.transitions.complete',
          from: 'active',
          to: 'completed',
          manual: false,
        },
        { system: true },
      ),
      reopen: step(
        {
          title: 'process.transitions.reopen',
          from: 'completed',
          to: 'active',
          manual: false,
        },
        { system: true },
      ),
      pause: step(
        {
          title: 'process.transitions.pause',
          from: ['active', ...early],
          to: 'paused',
          validate: reasonOptional,
          guard: ruled('pause'),
        },
        { action: 'pause' },
      ),
      // Back to Đang thực hiện; the engine then moves it on to Đã duyệt when nothing effective is below, or to Hoàn
      // tất when every part is done, as the system (process.md: "Tiếp tục để quay lại Đang thực hiện, hoặc về Đã
      // duyệt").
      resume: step(
        {
          title: 'process.transitions.resume',
          from: ['paused', ...(early.length ? ['closed'] : [])],
          to: 'active',
          guard: ruled('resume'),
        },
        { action: 'resume' },
      ),
      close: step(
        {
          title: 'process.transitions.close',
          from: ['active', 'paused', ...early],
          to: 'closed',
          validate: reasonRequired,
          guard: async (context) => {
            const below = await hooks.effectiveBelow(
              context.services.handle,
              type,
              String(context.record.id),
            );
            if (below === 0 && !early.length)
              return {
                code: 'NOTHING_BELOW',
                message:
                  'Closing ends a document with work below it; cancel it instead.',
                kind: 'precondition',
              };
            return hooks.rule(
              context.services.handle,
              type,
              'close',
              context.record,
              context.actor,
            );
          },
        },
        { action: 'close' },
      ),
    });
  }
  const onEnter: Record<string, EffectDefinition<DocumentLifecycleTypes>[]> =
    {};
  for (const followUp of version.followUps ?? [])
    (onEnter[followUp.on] ??= []).push(
      defineEffect<DocumentLifecycleTypes>({
        name: `${processKeyOf(type.key)}.${followUp.name}`,
        retry: followUp.retry ?? DEFAULT_RETRY,
        timeoutMs: followUp.timeoutMs ?? 60_000,
        run: (context) => hooks.runFollowUp(type, followUp, context),
      }),
    );
  return defineLifecycle<DocumentLifecycleTypes>({
    name: lifecycleNameOf(type.key, version.version),
    key: processKeyOf(type.key),
    version: version.version,
    definitionField: DEFINITION_FIELD,
    collection: type.collection,
    stateField: 'status',
    changedAtField: 'statusChangedAt',
    versionField: 'lifecycleVersion',
    initial: 'draft',
    states: states.map((name) => ({
      name,
      title: `docs.statuses.${name}`,
      final:
        name === 'cancelled' ||
        (name === 'closed' && !type.processModel.closeWithoutBelow),
    })),
    transitions,
    onEnter,
  });
}
