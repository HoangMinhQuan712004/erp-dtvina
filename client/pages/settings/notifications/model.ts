/**
 * System settings → Thông báo (docs/design/notification-settings.md): the shapes of `/api/notificationSettings/*` as
 * its "Hợp đồng API" section fixes them, and the page's rules that do not need React (content checks, sample
 * previews, the last-channel question, the history's labels), so the tests read them directly.
 */
import { ApiClientError } from '@nocobase/app-client';
import {
  BellRing,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  Inbox,
  ListChecks,
  Mail,
  Network,
  UserRound,
} from 'lucide-react';
import type { ComponentType } from 'react';

import type { Tone } from '#components/tone';

export type ChannelKey = 'inbox' | 'push' | 'email';
export const CHANNEL_KEYS: readonly ChannelKey[] = ['inbox', 'push', 'email'];

/** Text the server hands out: a plain string, or a key the browser translates in that namespace. */
export type Text =
  | string
  | {
      readonly ns: string;
      readonly key: string;
      readonly defaultValue: string;
    };

export interface Editor {
  readonly id: string;
  readonly name: string;
}

export interface ScenarioChannel {
  readonly supported: boolean;
  readonly required: boolean;
  readonly enabled: boolean;
  readonly overridden: boolean;
  readonly effective: boolean;
}

export type ScenarioGroup =
  'account' | 'approval' | 'assignment' | 'record' | 'excel' | 'system';

export interface Scenario {
  readonly id: string;
  readonly group: ScenarioGroup;
  readonly category: Text;
  readonly name: Text;
  readonly trigger: Text;
  readonly recipients: Text;
  readonly channels: Readonly<Record<ChannelKey, ScenarioChannel>>;
  readonly content: {
    readonly editable: boolean;
    readonly customized: boolean;
    readonly updatedAt: string | null;
    readonly updatedBy: Editor | null;
  };
}

export interface Channel {
  readonly channel: ChannelKey;
  readonly configured: boolean;
  readonly enabled: boolean;
  readonly provider: 'in-app' | 'web-push' | 'smtp' | 'resend' | 'email' | null;
  readonly scenarios: {
    readonly supported: number;
    readonly effective: number;
  };
  readonly devices?: { readonly mine: number; readonly total: number };
  readonly myAddress?: boolean;
  /** The whole company: enabled people the channel reaches, of all enabled people. */
  readonly recipients?: { readonly reached: number; readonly total: number };
  readonly updatedAt: string | null;
  readonly updatedBy: Editor | null;
}

/** `GET /notificationSettings/channels/push/reminder`: the reminder to turn on push, and whether it may go now. */
export interface PushReminderStatus {
  readonly configured: boolean;
  readonly withoutDevice: number;
  readonly lastSentAt: string | null;
  readonly lastCount: number | null;
  /** When the next reminder may go; null when one may go now. */
  readonly nextAt: string | null;
}

export interface ContentVariable {
  readonly name: string;
  readonly description: Text;
  readonly sample: string;
}

/** A part the system adds to the words, with the channels whose message carries it. */
export interface AppendedText {
  readonly text: Text;
  readonly channels: readonly ChannelKey[];
}

export interface ScenarioContent {
  readonly scenarioId: string;
  readonly editable: boolean;
  readonly locale: string;
  readonly title: string;
  readonly body: string;
  readonly default: { readonly title: string; readonly body: string };
  readonly customized: boolean;
  readonly updatedAt: string | null;
  readonly updatedBy: Editor | null;
  readonly variables: readonly ContentVariable[];
  readonly appended: readonly AppendedText[];
  readonly limits: {
    readonly title: number;
    readonly body: number;
    readonly titleWarn: number;
  };
  readonly preview: { readonly title: string; readonly body: string };
}

export type SkipReason =
  'NOT_CONFIGURED' | 'NOT_SUPPORTED' | 'NO_DEVICE' | 'NO_EMAIL';

export interface TestResult {
  readonly notificationId: string | null;
  readonly results: readonly {
    readonly channel: ChannelKey;
    readonly status: 'queued' | 'skipped';
    readonly reason?: SkipReason;
  }[];
}

// The plugin's log shapes (`GET /api/notifications/logs`, `@nocobase/app-plugin-notification`), as far as this page
// reads them. Recipients and message content are never part of them.
export type DeliveryStatus =
  | 'pending'
  | 'preparing'
  | 'submitting'
  | 'retrying'
  | 'accepted'
  | 'failed'
  | 'unknown';
