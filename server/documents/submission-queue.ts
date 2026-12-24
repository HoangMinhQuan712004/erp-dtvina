import { randomUUID } from 'node:crypto';

import { titleKeyFor } from './title-key.js';
import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';
import type { Authorization } from '@nocobase/app-plugin-authorization/server';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type {
  NotificationSettingsService,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';
import { insideQueuedStep, runQueuedStep } from '../process/queued-step.js';
import { clientWord } from '../shared/client-words.js';
import { requestTelemetryStore } from '../telemetry/request-store.js';
import type { DocumentRegistry } from './registry.js';
import type { DocumentCaller, DocumentService } from './service.js';
import { DocumentError } from './values.js';

/**
 * Frappe's Submission Queue (`frappe/core/doctype/submission_queue/submission_queue.py`), for the documents ERPNext submits or cancels in
 * the background (`journal_entry.py:216-234`: `submit` and `cancel` of an entry of more than 100 lines call `queue_submission`).
 *
 * - `queue_submission`: a request for a document that already has one `Queued` is not queued again (:169-179); else a row is written, the
 *   job is enqueued after the row is committed (`after_insert`, `enqueue_after_commit`) and the person is told it is queued.
 * - `background_submission` (:88-112): the job runs the real `submit` or `cancel` of the document, `before_submit` (Debit equals Credit) and
 *   `on_submit` included; an error rolls the document back to what it was and the row says `Failed` with the error, else `Finished`.
 * - `notify` (:114-153): the person who asked is told either way, with a link to the document (or, for a failure, to the queue row).
 *
 * The job runs in any process (the jobs service gives each job to one worker), as the person: their identity is kept on the row and their
 * grants are read again when the job runs.
 */

export const SUBMISSION_QUEUE_COLLECTION = 'submissionQueues';

/** The page of the requests (System settings › Kế toán); a failed request's notice links to its row (`notify`, :114-125). */
export const SUBMISSION_QUEUE_PATH = '/settings/accounting/submission-queue';

/** The realtime topic of a request that ended within sixty seconds; the audience is the person who clicked. */
export const SUBMISSION_ENDED_TOPIC = 'submission-queue:ended';

/** `DOCUMENT_LOCK_EXPIRY` (`model/document.py:323`): every lock lapses by itself after three hours. */
export const LOCK_EXPIRY_MS = 3 * 60 * 60 * 1000;
/** `DOCUMENT_LOCK_SOFT_EXPIRY` (:324): after thirty minutes the refusal offers "Force Unlock". */
export const LOCK_SOFT_EXPIRY_MS = 30 * 60 * 1000;
/** `notify` (`submission_queue.py:129`): an ending within sixty seconds is told at once, a later one goes to the Inbox. */
export const REALTIME_NOTICE_SECONDS = 60;
/** `default_log_clearing_doctypes` (`hooks.py:647`): `Submission Queue: 7` days. */
export const SUBMISSION_RETENTION_DAYS = 7;

/** A type whose submit and cancel go to the queue when it has more lines than `limit` (`len(self.accounts) > 100`). */
export interface QueueableType {
  readonly type: string;
  /** The key of the line table that is counted. */
  readonly lines: string;
  readonly limit: number;
  /** The application route of the document, without the deployment base path, for the notice. */
  readonly path: (id: string) => string;
}

export type SubmissionAction = 'submit' | 'cancel';
export type SubmissionStatus = 'queued' | 'finished' | 'failed';

export interface SubmissionQueueRow {
  readonly id: string;
  readonly refType: string;
  readonly refId: string;
  readonly refLabel: string | null;
  readonly action: SubmissionAction;
  readonly status: SubmissionStatus;
  readonly enqueuedById: string;
  readonly exception: string | null;
  readonly createdAt: string;
  readonly endedAt: string | null;
  readonly unlockedAt?: string | null;
  readonly unlockedById?: string | null;
}

/** What the lock of a document says (`is_locked`, `check_if_locked`): the request that holds it and whether "Force Unlock" is offered. */
export interface DocumentLock {
  readonly queueId: string;
  readonly action: SubmissionAction;
  readonly ageMs: number;
  readonly unlockable: boolean;
}

/** What `notify` publishes in real time when the request ended within sixty seconds (`frappe.publish_realtime('msgprint', ...)`). */
export interface SubmissionRealtimeNotice {
  readonly queueId: string;
  readonly status: 'finished' | 'failed';
  readonly action: SubmissionAction;
  readonly refType: string;
  readonly refId: string;
  readonly number: string | null;
  readonly typeTitle: string;
  /** The type's title key, which the screen translates in the person's language. */
  readonly titleKey: string;
  readonly path: string;
  readonly reason: string;
}

/** What `enqueue` answers: the row, and whether it was already there (`queue_submission`'s "already been queued"). */
export interface QueuedSubmission {
  readonly id: string;
  readonly status: SubmissionStatus;
  readonly action: SubmissionAction;
  readonly alreadyQueued: boolean;
}

type Translate = (key: string, variables?: Record<string, string>) => string;

export interface SubmissionNotice {
  readonly row: SubmissionQueueRow;
  readonly typeTitle: string;
  /** The type's title key, for a type the server's own words do not name (the client's words do). */
  readonly titleKey?: string;
  readonly path: string;
  /** The error a failed one ends with, as stored (`encodeFailure`); the notice words it in the reader's language. */
  readonly reason: string;
}

export const SUBMISSION_NOTICE_KINDS = ['finished', 'failed'] as const;
export type SubmissionNoticeKind = (typeof SUBMISSION_NOTICE_KINDS)[number];
export const submissionScenarioId = (kind: SubmissionNoticeKind): string =>
  `erp2.submissionQueue.${kind}`;

interface Variables {
  readonly action: string;
  readonly type: string;
  readonly number: string;
  readonly reason: string;
}

const SAMPLE: Variables = {
  // Written in the application's default language, as the approval notices' samples are (a sample is a made-up example).
  action: 'Duyệt',
  type: 'Phiếu kế toán',
  number: 'PKT-2026-00012',
  reason: 'Tổng Nợ và tổng Có của phiếu phải bằng nhau.',
};

/** The one renderer of the Inbox message and of the template directory's preview. Pure. */
export function renderSubmissionNotice(
  kind: SubmissionNoticeKind,
  variables: Variables,
  t: Translate,
): { title: string; body: string } {
  const vars = { ...variables } as unknown as Record<string, string>;
  return {
    title: t(`submissionQueue.notices.${kind}.title`, vars),
    body: t(`submissionQueue.notices.${kind}.body`, vars),
  };
}

/**
 * A failed request keeps its error as a code and its facts, so the screen and the notice say it in the reader's language
 * (`docs.errors.<code>` in the client's words); an error without a code is kept as its text. Rows written before this hold only
 * the text and still read as it is.
 */
export function encodeFailure(error: unknown): string {
  if (error instanceof DocumentError)
    return JSON.stringify({
      code: error.reason,
      params: error.metadata ?? {},
      message: error.message,
    });
  return error instanceof Error ? error.message : String(error);
}

/** The text of a stored failure in `locale`: the words of its code with its facts filled in, else the stored text. */
export async function failureText(
  stored: string,
  locale: string,
): Promise<string> {
  if (!stored.startsWith('{')) return stored;
  let parsed: { code?: unknown; params?: unknown; message?: unknown };
  try {
    parsed = JSON.parse(stored) as typeof parsed;
  } catch {
    return stored;
  }
  const message = typeof parsed.message === 'string' ? parsed.message : stored;
  if (typeof parsed.code !== 'string') return message;
  const words = await clientWord(locale, `docs.errors.${parsed.code}`);
  if (!words) return message;
  const params = (parsed.params ?? {}) as Record<string, unknown>;
  return words.replace(/\{\{\s*(\w+)\s*\}\}/gu, (_match, name: string) =>
    name in params ? String(params[name]) : '',
  );
}

export interface SubmissionNotifierDependencies {
  readonly notifications: () => NotificationService | undefined;
  readonly inbox?: string;
  readonly locale: string;
  readonly translator: (locale: string) => Promise<Translate>;
  readonly settings?: () => NotificationSettingsService | undefined;
}

export class SubmissionNotifier {
  constructor(private readonly deps: SubmissionNotifierDependencies) {}

  get locale(): string {
    return this.deps.locale;
  }

  async translator(locale = this.deps.locale): Promise<Translate> {
    const base = await this.deps.translator(locale);
    const settings = this.deps.settings?.();
    return settings ? settings.translator(base, locale) : base;
  }

  /** One Inbox message per finished request; its id is the idempotency key, so a retried job sends it once. */
  async send(notice: SubmissionNotice): Promise<void> {
    const service = this.deps.notifications();
    const inbox = this.deps.inbox;
    if (!service || !inbox) return;
    const kind: SubmissionNoticeKind =
      notice.row.status === 'failed' ? 'failed' : 'finished';
    const settings = this.deps.settings?.();
    if (
      settings &&
      !(
        await settings.gate(submissionScenarioId(kind), notice.row.enqueuedById)
      ).inbox
    )
      return;
    const t = await this.translator();
    // A payment is named by its side, which its number says.
    const sideKey = notice.titleKey
      ? titleKeyFor(notice.titleKey, notice.row.refLabel)
      : undefined;
    const content = renderSubmissionNotice(
      kind,
      {
        action: t(`submissionQueue.actions.${notice.row.action}`),
        type:
          (sideKey &&
          (sideKey !== notice.titleKey ||
            notice.typeTitle === notice.row.refType)
            ? await clientWord(this.deps.locale, sideKey)
            : undefined) ?? notice.typeTitle,
        number: notice.row.refLabel ?? notice.row.refId,
        reason: await failureText(notice.reason, this.deps.locale),
      },
      t,
    );
    await service.send({
      idempotencyKey: `submission-queue:${notice.row.id}:${kind}`,
      source: { type: submissionScenarioId(kind), referenceId: notice.row.id },
      messages: {
        [inbox]: {
          to: notice.row.enqueuedById,
          title: content.title,
          body: content.body,
          target: { type: 'route', path: notice.path },
        },
      },
    });
  }
}

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key,
  defaultValue,
});