export type LogStatus =
  'pending' | 'processing' | 'completed' | 'partial' | 'failed' | 'unknown';

export interface LogError {
  readonly message: string;
  readonly code?: string;
}

export interface NotificationAttempt {
  readonly id: string;
  readonly sequence: number;
  readonly providerType: string;
  readonly status: 'submitting' | 'accepted' | 'failed' | 'unknown';
  readonly startedAt: string;
  readonly finishedAt?: string;
  readonly error?: LogError;
}

export interface NotificationRetryAudit {
  readonly id: string;
  readonly resolution: {
    readonly reason: string;
    readonly requestedAt: string;
  };
  readonly createdAt: string;
}

export interface NotificationDelivery {
  readonly delivery: {
    readonly id: string;
    readonly channelName: string;
    readonly channelType: string;
    readonly providerType: string;
    readonly attemptCount: number;
    readonly status: DeliveryStatus;
    readonly nextRunAt?: string;
    readonly lastError?: LogError;
    readonly createdAt: string;
    readonly updatedAt: string;
  };
  readonly attempts: readonly NotificationAttempt[];
  readonly retryAudits?: readonly NotificationRetryAudit[];
}

export interface NotificationLog {
  readonly log: {
    readonly id: string;
    readonly sourceType: string;
    readonly sourceReferenceId?: string;
    readonly status: LogStatus;
    readonly createdAt: string;
    readonly updatedAt: string;
  };
  readonly deliveries: readonly NotificationDelivery[];
}

/**
 * One channel delivery as `GET /api/notificationSettings/history` lists it (notification-settings.md, "Lịch sử gửi"):
 * filtered and paged on the server, never with the recipient or the message.
 */
export interface HistoryEntry {
  readonly id: string;
  readonly notificationId: string;
  readonly sourceType: string;
  readonly sourceReferenceId: string | null;
  readonly channel: ChannelKey | null;
  readonly channelName: string;
  readonly channelType: string;
  readonly providerType: string;
  readonly status: DeliveryStatus;
  readonly attemptCount: number;
  readonly nextRunAt: string | null;
  readonly lastError: LogError | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface HistoryQuery {
  readonly sourceType?: string;
  readonly channel?: ChannelKey;
  readonly status?: DeliveryStatus;
  readonly tests?: 'true';
  readonly from?: string;
  readonly to?: string;
}

/** The module's pages, as the router sees them (the deployment base path is the router's). */
export const TYPES_PATH = '/settings/notifications/types';
export const CHANNELS_PATH = '/settings/notifications/channels';
export const HISTORY_PATH = '/settings/notifications/history';

export const SETTINGS_RESOURCE = {
  type: 'settings',
  id: 'notification.settings',
} as const;
export const LOGS_RESOURCE = { type: 'page', id: 'notification.logs' } as const;

const BASE = 'notificationSettings';
const part = (value: string) => encodeURIComponent(value);
export const paths = {
  scenarios: `${BASE}/scenarios`,
  scenarioChannel: (id: string, channel: ChannelKey) =>
    `${BASE}/scenarios/${part(id)}/channels/${channel}`,
  channels: `${BASE}/channels`,
  channel: (channel: ChannelKey) => `${BASE}/channels/${channel}`,
  content: (id: string) => `${BASE}/scenarios/${part(id)}/content`,
  scenarioTest: (id: string) => `${BASE}/scenarios/${part(id)}/test`,
  pushReminder: `${BASE}/channels/push/reminder`,
  channelTest: (channel: ChannelKey) => `${BASE}/channels/${channel}/test`,
  retry: (deliveryId: string) => `${BASE}/deliveries/${part(deliveryId)}/retry`,
  history: `${BASE}/history`,
  logs: 'notifications/logs',
  log: (id: string) => `notifications/logs/${part(id)}`,
} as const;

/** Each channel's icon and identity tone, the same in the matrix header, the drawer, the cards and the history. */
export const CHANNEL_LOOK: Readonly<
  Record<
    ChannelKey,
    {
      readonly icon: ComponentType<{ className?: string }>;
      readonly tone: Tone;
    }
  >
> = {
  // Blue, violet and teal as the drawing of Kênh gửi (cai-dat-5-man-v2, 05).
  inbox: { icon: Inbox, tone: 'blue' },
  push: { icon: BellRing, tone: 'violet' },
  email: { icon: Mail, tone: 'teal' },
};

/**
 * Each scenario group's tile: the tone of the part of the application that sends it (visual-language.md, "Phân hệ và
 * module hiện có": Người dùng blue, Quy trình lime, Excel teal). Phân việc and the record page have no module tone of
 * their own yet; they take orange and magenta, which no neighbour in this list uses.
 */
export const GROUP_LOOK: Readonly<
  Record<
    ScenarioGroup,
    {
      readonly icon: ComponentType<{ className?: string }>;
      readonly tone: Tone;
    }
  >
> = {
  account: { icon: UserRound, tone: 'blue' },
  approval: { icon: ListChecks, tone: 'lime' },
  assignment: { icon: Network, tone: 'orange' },
  record: { icon: FileText, tone: 'magenta' },
  excel: { icon: FileSpreadsheet, tone: 'teal' },
  system: { icon: HeartPulse, tone: 'rose' },
};
export const GROUP_ORDER: readonly ScenarioGroup[] = [
  'approval',
  'assignment',
  'record',
  'excel',
  'account',
  'system',
];

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** Server text in the interface language: a key in its namespace, its default text when that is not loaded. */
export function textOf(t: Translate, text: Text | undefined | null): string {
  if (text === undefined || text === null) return '';
  if (typeof text === 'string') return text;
  return t(text.key, { ns: text.ns, defaultValue: text.defaultValue });
}

// ---------------------------------------------------------------------------------------------------------------
// Content: `{{name}}` placeholders, checked by the same rules as the server's `checkContent`
// (server/notification-settings/content.ts, rewritten here rather than imported: the client never imports server/).

const PLACEHOLDER = /\{\{([^{}]*)\}\}/gu;
const NAME = /^[A-Za-z][A-Za-z0-9_]*$/u;
const VARIABLE = /\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/gu;

export type Segment =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'variable';
      readonly text: string;
      readonly name: string;
      readonly known: boolean;
    }
  | { readonly kind: 'broken'; readonly text: string };