const SCENARIOS: Record<SubmissionNoticeKind, [string, string]> = {
  finished: [
    'Background submit or cancel finished',
    'A document of more than 100 lines was submitted or cancelled in the background',
  ],
  failed: [
    'Background submit or cancel failed',
    'A document of more than 100 lines could not be submitted or cancelled in the background',
  ],
};

/** The kinds of System settings › Thông báo (notification-settings.md); Inbox only. */
export function submissionScenarios(): ScenarioSpec[] {
  return SUBMISSION_NOTICE_KINDS.map((kind) => ({
    id: submissionScenarioId(kind),
    group: 'record',
    category: text('submissionQueue.templates.category', 'Submission queue'),
    name: text(`submissionQueue.templates.${kind}.name`, SCENARIOS[kind][0]),
    trigger: text(
      `submissionQueue.templates.${kind}.trigger`,
      SCENARIOS[kind][1],
    ),
    recipients: text(
      'submissionQueue.templates.recipients',
      'The person who clicked',
    ),
    channels: ['inbox'],
    content: {
      titleKey: `submissionQueue.notices.${kind}.title`,
      bodyKey: `submissionQueue.notices.${kind}.body`,
      variables: (['action', 'type', 'number', 'reason'] as const)
        .filter((name) => kind === 'failed' || name !== 'reason')
        .map((name) => ({
          name,
          description: text(
            `submissionQueue.templates.variables.${name}`,
            name,
          ),
          sample: SAMPLE[name],
        })),
      appended: [],
      sample: (t) => renderSubmissionNotice(kind, SAMPLE, t),
    },
  }));
}

/** The scenarios of the template directory (`.agents/rules/notification-templates.md`), one per notice kind. */
export function submissionTemplateDefinitions(
  notifier: SubmissionNotifier,
  channels: NotificationTemplateDefinition['channels'],
): NotificationTemplateDefinition[] {
  return SUBMISSION_NOTICE_KINDS.map((kind) => ({
    id: submissionScenarioId(kind),
    contributor: 'erp2',
    contributorLabel: text(
      'submissionQueue.templates.contributor',
      'Submission queue',
    ),
    category: text('submissionQueue.templates.category', 'Submission queue'),
    name: text(`submissionQueue.templates.${kind}.name`, SCENARIOS[kind][0]),
    trigger: text(
      `submissionQueue.templates.${kind}.trigger`,
      SCENARIOS[kind][1],
    ),
    recipients: text(
      'submissionQueue.templates.recipients',
      'The person who clicked',
    ),
    businessRule: text(
      'submissionQueue.templates.businessRule',
      'Inbox only. The action, the type and number of the document and, for a failure, the reason; no other value of the document.',
    ),
    locales: [notifier.locale],
    languagePolicy: text(
      'submissionQueue.templates.languagePolicy',
      "Written in the application's default language for every recipient.",
    ),
    variables: (['action', 'type', 'number', 'reason'] as const)
      .filter((name) => kind === 'failed' || name !== 'reason')
      .map((name) => ({
        name,
        description: text(`submissionQueue.templates.variables.${name}`, name),
      })),
    channels,
    render: async (locale, example) => {
      const t = await notifier.translator(locale);
      const placeholders = Object.fromEntries(
        Object.keys(SAMPLE).map((name) => [name, `{{${name}}}`]),
      ) as unknown as Variables;
      return renderSubmissionNotice(
        kind,
        example === 'sample' ? SAMPLE : placeholders,
        t,
      );
    },
  }));
}