/**
 * The text cut into plain runs, placeholders and broken braces, keeping every character, so the highlight layer of
 * an editor draws exactly the text the field holds.
 */
export function segmentsOf(
  text: string,
  known: ReadonlySet<string>,
): Segment[] {
  const segments: Segment[] = [];
  const plain = (value: string) => {
    if (!value) return;
    // A lone `{{` or `}}` outside a placeholder is a broken brace.
    const parts = value.split(/(\{\{|\}\})/u);
    for (const piece of parts) {
      if (!piece) continue;
      segments.push(
        piece === '{{' || piece === '}}'
          ? { kind: 'broken', text: piece }
          : { kind: 'text', text: piece },
      );
    }
  };
  let last = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    const start = match.index;
    plain(text.slice(last, start));
    const name = match[1];
    if (NAME.test(name))
      segments.push({
        kind: 'variable',
        text: match[0],
        name,
        known: known.has(name),
      });
    else segments.push({ kind: 'broken', text: match[0] });
    last = start + match[0].length;
  }
  plain(text.slice(last));
  return segments;
}

export type ContentField = 'title' | 'body';
export type IssueCode =
  | 'empty'
  | 'tooLong'
  | 'multiline'
  | 'unknownVariable'
  | 'brokenBraces'
  | 'html'
  | 'link'
  | 'titleCut'
  | 'missingSubject';
export interface ContentIssue {
  readonly code: IssueCode;
  /** An error blocks saving and sending the draft; a warning only informs. */
  readonly severity: 'error' | 'warning';
  readonly values?: Readonly<Record<string, string | number>>;
}

const HTML = /<\/?[A-Za-z!][^>]*>|&[A-Za-z]+;|&#\d+;/u;
const LINK = /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]+\.(?:com|net|org|vn|io)\b/iu;
/** The variables that name the document a notice is about; a text naming neither leaves the reader guessing. */
const SUBJECT_VARIABLES = ['number', 'type'];

/** Length as the server counts it: Unicode characters, not UTF-16 units. */
export function lengthOf(text: string): number {
  return [...text].length;
}