interface StoredIdentity {
  readonly principal: { readonly type: string; readonly id: string };
  readonly subjects?: readonly { readonly type: string; readonly id: string }[];
}

export interface SubmissionQueueDependencies {
  readonly database: DatabaseManager;
  readonly registry: () => DocumentRegistry;
  readonly documents: () => DocumentService;
  readonly authorization: () => Authorization | undefined;
  /** Puts the job on the jobs service; run in this process when there is none. Called after the row is committed. */
  readonly dispatch: (queueId: string) => Promise<void>;
  readonly notify: (notice: SubmissionNotice) => Promise<void>;
  /** Tells the person now, on a live connection of theirs; false when it could not be published (then the Inbox gets it). */
  readonly publish?: (
    userId: string,
    notice: SubmissionRealtimeNotice,
  ) => Promise<boolean>;
  readonly translator: (locale: string) => Promise<Translate>;
  readonly locale: string;
  readonly logger?: { error: (bindings: object, message: string) => void };
}

type Row = Record<string, unknown>;
const str = (value: unknown): string =>
  typeof value === 'string' ? value : '';
/** A timestamp column as milliseconds, whether the driver gives a string or a Date. */
const at = (value: unknown): number =>
  value instanceof Date
    ? value.getTime()
    : typeof value === 'string'
      ? Date.parse(value)
      : Number.NaN;
const iso = (value: unknown): string => {
  const ms = at(value);
  return Number.isNaN(ms) ? '' : new Date(ms).toISOString();
};

/** A request as the list, the detail and the page banner read it. */
export interface SubmissionQueueView extends SubmissionQueueRow {
  readonly unlockedAt: string | null;
  /** Its document is locked by it now. */
  readonly locked: boolean;
  readonly path: string;
  readonly typeTitle: string;
}

export class SubmissionQueueService {
  private readonly queueable = new Map<string, QueueableType>();

  constructor(private readonly deps: SubmissionQueueDependencies) {}

  register(type: QueueableType): void {
    this.queueable.set(type.type, type);
  }

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  /** How many lines the document has, for a type that can be queued; undefined for any other. */
  async lineCount(typeKey: string, id: string): Promise<number | undefined> {
    const config = this.queueable.get(typeKey);
    if (!config) return undefined;
    const type = this.deps.registry().get(typeKey);
    const line = type?.lines.find((item) => item.key === config.lines);
    if (!line) return undefined;
    const rows = await this.connection.query
      .selectFrom(line.collection)
      .select(['id'])
      .where('documentId', '=', id)
      .execute<{ id: string }>();
    return rows.length;
  }

  /**
   * The step the route fires: queued when it is a submit or a cancel of a queueable type that has more lines than the limit, else
   * fired now. A queueable type's step that is not queued runs its rules in full, as a step of the job does, so that an entry of
   * more than 100 lines which cannot be queued (a key narrowed to some functions, a stale page) is refused as any other.
   */
  async fire<T>(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    transition: string,
    input: { readonly reason?: string; readonly expectVersion?: number },
    fireNow: () => Promise<T>,
  ): Promise<{ queued: QueuedSubmission } | { done: T }> {
    const queued = await this.enqueue(caller, typeKey, id, transition, input);
    if (queued) return { queued };
    return {
      done: this.queueable.has(typeKey)
        ? await runQueuedStep(fireNow)
        : await fireNow(),
    };
  }

  /**
   * `len(self.accounts) > 100`: queues the step instead of firing it when the type is queueable, the step is a submit or a cancel the
   * person may fire now, and the document has more lines than the limit. Returns nothing when the step is to be fired as usual
   * (the caller then fires it, so that every refusal keeps its usual answer).
   */
  async enqueue(
    caller: DocumentCaller,
    typeKey: string,
    id: string,
    transition: string,
    input: { readonly reason?: string; readonly expectVersion?: number },
  ): Promise<QueuedSubmission | undefined> {
    const config = this.queueable.get(typeKey);
    if (!config || (transition !== 'submit' && transition !== 'cancel'))
      return undefined;
    if (insideQueuedStep()) return undefined;
    // A scoped API key narrows every check by functions that cannot be kept for the background run: it fires the step itself.
    if (caller.authz.identity.keyScope) return undefined;
    const count = await this.lineCount(typeKey, id);
    if (count === undefined || count <= config.limit) return undefined;
    const documents = this.deps.documents();
    const view = await documents.processView(caller, typeKey, id);
    const step = view.transitions.find((item) => item.name === transition);
    // Not offered or not permitted: the step answers with its own reason.
    if (!step?.permitted) return undefined;
    if (
      input.expectVersion !== undefined &&
      input.expectVersion !== view.version
    )
      return undefined;
    // `queue_submission`: a document with one waiting is not queued again.
    const existing = await this.connection.query
      .selectFrom(SUBMISSION_QUEUE_COLLECTION)
      .select(['id', 'action'])
      .where('refType', '=', typeKey)
      .where('refId', '=', id)
      .where('status', '=', 'queued')
      .executeTakeFirst<{ id: string; action: SubmissionAction }>();
    if (existing)
      return {
        id: existing.id,
        status: 'queued',
        action: existing.action,
        alreadyQueued: true,
      };
    const type = this.deps.registry().get(typeKey);
    const header = await this.connection.query
      .selectFrom(type!.collection)
      .select(['number'])
      .where('id', '=', id)
      .executeTakeFirst<{ number: string | null }>();
    const identity = caller.authz.identity;
    const stored: StoredIdentity = {
      principal: { type: identity.principal.type, id: identity.principal.id },
      ...(identity.subjects
        ? {
            subjects: identity.subjects.map((item) => ({
              type: item.type,
              id: item.id,
            })),
          }
        : {}),
    };
    const queueId = randomUUID();
    await this.connection.query
      .insertInto(SUBMISSION_QUEUE_COLLECTION)
      .values({
        id: queueId,
        refType: typeKey,
        refId: id,
        refLabel: header?.number ?? null,
        action: transition,
        status: 'queued',
        enqueuedById: caller.userId,
        identity: JSON.stringify({ ...stored, input }),
        createdAt: new Date().toISOString(),
      })
      .execute();
    // `enqueue_after_commit`: the row is written before the job can look for it.
    await this.deps.dispatch(queueId);
    return {
      id: queueId,
      status: 'queued',
      action: transition,
      alreadyQueued: false,
    };
  }

  /** The last request of a document (`get_latest_submissions`): its state and, for a failure, the last line of the error. */
  async latest(
    typeKey: string,
    id: string,
  ): Promise<
    | {
        id: string;
        action: SubmissionAction;
        status: SubmissionStatus;
        error: string | null;
      }
    | undefined
  > {
    const row = await this.connection.query
      .selectFrom(SUBMISSION_QUEUE_COLLECTION)
      .select(['id', 'action', 'status', 'exception'])
      .where('refType', '=', typeKey)
      .where('refId', '=', id)
      .orderBy('createdAt', 'desc')
      .limit(1)
      .executeTakeFirst<Row>();
    if (!row) return undefined;
    return {
      id: str(row.id),
      action: str(row.action) as SubmissionAction,
      status: str(row.status) as SubmissionStatus,
      error: str(row.exception) || null,
    };
  }