/**
 * The checks the server runs on `PUT …/content` and on a draft (docs/design/notification-settings.md, "Kiểm khi
 * lưu"; server reasons EMPTY, TOO_LONG, MULTILINE, UNKNOWN_VARIABLE, BROKEN_BRACES, HTML_NOT_ALLOWED,
 * LINK_NOT_ALLOWED), plus the page's two reminders: a long title on a phone and a text that names no document.
 */
export function checkContent(
  values: { readonly title: string; readonly body: string },
  content: Pick<ScenarioContent, 'variables' | 'limits'>,
): Record<ContentField, ContentIssue[]> {
  const known = new Set(content.variables.map((item) => item.name));
  const issues: Record<ContentField, ContentIssue[]> = { title: [], body: [] };
  for (const field of ['title', 'body'] as const) {
    const text = values[field];
    const list = issues[field];
    const limit = content.limits[field];
    if (!text.trim()) {
      list.push({ code: 'empty', severity: 'error' });
      continue;
    }
    const length = lengthOf(text);
    if (length > limit)
      list.push({
        code: 'tooLong',
        severity: 'error',
        values: { limit, count: length },
      });
    if (field === 'title' && /[\r\n]/u.test(text))
      list.push({ code: 'multiline', severity: 'error' });
    const unknown = [
      ...new Set([...text.matchAll(VARIABLE)].map((match) => match[1])),
    ].filter((name) => !known.has(name));
    if (unknown.length)
      list.push({
        code: 'unknownVariable',
        severity: 'error',
        values: { names: unknown.map((name) => `{{${name}}}`).join(', ') },
      });
    const rest = text.replace(VARIABLE, '');
    if (rest.includes('{{') || rest.includes('}}'))
      list.push({ code: 'brokenBraces', severity: 'error' });
    if (HTML.test(text)) list.push({ code: 'html', severity: 'error' });
    if (LINK.test(rest)) list.push({ code: 'link', severity: 'error' });
  }
  const titleLength = lengthOf(values.title);
  if (
    titleLength > content.limits.titleWarn &&
    titleLength <= content.limits.title
  )
    issues.title.push({
      code: 'titleCut',
      severity: 'warning',
      values: { count: content.limits.titleWarn },
    });
  const subjects = SUBJECT_VARIABLES.filter((name) => known.has(name));
  const used = `${values.title}\n${values.body}`;
  if (
    subjects.length > 0 &&
    !subjects.some((name) => used.includes(`{{${name}}}`))
  )
    issues.body.push({
      code: 'missingSubject',
      severity: 'warning',
      values: { names: subjects.map((name) => `{{${name}}}`).join(', ') },
    });
  return issues;
}

export function hasErrors(issues: Record<ContentField, ContentIssue[]>) {
  return [...issues.title, ...issues.body].some(
    (issue) => issue.severity === 'error',
  );
}

export interface SampleRun {
  readonly text: string;
  /** Came from a variable's sample, drawn tinted so the reader sees what the system fills in. */
  readonly filled: boolean;
}

/** The text with every known `{{name}}` replaced by its sample, in runs so a preview can tint what was filled in. */
export function sampleRuns(
  text: string,
  variables: readonly ContentVariable[],
): SampleRun[] {
  const samples = new Map(variables.map((item) => [item.name, item.sample]));
  return segmentsOf(text, new Set(samples.keys())).map((segment) =>
    segment.kind === 'variable' && segment.known
      ? { text: samples.get(segment.name) ?? '', filled: true }
      : { text: segment.text, filled: false },
  );
}

export function sampleText(
  text: string,
  variables: readonly ContentVariable[],
): string {
  return sampleRuns(text, variables)
    .map((run) => run.text)
    .join('');
}

/** How many characters of a push body a phone shows before it cuts (a lock-screen banner of about three lines). */
export const PUSH_BODY_VISIBLE = 120;

// ---------------------------------------------------------------------------------------------------------------
// Switches.

/** Whether a channel's switch can be changed on this scenario (a required channel or an off column cannot). */
export function lockedReason(
  scenario: Scenario,
  channel: ChannelKey,
  global: Channel | undefined,
): 'unsupported' | 'required' | 'notConfigured' | 'off' | null {
  const state = scenario.channels[channel];
  if (!state.supported) return 'unsupported';
  if (state.required) return 'required';
  if (global && !global.configured) return 'notConfigured';
  if (global && !global.enabled) return 'off';
  return null;
}

/** Turning this channel off leaves the scenario with no channel that still sends. */
export function isLastEffective(
  scenario: Scenario,
  channel: ChannelKey,
): boolean {
  if (!scenario.channels[channel].effective) return false;
  return CHANNEL_KEYS.every(
    (key) => key === channel || !scenario.channels[key].effective,
  );
}

/** Some channel this scenario could send through does not send now (switched off, globally off, not configured). */
export function hasChannelOff(scenario: Scenario): boolean {
  return CHANNEL_KEYS.some(
    (key) =>
      scenario.channels[key].supported && !scenario.channels[key].effective,
  );
}

/** The scenario with one switch changed, for showing the change before the server answers. */
export function withSwitch(
  scenario: Scenario,
  channel: ChannelKey,
  enabled: boolean,
  global: Channel | undefined,
): Scenario {
  const state = scenario.channels[channel];
  return {
    ...scenario,
    channels: {
      ...scenario.channels,
      [channel]: {
        ...state,
        enabled,
        effective:
          state.supported &&
          enabled &&
          (global ? global.enabled && global.configured : state.effective),
      },
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// History.

/** The channel a delivery went through, read from the plugin's channel type (and name, for a custom channel). */
export function channelOfDelivery(
  delivery: Pick<
    NotificationDelivery['delivery'],
    'channelName' | 'channelType'
  > & { readonly channel?: ChannelKey | null },
): ChannelKey | null {
  // A history row already carries the server's answer.
  if (delivery.channel !== undefined) return delivery.channel;
  const value = `${delivery.channelType} ${delivery.channelName}`.toLowerCase();
  if (/in-?app|inbox/u.test(value)) return 'inbox';
  if (/push/u.test(value)) return 'push';
  if (/mail|smtp|resend/u.test(value)) return 'email';
  return null;
}

export type StatusTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';
export const DELIVERY_TONES: Readonly<Record<DeliveryStatus, StatusTone>> = {
  pending: 'info',
  preparing: 'info',
  submitting: 'info',
  retrying: 'warning',
  accepted: 'success',
  failed: 'danger',
  unknown: 'neutral',
};
export const LOG_TONES: Readonly<Record<LogStatus, StatusTone>> = {
  pending: 'info',
  processing: 'info',
  completed: 'success',
  partial: 'warning',
  failed: 'danger',
  unknown: 'neutral',
};

/** A delivery's state has settled: nothing more will happen without a person. */
export function isSettled(status: DeliveryStatus): boolean {
  return status === 'accepted' || status === 'failed' || status === 'unknown';
}

export const TEST_SOURCE = 'notificationTest';

/** Older rows name the sending part instead of the scenario. */
const LEGACY_SOURCES: Readonly<Record<string, ScenarioGroup>> = {
  approval: 'approval',
  assignment: 'assignment',
  recordComment: 'record',
  'record-page': 'record',
  record: 'record',
  excel: 'excel',
  users: 'account',
};

/** The source types a group filter sends to the history: the group's kinds and the older rows' part names. */
export function sourceTypesOf(
  group: ScenarioGroup,
  scenarios: Iterable<Scenario>,
): string[] {
  return [
    ...[...scenarios]
      .filter((scenario) => scenario.group === group)
      .map((scenario) => scenario.id),
    ...Object.entries(LEGACY_SOURCES)
      .filter(([, value]) => value === group)
      .map(([name]) => name),
  ];
}

/** A day range picked as `yyyy-mm-dd` (either end may be empty), as the history's `from` (included) and `to` (excluded). */
export function historyRange(
  from: string,
  to: string,
): { readonly from?: string; readonly to?: string } {
  const start = (day: string, offset: number) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(day);
    if (!match) return undefined;
    const date = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]) + offset,
    );
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  };
  // Picked the wrong way round, the range still means the days between.
  const [low, high] = from && to && from > to ? [to, from] : [from, to];
  const first = start(low, 0);
  const end = start(high, 1);
  return {
    ...(first ? { from: first } : {}),
    ...(end ? { to: end } : {}),
  };
}

export type SourceLabel =
  | { readonly kind: 'scenario'; readonly scenario: Scenario }
  | {
      readonly kind: 'test';
      readonly scenario?: Scenario;
      readonly channel?: ChannelKey;
    }
  | { readonly kind: 'group'; readonly group: ScenarioGroup }
  | { readonly kind: 'raw'; readonly value: string };