  /**
   * `background_submission`: fires the step as the person who asked. A request that is no longer `queued` (another worker took it, or
   * a retry of a finished one) does nothing, so running it again is harmless.
   */
  async run(queueId: string): Promise<void> {
    const row = await this.connection.query
      .selectFrom(SUBMISSION_QUEUE_COLLECTION)
      .selectAll()
      .where('id', '=', queueId)
      .executeTakeFirst<Row>();
    if (!row || str(row.status) !== 'queued') return;
    const kept = this.keptOf(row);
    let failure: string | undefined;
    try {
      const authorization = this.deps.authorization();
      if (!authorization || !kept.identity)
        throw new Error('The request has no identity to run with.');
      const userId = str(row.enqueuedById);
      const caller: DocumentCaller = {
        authz: authorization.for({
          principal: { ...kept.identity.principal },
          ...(kept.identity.subjects
            ? { subjects: [...kept.identity.subjects] }
            : {}),
        }),
        userId,
      };
      await requestTelemetryStore.run(
        { caller: () => ({ userId }), requestId: randomUUID() },
        () =>
          runQueuedStep(() =>
            this.deps
              .documents()
              .transition(
                caller,
                str(row.refType),
                str(row.refId),
                str(row.action),
                { ...kept.input, requestId: `submission-queue:${queueId}` },
              ),
          ),
      );
    } catch (error) {
      // The step ran in its own transaction, which is rolled back: the document is as it was (`frappe.db.rollback()`).
      failure = encodeFailure(error);
      this.deps.logger?.error(
        { queueId, error: error instanceof Error ? error.message : failure },
        'Queued submission failed',
      );
    }
    const endedAt = new Date().toISOString();
    await this.connection.query
      .updateTable(SUBMISSION_QUEUE_COLLECTION)
      .set({
        status: failure === undefined ? 'finished' : 'failed',
        exception: failure ?? null,
        endedAt,
        identity: null,
      })
      .where('id', '=', queueId)
      .where('status', '=', 'queued')
      .execute();
    await this.tell(queueId);
  }

  /** Whether a type is one that goes to the queue, and so can be locked. */
  queues(typeKey: string): boolean {
    return this.queueable.has(typeKey);
  }

  /** The types that go to the queue, with the title key the screen translates: the choices of the list's type filter. */
  queueableTypes(): { type: string; title: string }[] {
    return [...this.queueable.keys()].map((type) => ({
      type,
      title: this.deps.registry().get(type)?.title ?? type,
    }));
  }

  /**
   * `is_locked` (`model/document.py:820-830`): the document is locked while a request of it is `queued`, unless somebody unlocked it by
   * hand or more than three hours have passed since it was made (the lock lapses; the row stays `queued`, as Frappe's lock file lapses
   * while its Submission Queue row stays `Queued`). The lock is the row, so it is the same in every process and ends with the job.
   */
  async lockOf(typeKey: string, id: string): Promise<DocumentLock | undefined> {
    if (!this.queueable.has(typeKey)) return undefined;
    const row = await this.connection.query
      .selectFrom(SUBMISSION_QUEUE_COLLECTION)
      .select(['id', 'action', 'createdAt'])
      .where('refType', '=', typeKey)
      .where('refId', '=', id)
      .where('status', '=', 'queued')
      .where('unlockedAt', 'is', null)
      .orderBy('createdAt', 'desc')
      .limit(1)
      .executeTakeFirst<Row>();
    if (!row) return undefined;
    const ageMs = Date.now() - at(row.createdAt);
    if (ageMs > LOCK_EXPIRY_MS) return undefined;
    return {
      queueId: str(row.id),
      action: str(row.action) as SubmissionAction,
      ageMs,
      unlockable: ageMs > LOCK_SOFT_EXPIRY_MS,
    };
  }

  /**
   * `check_if_locked` (:1110-1132): a save, a delete, a cancel or a step of a locked document is refused with "currently locked and
   * queued for execution, try again after some time"; after thirty minutes the refusal says it can be unlocked (`unlockable`, the
   * "Force Unlock" button). The job's own step runs inside `runQueuedStep` and is let through.
   */
  async assertUnlocked(typeKey: string, id: string): Promise<void> {
    if (insideQueuedStep()) return;
    const lock = await this.lockOf(typeKey, id);
    if (!lock) return;
    throw new DocumentError(
      'DOCUMENT_LOCKED',
      'This document is currently locked and queued for execution. Please try again after some time.',
      undefined,
      undefined,
      {
        queueId: lock.queueId,
        unlockable: lock.unlockable,
        action: lock.action,
      },
    );
  }