/** What a log row is about: a scenario by its id, a test send, an older row's group, or the raw source. */
export function sourceOf(
  log: {
    readonly sourceType: string;
    readonly sourceReferenceId?: string | null;
  },
  scenarios: ReadonlyMap<string, Scenario>,
): SourceLabel {
  if (log.sourceType === TEST_SOURCE) {
    const reference = log.sourceReferenceId ?? '';
    if (reference.startsWith('channel:')) {
      const channel = reference.slice('channel:'.length);
      return {
        kind: 'test',
        channel: (CHANNEL_KEYS as readonly string[]).includes(channel)
          ? (channel as ChannelKey)
          : undefined,
      };
    }
    return { kind: 'test', scenario: scenarios.get(reference) };
  }
  const scenario = scenarios.get(log.sourceType);
  if (scenario) return { kind: 'scenario', scenario };
  const group = LEGACY_SOURCES[log.sourceType];
  if (group) return { kind: 'group', group };
  return { kind: 'raw', value: log.sourceType };
}

// ---------------------------------------------------------------------------------------------------------------
// Errors.

interface ErrorBody {
  readonly error?: {
    readonly reason?: string;
    readonly fieldViolations?: readonly {
      readonly field?: string;
      readonly reason?: string;
      readonly description?: string;
    }[];
    readonly metadata?: Readonly<Record<string, unknown>>;
  };
}

function bodyOf(error: unknown): ErrorBody['error'] | undefined {
  if (!(error instanceof ApiClientError)) return undefined;
  const payload = error.payload as ErrorBody | undefined;
  return payload && typeof payload === 'object' ? payload.error : undefined;
}

export function reasonOf(error: unknown): string | undefined {
  if (!(error instanceof ApiClientError)) return undefined;
  return error.reason ?? bodyOf(error)?.reason;
}

export function statusOf(error: unknown): number | undefined {
  return error instanceof ApiClientError ? error.status : undefined;
}

/** The server's field violations of an `INVALID_CONTENT`, by field (`title` / `body`). */
/** A rule the server says a saved title or body breaks (`fieldViolations` of a 400 `INVALID_CONTENT`). */
export interface ServerViolation {
  readonly code?: IssueCode;
  readonly description: string;
  /** `unknownVariable`: the names the field uses that the kind does not have (`metadata.unknownVariables`). */
  readonly names?: readonly string[];
}

/** The server's reasons, as the page's own issue codes, so its words are the page's in every language. */
const SERVER_REASONS: Readonly<Record<string, IssueCode>> = {
  EMPTY: 'empty',
  TOO_LONG: 'tooLong',
  MULTILINE: 'multiline',
  UNKNOWN_VARIABLE: 'unknownVariable',
  BROKEN_BRACES: 'brokenBraces',
  HTML_NOT_ALLOWED: 'html',
  LINK_NOT_ALLOWED: 'link',
};

export function violationsOf(
  error: unknown,
): Partial<Record<ContentField, ServerViolation[]>> {
  const body = bodyOf(error);
  const unknown = body?.metadata?.unknownVariables as
    Partial<Record<ContentField, unknown>> | undefined;
  const namesOf = (field: ContentField) => {
    const value = unknown?.[field];
    return Array.isArray(value)
      ? value.filter((name): name is string => typeof name === 'string')
      : [];
  };
  const result: Partial<Record<ContentField, ServerViolation[]>> = {};
  for (const item of body?.fieldViolations ?? []) {
    const field = item.field?.split('.').at(-1);
    if (field !== 'title' && field !== 'body') continue;
    const code = item.reason ? SERVER_REASONS[item.reason] : undefined;
    const names = code === 'unknownVariable' ? namesOf(field) : [];
    (result[field] ??= []).push({
      code,
      description: item.description ?? '',
      ...(names.length ? { names } : {}),
    });
  }
  return result;
}

/** Seconds until another test send is allowed, from a 429 `TEST_RATE_LIMITED`. */
export function retryAfterOf(error: unknown): number | undefined {
  if (statusOf(error) !== 429) return undefined;
  const value = bodyOf(error)?.metadata?.retryAfterSeconds;
  return typeof value === 'number' && value > 0 ? Math.ceil(value) : 60;
}