  /**
   * `unlock_document` (:4340-4344): takes the lock off the document, whatever its age (the page offers it after thirty minutes). The
   * request row stays `queued`; the job may still end it. Returns whether a lock was there.
   */
  async unlockDocument(
    userId: string,
    typeKey: string,
    id: string,
  ): Promise<boolean> {
    const result = await this.connection.query
      .updateTable(SUBMISSION_QUEUE_COLLECTION)
      .set({ unlockedAt: new Date().toISOString(), unlockedById: userId })
      .where('refType', '=', typeKey)
      .where('refId', '=', id)
      .where('status', '=', 'queued')
      .where('unlockedAt', 'is', null)
      .execute();
    return (result.updatedCount ?? 0) > 0;
  }

  /**
   * `unlock_doc` of the row (`submission_queue.py:155-165`): only a request that is still `queued` unlocks its document, and it unlocks
   * every request of the document (Frappe's own note). Returns false for a request that has ended.
   */
  async unlockRequest(userId: string, queueId: string): Promise<boolean> {
    const row = await this.connection.query
      .selectFrom(SUBMISSION_QUEUE_COLLECTION)
      .select(['refType', 'refId', 'status'])
      .where('id', '=', queueId)
      .executeTakeFirst<Row>();
    if (!row || str(row.status) !== 'queued') return false;
    await this.unlockDocument(userId, str(row.refType), str(row.refId));
    return true;
  }

  /** The columns of a row as the screens read them, with the lock it holds now. */
  private shaped(row: Row): SubmissionQueueView {
    const ageMs = Date.now() - at(row.createdAt);
    const queued = str(row.status) === 'queued';
    const locked = queued && !row.unlockedAt && ageMs <= LOCK_EXPIRY_MS;
    const type = this.deps.registry().get(str(row.refType));
    return {
      id: str(row.id),
      refType: str(row.refType),
      refId: str(row.refId),
      refLabel: str(row.refLabel) || null,
      action: str(row.action) as SubmissionAction,
      status: str(row.status) as SubmissionStatus,
      enqueuedById: str(row.enqueuedById),
      exception: str(row.exception) || null,
      createdAt: iso(row.createdAt),
      endedAt: row.endedAt ? iso(row.endedAt) : null,
      unlockedAt: row.unlockedAt ? iso(row.unlockedAt) : null,
      locked,
      path: this.queueable.get(str(row.refType))?.path(str(row.refId)) ?? '/',
      typeTitle: type?.title ?? str(row.refType),
    };
  }

  /** The requests, newest first, narrowed by type, number and state; `userId` keeps one person's own (Frappe's `if_owner`). */
  async list(filter: {
    readonly refType?: string;
    readonly refId?: string;
    readonly refLabel?: string;
    readonly status?: SubmissionStatus;
    readonly userId?: string;
    readonly limit: number;
    readonly offset: number;
  }): Promise<{ rows: SubmissionQueueView[]; hasMore: boolean }> {
    let query = this.connection.query
      .selectFrom(SUBMISSION_QUEUE_COLLECTION)
      .select([
        'id',
        'refType',
        'refId',
        'refLabel',
        'action',
        'status',
        'enqueuedById',
        'exception',
        'createdAt',
        'endedAt',
        'unlockedAt',
      ]);
    if (filter.refType) query = query.where('refType', '=', filter.refType);
    if (filter.refId) query = query.where('refId', '=', filter.refId);
    if (filter.refLabel) query = query.where('refLabel', '=', filter.refLabel);
    if (filter.status) query = query.where('status', '=', filter.status);
    if (filter.userId) query = query.where('enqueuedById', '=', filter.userId);
    const rows = await query
      .orderBy('createdAt', 'desc')
      .orderBy('id', 'desc')
      .limit(filter.limit + 1)
      .offset(filter.offset)
      .execute<Row>();
    return {
      rows: rows.slice(0, filter.limit).map((row) => this.shaped(row)),
      hasMore: rows.length > filter.limit,
    };
  }

  async get(queueId: string): Promise<SubmissionQueueView | undefined> {
    const row = await this.connection.query
      .selectFrom(SUBMISSION_QUEUE_COLLECTION)
      .select([
        'id',
        'refType',
        'refId',
        'refLabel',
        'action',
        'status',
        'enqueuedById',
        'exception',
        'createdAt',
        'endedAt',
        'unlockedAt',
      ])
      .where('id', '=', queueId)
      .executeTakeFirst<Row>();
    return row ? this.shaped(row) : undefined;
  }

  /**
   * `clear_old_logs` (`submission_queue.py:46-52`) with the seven days of `default_log_clearing_doctypes` (`hooks.py:647`): the
   * requests older than that go, ended or not. Returns how many.
   */
  async clearOld(days = SUBMISSION_RETENTION_DAYS): Promise<number> {
    const before = new Date(
      Date.now() - days * 24 * 60 * 60 * 1000,
    ).toISOString();
    const result = await this.connection.query
      .deleteFrom(SUBMISSION_QUEUE_COLLECTION)
      .where('createdAt', '<', before)
      .execute();
    return result.deletedCount ?? 0;
  }

  private keptOf(row: Row): {
    identity?: StoredIdentity;
    input: { reason?: string; expectVersion?: number };
  } {
    const raw = row.identity;
    const value = (typeof raw === 'string' ? JSON.parse(raw) : raw) as
      | (StoredIdentity & {
          input?: { reason?: string; expectVersion?: number };
        })
      | null;
    return {
      ...(value?.principal ? { identity: value } : {}),
      input: value?.input ?? {},
    };
  }

  /** `notify`: the person is told how it ended. The notice is kept out of the outcome: a notice that fails does not undo the step. */
  private async tell(queueId: string): Promise<void> {
    try {
      const row = await this.connection.query
        .selectFrom(SUBMISSION_QUEUE_COLLECTION)
        .selectAll()
        .where('id', '=', queueId)
        .executeTakeFirst<Row>();
      if (!row) return;
      const typeKey = str(row.refType);
      const config = this.queueable.get(typeKey);
      const type = this.deps.registry().get(typeKey);
      const t = await this.deps.translator(this.deps.locale);
      const translated = type ? t(type.title) : typeKey;
      const title =
        type && translated && translated !== type.title ? translated : typeKey;
      const elapsedSeconds = (at(row.endedAt) - at(row.createdAt)) / 1000;
      const path =
        str(row.status) === 'failed'
          ? `${SUBMISSION_QUEUE_PATH}/${str(row.id)}`
          : config
            ? config.path(str(row.refId))
            : '/';
      // `notify` (:129): ended within sixty seconds, the person who clicked is told at once on their screen, with a link to the
      // document (or, for a failure, to the request); later it goes to their Inbox.
      if (elapsedSeconds <= REALTIME_NOTICE_SECONDS && this.deps.publish) {
        const failed = str(row.status) === 'failed';
        const told = await this.deps
          .publish(str(row.enqueuedById), {
            queueId: str(row.id),
            status: failed ? 'failed' : 'finished',
            action: str(row.action) as SubmissionAction,
            refType: typeKey,
            refId: str(row.refId),
            number: str(row.refLabel) || null,
            typeTitle: title,
            titleKey: type?.title ?? typeKey,
            path,
            reason: str(row.exception),
          })
          .catch(() => false);
        if (told) return;
      }
      await this.deps.notify({
        row: {
          id: str(row.id),
          refType: typeKey,
          refId: str(row.refId),
          refLabel: str(row.refLabel) || null,
          action: str(row.action) as SubmissionAction,
          status: str(row.status) as SubmissionStatus,
          enqueuedById: str(row.enqueuedById),
          exception: str(row.exception) || null,
          createdAt: str(row.createdAt),
          endedAt: str(row.endedAt) || null,
        },
        typeTitle: title,
        titleKey: type?.title,
        path,
        reason: str(row.exception),
      });
    } catch (error) {
      this.deps.logger?.error(
        {
          queueId,
          error: error instanceof Error ? error.message : String(error),
        },
        'The notice of a queued submission was not sent',
      );
    }
  }
}

export const submissionQueueServiceToken: ServiceToken<SubmissionQueueService> =
  createServiceToken<SubmissionQueueService>('erp2/submission-queue-service');
