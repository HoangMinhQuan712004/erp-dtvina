import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type {
  NotificationService,
  NotificationTemplateRegistry,
  NotificationTemplateText,
} from '@nocobase/app-plugin-notification/server';
import type { WebPushService } from '@nocobase/app-plugin-notification-web-push/server';
import { executeIdempotentMutation } from '@nocobase/app-server/router';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import type { I18nRuntime } from '@nocobase/i18n';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { ApprovalChannels, Translate } from '../approval/notify.js';
import type { AuditService } from '../audit/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';
import {
  CONTENT_LIMITS,
  checkContent,
  interpolate,
  variablesIn,
  type ContentField,
  type ContentViolation,
} from './content.js';
import {
  listHistory,
  type HistoryFilter,
  type HistoryPage,
} from './history.js';

/**
 * System settings › Thông báo (docs/design/notification-settings.md): which channel each kind of notification goes
 * through, a switch per channel for the whole application, the words of each kind, and test sends to oneself.
 *
 * - Each part of the application registers its kinds ({@link ScenarioSpec}): the channels its notifier builds a message
 *   for, which of them cannot be turned off, and, when its words may be rewritten, their locale keys and variables.
 * - `notificationChannelSettings` keeps the switches people changed (the default is on); `notificationContentOverrides`
 *   the rewritten words, one row per kind and language. Both are read into memory and read again after
 *   {@link SNAPSHOT_TTL_MS}, or at once in the process that changed them, so another process follows within seconds.
 * - A notifier asks {@link NotificationSettingsService.gate} just before it builds a notice; a notice already queued
 *   when a switch went off still goes. Its translator goes through {@link NotificationSettingsService.translator},
 *   which answers a rewritten key with the saved words, so sending, previews and tests read the same text.
 */

export const CHANNEL_KEYS = ['inbox', 'push', 'email'] as const;
export type ChannelKey = (typeof CHANNEL_KEYS)[number];

export const SCENARIO_GROUPS = [
  'account',
  'approval',
  'assignment',
  'record',
  'excel',
  'system',
] as const;
export type ScenarioGroup = (typeof SCENARIO_GROUPS)[number];

export const CHANNEL_SETTINGS_TABLE = 'notificationChannelSettings';
export const USER_CHOICES_TABLE = 'notificationUserChoices';

/** Kinds that do not go to a signed-in person's own notices (an invitee, an address typed into a request). */
const NOT_PERSONAL = [
  'users.',
  'erp2.accounting.',
  // Goes to a supplier, never to a person of the company.
  'erp2.purchasing.rfq',
] as const;

/** One kind as one person sees it: only the channels the administrator lets through, each with that person's choice. */
export interface PersonalKindView {
  readonly id: string;
  readonly group: ScenarioGroup;
  readonly category: Text;
  readonly name: Text;
  readonly trigger: Text;
  readonly channels: Partial<
    Record<
      ChannelKey,
      { readonly required: boolean; readonly enabled: boolean }
    >
  >;
}
export const CONTENT_OVERRIDES_TABLE = 'notificationContentOverrides';

/** The settings item of the module (notification-settings.md, "Quyền"). */
export const NOTIFICATION_SETTINGS = {
  id: 'notification.settings',
  actions: ['read', 'update', 'test'] as const,
} as const;

/** The source type of a test send in the notification log. */
export const TEST_SOURCE = 'notificationTest';

export const SNAPSHOT_TTL_MS = 5_000;
export const TEST_LIMIT = { count: 10, windowMs: 10 * 60_000 } as const;

export type Text = NotificationTemplateText;

export interface ScenarioVariable {
  readonly name: string;
  readonly description: Text;
  /** A synthetic value for previews and test sends: no real person or document. */
  readonly sample: string;
}

export interface AppendedText {
  readonly text: Text;
  readonly channels: readonly ChannelKey[];
}

export interface ScenarioContentSpec {
  readonly titleKey: string;
  readonly bodyKey: string;
  readonly variables: readonly ScenarioVariable[];
  /**
   * What the system adds to the words, shown faintly beside them ("(uỷ quyền từ …)", "Hạn …", the email link), each
   * with the channels whose message carries it.
   */
  readonly appended: readonly AppendedText[];
  /** The notice with the sample values, through the given translator (saved or draft words included). */
  readonly sample: (t: Translate) => { title: string; body: string };
}

export interface ScenarioSpec {
  readonly id: string;
  readonly group: ScenarioGroup;
  readonly category: Text;
  readonly name: Text;
  readonly trigger: Text;
  readonly recipients: Text;
  /** The channels the notifier builds a message for; the others are never used by this kind. */
  readonly channels: readonly ChannelKey[];
  /** Channels that cannot be turned off; they do not follow the application switch either (the invitation). */
  readonly required?: readonly ChannelKey[];
  /**
   * Channels a person has off until they turn them on. A row of `notificationUserChoices` means "not the default", so
   * for these it means on.
   */
  readonly optIn?: readonly ChannelKey[];
  /** Only system administrators ever receive it: nobody else is offered a switch for it. */
  readonly administratorsOnly?: boolean;
  /** Whether the channel is configured, for a kind that does not go through the application's channels. */
  readonly configured?: (channel: ChannelKey) => boolean;
  /** Absent: the words belong to their plugin (the invitation) and the test send reads its preview. */
  readonly content?: ScenarioContentSpec;
}

export interface Person {
  readonly id: string;
  readonly name: string;
}

export interface ScenarioChannelView {
  readonly supported: boolean;
  readonly required: boolean;
  readonly enabled: boolean;
  readonly overridden: boolean;
  readonly effective: boolean;
}

export interface ScenarioView {
  readonly id: string;
  readonly group: ScenarioGroup;
  readonly category: Text;
  readonly name: Text;
  readonly trigger: Text;
  readonly recipients: Text;
  readonly channels: Record<ChannelKey, ScenarioChannelView>;
  readonly content: {
    readonly editable: boolean;
    readonly customized: boolean;
    readonly updatedAt: string | null;
    readonly updatedBy: Person | null;
  };
}

export interface ChannelView {
  readonly channel: ChannelKey;
  readonly configured: boolean;
  readonly enabled: boolean;
  readonly provider: string | null;
  readonly scenarios: {
    readonly supported: number;
    readonly effective: number;
  };
  readonly devices?: { readonly mine: number; readonly total: number };
  readonly myAddress?: boolean;
  /**
   * The whole company, never only the caller: how many enabled people this channel reaches out of all enabled people
   * (Inbox: everyone; push: with at least one enabled device; email: with an address).
   */
  readonly recipients?: { readonly reached: number; readonly total: number };
  readonly updatedAt: string | null;
  readonly updatedBy: Person | null;
}

export interface ScenarioContentView {
  readonly scenarioId: string;
  readonly editable: boolean;
  readonly locale: string;
  readonly title: string;
  readonly body: string;
  readonly default: { readonly title: string; readonly body: string };
  readonly customized: boolean;
  readonly updatedAt: string | null;
  readonly updatedBy: Person | null;
  readonly variables: readonly ScenarioVariable[];
  readonly appended: readonly AppendedText[];
  readonly limits: typeof CONTENT_LIMITS;
  readonly preview: { readonly title: string; readonly body: string };
}

export type TestSkipReason =
  'NOT_CONFIGURED' | 'NOT_SUPPORTED' | 'NO_DEVICE' | 'NO_EMAIL';

export interface TestResult {
  readonly notificationId: string | null;
  readonly results: readonly {
    readonly channel: ChannelKey;
    readonly status: 'queued' | 'skipped';
    readonly reason?: TestSkipReason;
  }[];
}

export type NotificationSettingsErrorReason =
  | 'SCENARIO_NOT_FOUND'
  | 'CHANNEL_NOT_SUPPORTED'
  | 'CHANNEL_REQUIRED'
  | 'CONTENT_NOT_EDITABLE'
  | 'INVALID_CONTENT'
  | 'TEST_RATE_LIMITED'
  | 'DELIVERY_NOT_FOUND'
  | 'DELIVERY_NOT_RETRYABLE'
  | 'PUSH_NOT_CONFIGURED'
  | 'NOTHING_TO_REMIND'
  | 'REMINDER_RATE_LIMITED';

export class NotificationSettingsError extends Error {
  constructor(
    readonly reason: NotificationSettingsErrorReason,
    message: string,
    readonly details: {
      readonly violations?: readonly ContentViolation[];
      /** `INVALID_CONTENT`: the names a field uses that the kind does not have, so the page can name them. */
      readonly unknownVariables?: Partial<Record<ContentField, string[]>>;
      readonly retryAfterSeconds?: number;
    } = {},
  ) {
    super(message);
    this.name = 'NotificationSettingsError';
  }
}

export interface NotificationSettingsCaller {
  readonly userId: string;
}

interface SwitchRow {
  readonly scope: 'channel' | 'scenario';
  readonly scenarioId: string;
  readonly channel: ChannelKey;
  readonly enabled: boolean;
  readonly updatedById: string | null;
  readonly updatedAt: Date;
}

interface ContentRow {
  readonly scenarioId: string;
  readonly locale: string;
  readonly title: string;
  readonly body: string;
  readonly updatedById: string | null;
  readonly updatedAt: Date;
}

interface Snapshot {
  readonly at: number;
  readonly switches: ReadonlyMap<string, SwitchRow>;
  readonly contents: ReadonlyMap<string, ContentRow>;
}

const switchKey = (scope: string, scenarioId: string, channel: string) =>
  `${scope}\u0000${scenarioId}\u0000${channel}`;
const contentKey = (scenarioId: string, locale: string) =>
  `${scenarioId}\u0000${locale}`;

export interface NotificationSettingsDependencies {
  readonly database: DatabaseManager;
  readonly appName: string;
  readonly locale: string;
  /** The configured channel names by kind (`channelsOf`). */
  readonly channels: ApprovalChannels;
  /** The configured type of each channel name (`in-app`, `web-push`, `smtp`, …), for the channel cards. */
  readonly providerOf: (name: string) => string | null;
  readonly basePath: string;
  readonly publicOrigin?: string;
  readonly i18n: () => I18nRuntime | undefined;
  readonly notifications: () => NotificationService | undefined;
  readonly webPush: () => WebPushService | undefined;
  readonly users: () => UserAdministrationService | undefined;
  /** Whether the person is a system administrator (`administratorsOnly` kinds). */
  readonly administrator?: (userId: string) => Promise<boolean>;
  /** Every account of the directory, for the per-channel counts of the whole company. */
  readonly directory?: () => Promise<
    readonly { id: string; email: string; disabled: boolean }[]
  >;
  readonly audit: () => AuditService | undefined;
  readonly templates: () => NotificationTemplateRegistry | undefined;
  readonly logger?: { warn(bindings: object, message: string): void };
  readonly now?: () => number;
}

export class NotificationSettingsService {
  private readonly specs = new Map<string, ScenarioSpec>();
  /** Locale key → the kind and field it is the words of. */
  private readonly keys = new Map<
    string,
    { scenarioId: string; field: 'title' | 'body' }
  >();
  private snapshotCache?: Snapshot;
  private loading?: Promise<Snapshot>;
  private readonly tests = new Map<string, number[]>();

  constructor(private readonly deps: NotificationSettingsDependencies) {}

  get locale(): string {
    return this.deps.locale;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  /** Adds a kind; the returned function takes it away again (provider shutdown). */
  register(spec: ScenarioSpec): () => void {
    this.specs.set(spec.id, spec);
    if (spec.content) {
      this.keys.set(spec.content.titleKey, {
        scenarioId: spec.id,
        field: 'title',
      });
      this.keys.set(spec.content.bodyKey, {
        scenarioId: spec.id,
        field: 'body',
      });
    }
    return () => {
      if (this.specs.get(spec.id) !== spec) return;
      this.specs.delete(spec.id);
      if (spec.content) {
        this.keys.delete(spec.content.titleKey);
        this.keys.delete(spec.content.bodyKey);
      }
    };
  }

  scenarios(): readonly ScenarioSpec[] {
    const order = (spec: ScenarioSpec) => SCENARIO_GROUPS.indexOf(spec.group);
    return [...this.specs.values()].sort((a, b) => order(a) - order(b));
  }

  private spec(id: string): ScenarioSpec {
    const spec = this.specs.get(id);
    if (!spec)
      throw new NotificationSettingsError(
        'SCENARIO_NOT_FOUND',
        `There is no notification kind ${id}.`,
      );
    return spec;
  }

  /** Forgets what was read, so the next question reads the tables again (after a change in this process). */
  invalidate(): void {
    this.snapshotCache = undefined;
  }

  private async snapshot(): Promise<Snapshot> {
    const cached = this.snapshotCache;
    if (cached && this.now() - cached.at < SNAPSHOT_TTL_MS) return cached;
    this.loading ??= this.load().finally(() => {
      this.loading = undefined;
    });
    return this.loading;
  }

  private async load(): Promise<Snapshot> {
    const connection = this.deps.database.connection();
    const at = this.now();
    try {
      const [switches, contents] = await Promise.all([
        connection.query
          .selectFrom(CHANNEL_SETTINGS_TABLE)
          .selectAll()
          .execute<Record<string, unknown>>(),
        connection.query
          .selectFrom(CONTENT_OVERRIDES_TABLE)
          .selectAll()
          .execute<Record<string, unknown>>(),
      ]);
      const snapshot: Snapshot = {
        at,
        switches: new Map(
          switches.map((row) => {
            const value = switchRowOf(row);
            return [
              switchKey(value.scope, value.scenarioId, value.channel),
              value,
            ];
          }),
        ),
        contents: new Map(
          contents.map((row) => {
            const value = contentRowOf(row);
            return [contentKey(value.scenarioId, value.locale), value];
          }),
        ),
      };
      this.snapshotCache = snapshot;
      return snapshot;
    } catch (error) {
      // The tables are missing or unreadable: send as by default rather than lose notices.
      this.deps.logger?.warn(
        { error: (error as Error).message },
        'notification settings unreadable; using defaults',
      );
      const empty: Snapshot = { at, switches: new Map(), contents: new Map() };
      this.snapshotCache = empty;
      return empty;
    }
  }

  private static enabledIn(
    snapshot: Snapshot,
    scope: 'channel' | 'scenario',
    scenarioId: string,
    channel: ChannelKey,
  ): boolean {
    return (
      snapshot.switches.get(switchKey(scope, scenarioId, channel))?.enabled ??
      true
    );
  }

  private configured(spec: ScenarioSpec | undefined, channel: ChannelKey) {
    return spec?.configured
      ? spec.configured(channel)
      : !!this.deps.channels[channel];
  }

  /**
   * Which channels a notice of this kind goes through now: built for it, its switch on and the application's switch
   * on. A required channel ignores both switches. A kind nobody registered goes everywhere, as before this module.
   */
  async gate(
    scenarioId: string,
    userId?: string,
  ): Promise<Record<ChannelKey, boolean>> {
    const spec = this.specs.get(scenarioId);
    const snapshot = await this.snapshot();
    const result = { inbox: true, push: true, email: true };
    if (!spec) return result;
    for (const channel of CHANNEL_KEYS)
      result[channel] = this.channelState(spec, snapshot, channel).effective;
    // The person's own choice for a channel the kind does not require. A failed read keeps the default.
    if (userId) {
      const chosen = await this.choices(userId, scenarioId).catch(
        () => new Set<ChannelKey>(),
      );
      for (const channel of CHANNEL_KEYS)
        if (
          !spec.required?.includes(channel) &&
          chosen.has(channel) !== !!spec.optIn?.includes(channel)
        )
          result[channel] = false;
    }
    return result;
  }

  private async choices(
    userId: string,
    scenarioId: string,
  ): Promise<Set<ChannelKey>> {
    const rows = await this.deps.database
      .connection()
      .query.selectFrom(USER_CHOICES_TABLE)
      .selectAll()
      .where('userId', '=', userId)
      .where('scenarioId', '=', scenarioId)
      .execute<Record<string, unknown>>();
    return new Set(rows.map((row) => String(row.channel) as ChannelKey));
  }

  /** Every kind that can reach this person, with their switches; a channel the administrator closed is left out. */
  async personalKinds(userId: string): Promise<PersonalKindView[]> {
    const snapshot = await this.snapshot();
    const rows = await this.deps.database
      .connection()
      .query.selectFrom(USER_CHOICES_TABLE)
      .selectAll()
      .where('userId', '=', userId)
      .execute<Record<string, unknown>>();
    const chosen = new Set(
      rows.map((row) => `${String(row.scenarioId)}|${String(row.channel)}`),
    );
    const administrator = (await this.deps.administrator?.(userId)) ?? false;
    const result: PersonalKindView[] = [];
    for (const spec of this.scenarios()) {
      if (NOT_PERSONAL.some((prefix) => spec.id.startsWith(prefix))) continue;
      if (spec.administratorsOnly && !administrator) continue;
      const channels: PersonalKindView['channels'] = {};
      for (const channel of CHANNEL_KEYS) {
        const state = this.channelState(spec, snapshot, channel);
        if (!state.supported || !state.effective) continue;
        channels[channel] = {
          required: state.required,
          enabled:
            state.required ||
            chosen.has(`${spec.id}|${channel}`) ===
              !!spec.optIn?.includes(channel),
        };
      }
      if (!Object.keys(channels).length) continue;
      result.push({
        id: spec.id,
        group: spec.group,
        category: spec.category,
        name: spec.name,
        trigger: spec.trigger,
        channels,
      });
    }
    return result;
  }

  /** Turn one channel of one kind on or off for this person. */
  async setPersonalChoice(
    userId: string,
    scenarioId: string,
    channel: ChannelKey,
    enabled: boolean,
  ): Promise<PersonalKindView> {
    const spec = this.spec(scenarioId);
    if (
      NOT_PERSONAL.some((prefix) => spec.id.startsWith(prefix)) ||
      !spec.channels.includes(channel)
    )
      throw new NotificationSettingsError(
        'CHANNEL_NOT_SUPPORTED',
        `${scenarioId} does not use ${channel} for a person.`,
      );
    if (spec.required?.includes(channel))
      throw new NotificationSettingsError(
        'CHANNEL_REQUIRED',
        `${scenarioId} cannot go without ${channel}.`,
      );
    const connection = this.deps.database.connection();
    await connection.query
      .deleteFrom(USER_CHOICES_TABLE)
      .where('userId', '=', userId)
      .where('scenarioId', '=', scenarioId)
      .where('channel', '=', channel)
      .execute();
    // A row only where the choice differs from the kind's default.
    if (enabled === !!spec.optIn?.includes(channel))
      await connection.query
        .insertInto(USER_CHOICES_TABLE)
        .values({
          userId,
          scenarioId,
          channel,
          updatedAt: new Date(this.now()),
        })
        .execute();
    const kind = (await this.personalKinds(userId)).find(
      (item) => item.id === scenarioId,
    );
    if (!kind)
      throw new NotificationSettingsError(
        'CHANNEL_NOT_SUPPORTED',
        `${scenarioId} is closed for ${channel}.`,
      );
    return kind;
  }

  private channelState(
    spec: ScenarioSpec,
    snapshot: Snapshot,
    channel: ChannelKey,
  ): ScenarioChannelView {
    const supported = spec.channels.includes(channel);
    const required = supported && !!spec.required?.includes(channel);
    const row = snapshot.switches.get(switchKey('scenario', spec.id, channel));
    const enabled = required || (row?.enabled ?? true);
    const global =
      required ||
      NotificationSettingsService.enabledIn(snapshot, 'channel', '', channel);
    return {
      supported,
      required,
      enabled: supported && enabled,
      overridden: supported && !required && !!row && row.enabled !== true,
      effective:
        supported && enabled && global && this.configured(spec, channel),
    };
  }

  /**
   * The translator a notifier sends with: a key that is the words of a rewritten kind answers with the saved words (or
   * `draft`, for a test of unsaved words), the others with `base`. Saved words that no longer pass the checks (a
   * variable a later release removed) are skipped, so the default words go out instead of a broken text.
   */
  async translator(
    base: Translate,
    locale: string,
    draft?: {
      readonly scenarioId: string;
      readonly title: string;
      readonly body: string;
    },
  ): Promise<Translate> {
    const snapshot = await this.snapshot();
    return (key, variables) => {
      const hit = this.keys.get(key);
      if (hit) {
        const text =
          draft && draft.scenarioId === hit.scenarioId
            ? draft[hit.field]
            : this.usable(snapshot, hit.scenarioId, locale)?.[hit.field];
        if (text !== undefined) return interpolate(text, variables ?? {});
      }
      return base(key, variables);
    };
  }

  private usable(
    snapshot: Snapshot,
    scenarioId: string,
    locale: string,
  ): ContentRow | undefined {
    const row = snapshot.contents.get(contentKey(scenarioId, locale));
    const spec = this.specs.get(scenarioId);
    if (!row || !spec?.content) return undefined;
    const names = new Set(spec.content.variables.map((item) => item.name));
    if (checkContent(row, names).length) {
      this.deps.logger?.warn(
        { scenarioId, locale },
        'saved notification words no longer valid; sending the default words',
      );
      return undefined;
    }
    return row;
  }

  /** The translator of the message language, without saved words. */
  private async baseTranslator(locale = this.deps.locale): Promise<Translate> {
    const i18n = this.deps.i18n();
    if (!i18n) return (key) => key;
    await i18n.ensureLocaleLoaded(locale);
    const t = i18n.i18n.getFixedT(locale, APP_NAMESPACE);
    return (key, variables) =>
      String(
        t(key, { ...(variables ?? {}), interpolation: { escapeValue: false } }),
      );
  }

  /** The default words of a key, with their `{{variables}}` as written. */
  private async rawText(key: string, locale = this.deps.locale) {
    const i18n = this.deps.i18n();
    if (!i18n) return key;
    await i18n.ensureLocaleLoaded(locale);
    const read = (lng: string) => {
      const value = i18n.i18n.getResource(lng, APP_NAMESPACE, key) as unknown;
      return typeof value === 'string' ? value : undefined;
    };
    return read(locale) ?? read('en-US') ?? key;
  }

  private async people(
    ids: readonly (string | null | undefined)[],
  ): Promise<Map<string, Person>> {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    const names = new Map<string, Person>();
    const users = this.deps.users();
    if (!users || !wanted.length) return names;
    const page = await users.list({
      userIds: wanted,
      pageSize: wanted.length,
      kind: 'all',
    });
    for (const user of page.items)
      names.set(user.id, { id: user.id, name: user.name });
    for (const id of wanted)
      if (!names.has(id)) names.set(id, { id, name: id });
    return names;
  }

  async listScenarios(): Promise<ScenarioView[]> {
    const snapshot = await this.snapshot();
    const specs = this.scenarios();
    const people = await this.people(
      specs.map(
        (spec) =>
          snapshot.contents.get(contentKey(spec.id, this.deps.locale))
            ?.updatedById,
      ),
    );
    return specs.map((spec) => this.scenarioView(spec, snapshot, people));
  }

  async scenario(id: string): Promise<ScenarioView> {
    const spec = this.spec(id);
    const snapshot = await this.snapshot();
    const people = await this.people([
      snapshot.contents.get(contentKey(spec.id, this.deps.locale))?.updatedById,
    ]);
    return this.scenarioView(spec, snapshot, people);
  }

  private scenarioView(
    spec: ScenarioSpec,
    snapshot: Snapshot,
    people: ReadonlyMap<string, Person>,
  ): ScenarioView {
    const row = spec.content
      ? snapshot.contents.get(contentKey(spec.id, this.deps.locale))
      : undefined;
    return {
      id: spec.id,
      group: spec.group,
      category: spec.category,
      name: spec.name,
      trigger: spec.trigger,
      recipients: spec.recipients,
      channels: Object.fromEntries(
        CHANNEL_KEYS.map((channel) => [
          channel,
          this.channelState(spec, snapshot, channel),
        ]),
      ) as Record<ChannelKey, ScenarioChannelView>,
      content: {
        editable: !!spec.content,
        customized: !!row,
        updatedAt: row ? row.updatedAt.toISOString() : null,
        updatedBy: row?.updatedById
          ? (people.get(row.updatedById) ?? null)
          : null,
      },
    };
  }

  async listChannels(
    caller: NotificationSettingsCaller,
  ): Promise<ChannelView[]> {
    const views: ChannelView[] = [];
    for (const channel of CHANNEL_KEYS)
      views.push(await this.channel(caller, channel));
    return views;
  }

  async channel(
    caller: NotificationSettingsCaller,
    channel: ChannelKey,
  ): Promise<ChannelView> {
    const snapshot = await this.snapshot();
    const name = this.deps.channels[channel];
    const row = snapshot.switches.get(switchKey('channel', '', channel));
    const specs = this.scenarios();
    const states = specs.map((spec) =>
      this.channelState(spec, snapshot, channel),
    );
    const people = await this.people([row?.updatedById]);
    const view: {
      -readonly [K in keyof ChannelView]: ChannelView[K];
    } = {
      channel,
      configured: !!name,
      enabled: row?.enabled ?? true,
      provider: name ? this.deps.providerOf(name) : null,
      scenarios: {
        supported: states.filter((state) => state.supported).length,
        effective: states.filter((state) => state.effective).length,
      },
      updatedAt: row ? row.updatedAt.toISOString() : null,
      updatedBy: row?.updatedById
        ? (people.get(row.updatedById) ?? null)
        : null,
    };
    if (channel === 'push') {
      const subscriptions = this.deps.webPush()?.subscriptions;
      const [mine, all] = subscriptions?.ready
        ? await Promise.all([
            subscriptions.forUser(caller.userId).catch(() => []),
            subscriptions.enabled().catch(() => []),
          ])
        : [[], []];
      view.devices = {
        mine: mine.filter((device) => device.enabled).length,
        total: all.length,
      };
      const owners = new Set(all.map((device) => device.userId));
      const active = await this.activePeople();
      if (active)
        view.recipients = {
          reached: active.filter((person) => owners.has(person.id)).length,
          total: active.length,
        };
    }
    if (channel === 'email') {
      view.myAddress = !!(await this.addressOf(caller.userId));
      const active = await this.activePeople();
      if (active)
        view.recipients = {
          reached: active.filter((person) => person.email.trim()).length,
          total: active.length,
        };
    }
    if (channel === 'inbox') {
      const active = await this.activePeople();
      if (active)
        view.recipients = { reached: active.length, total: active.length };
    }
    return view;
  }

  private async activePeople() {
    const people = await this.deps.directory?.();
    return people?.filter((person) => !person.disabled);
  }

  private async addressOf(userId: string): Promise<string | undefined> {
    const user = await this.deps.users()?.get(userId);
    return user?.email && !user.disabledAt ? user.email : undefined;
  }

  private principal(caller: NotificationSettingsCaller): string {
    return `${this.deps.appName}:${caller.userId}`;
  }

  /** Writes one switch, its audit row and its receipt in one transaction. */
  private async writeSwitch(
    caller: NotificationSettingsCaller,
    operationKey: string,
    input: {
      readonly scope: 'channel' | 'scenario';
      readonly scenarioId: string;
      readonly channel: ChannelKey;
      readonly enabled: boolean;
    },
  ): Promise<boolean> {
    const snapshot = await this.snapshot();
    const before =
      snapshot.switches.get(
        switchKey(input.scope, input.scenarioId, input.channel),
      )?.enabled ?? true;
    const result = await executeIdempotentMutation<{ enabled: boolean }>({
      connection: this.deps.database.connection(),
      key: operationKey,
      principal: this.principal(caller),
      operation: `notificationSettings.switch:${input.scope}:${input.scenarioId}:${input.channel}`,
      input: { enabled: input.enabled },
      // The route checked `update` for this attempt and for a replay alike.
      authorize: () => undefined,
      authorizeReplay: () => undefined,
      execute: async (tx: DatabaseConnection) => {
        await tx.query
          .deleteFrom(CHANNEL_SETTINGS_TABLE)
          .where('scope', '=', input.scope)
          .where('scenarioId', '=', input.scenarioId)
          .where('channel', '=', input.channel)
          .execute();
        await tx.query
          .insertInto(CHANNEL_SETTINGS_TABLE)
          .values({
            scope: input.scope,
            scenarioId: input.scenarioId,
            channel: input.channel,
            enabled: input.enabled,
            updatedById: caller.userId,
            updatedAt: new Date(this.now()),
          })
          .execute();
        if (before !== input.enabled)
          await this.deps.audit()?.record(tx, {
            category: 'admin',
            action:
              input.scope === 'channel'
                ? 'notification.channelSwitch'
                : 'notification.scenarioSwitch',
            objectType: 'notification.settings',
            objectId:
              input.scope === 'channel'
                ? `channel:${input.channel}`
                : `${input.scenarioId}:${input.channel}`,
            objectLabel:
              input.scope === 'channel'
                ? input.channel
                : `${input.scenarioId} › ${input.channel}`,
            changes: {
              fields: { enabled: { from: before, to: input.enabled } },
            },
          });
        return { enabled: input.enabled };
      },
    });
    this.invalidate();
    return result.replayed;
  }

  async setScenarioChannel(
    caller: NotificationSettingsCaller,
    scenarioId: string,
    channel: ChannelKey,
    enabled: boolean,
    operationKey: string,
  ): Promise<{ scenario: ScenarioView; replayed: boolean }> {
    const spec = this.spec(scenarioId);
    if (!spec.channels.includes(channel))
      throw new NotificationSettingsError(
        'CHANNEL_NOT_SUPPORTED',
        `${scenarioId} never goes through ${channel}.`,
      );
    if (spec.required?.includes(channel))
      throw new NotificationSettingsError(
        'CHANNEL_REQUIRED',
        `${scenarioId} always goes through ${channel}.`,
      );
    const replayed = await this.writeSwitch(caller, operationKey, {
      scope: 'scenario',
      scenarioId,
      channel,
      enabled,
    });
    return { scenario: await this.scenario(scenarioId), replayed };
  }

  async setChannel(
    caller: NotificationSettingsCaller,
    channel: ChannelKey,
    enabled: boolean,
    operationKey: string,
  ): Promise<{ channel: ChannelView; replayed: boolean }> {
    const replayed = await this.writeSwitch(caller, operationKey, {
      scope: 'channel',
      scenarioId: '',
      channel,
      enabled,
    });
    return { channel: await this.channel(caller, channel), replayed };
  }

  private editable(id: string): ScenarioSpec & {
    content: ScenarioContentSpec;
  } {
    const spec = this.spec(id);
    if (!spec.content)
      throw new NotificationSettingsError(
        'CONTENT_NOT_EDITABLE',
        `The words of ${id} belong to its plugin.`,
      );
    return spec as ScenarioSpec & { content: ScenarioContentSpec };
  }

  async content(id: string): Promise<ScenarioContentView> {
    const spec = this.editable(id);
    const locale = this.deps.locale;
    const snapshot = await this.snapshot();
    const row = snapshot.contents.get(contentKey(id, locale));
    const defaults = {
      title: await this.rawText(spec.content.titleKey, locale),
      body: await this.rawText(spec.content.bodyKey, locale),
    };
    const people = await this.people([row?.updatedById]);
    const t = await this.translator(await this.baseTranslator(locale), locale);
    return {
      scenarioId: id,
      editable: true,
      locale,
      title: row?.title ?? defaults.title,
      body: row?.body ?? defaults.body,
      default: defaults,
      customized: !!row,
      updatedAt: row ? row.updatedAt.toISOString() : null,
      updatedBy: row?.updatedById
        ? (people.get(row.updatedById) ?? null)
        : null,
      variables: spec.content.variables,
      appended: spec.content.appended,
      limits: CONTENT_LIMITS,
      preview: spec.content.sample(t),
    };
  }

  private checked(
    spec: ScenarioSpec & { content: ScenarioContentSpec },
    input: { readonly title: string; readonly body: string },
  ): void {
    const known = new Set(spec.content.variables.map((item) => item.name));
    const violations = checkContent(input, known);
    if (!violations.length) return;
    const unknownVariables: Partial<Record<ContentField, string[]>> = {};
    for (const field of ['title', 'body'] as const) {
      const names = variablesIn(input[field]).filter(
        (name) => !known.has(name),
      );
      if (names.length) unknownVariables[field] = names;
    }
    throw new NotificationSettingsError(
      'INVALID_CONTENT',
      'The words do not pass the checks.',
      {
        violations,
        ...(Object.keys(unknownVariables).length ? { unknownVariables } : {}),
      },
    );
  }

  async setContent(
    caller: NotificationSettingsCaller,
    id: string,
    input: { readonly title: string; readonly body: string },
    operationKey: string,
  ): Promise<{ content: ScenarioContentView; replayed: boolean }> {
    const spec = this.editable(id);
    this.checked(spec, input);
    const locale = this.deps.locale;
    const before = (await this.snapshot()).contents.get(contentKey(id, locale));
    const result = await executeIdempotentMutation<{ saved: true }>({
      connection: this.deps.database.connection(),
      key: operationKey,
      principal: this.principal(caller),
      operation: `notificationSettings.content:${id}:${locale}`,
      input,
      authorize: () => undefined,
      authorizeReplay: () => undefined,
      execute: async (tx: DatabaseConnection) => {
        await tx.query
          .deleteFrom(CONTENT_OVERRIDES_TABLE)
          .where('scenarioId', '=', id)
          .where('locale', '=', locale)
          .execute();
        await tx.query
          .insertInto(CONTENT_OVERRIDES_TABLE)
          .values({
            scenarioId: id,
            locale,
            title: input.title,
            body: input.body,
            updatedById: caller.userId,
            updatedAt: new Date(this.now()),
          })
          .execute();
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'notification.contentUpdate',
          objectType: 'notification.settings',
          objectId: `${id}:content`,
          objectLabel: id,
          changes: {
            fields: {
              title: {
                from: before?.title ?? null,
                to: input.title,
              },
              body: { from: before?.body ?? null, to: input.body },
            },
          },
        });
        return { saved: true };
      },
    });
    this.invalidate();
    return { content: await this.content(id), replayed: result.replayed };
  }

  async resetContent(
    caller: NotificationSettingsCaller,
    id: string,
    operationKey: string,
  ): Promise<{ content: ScenarioContentView; replayed: boolean }> {
    this.editable(id);
    const locale = this.deps.locale;
    const before = (await this.snapshot()).contents.get(contentKey(id, locale));
    const result = await executeIdempotentMutation<{ reset: true }>({
      connection: this.deps.database.connection(),
      key: operationKey,
      principal: this.principal(caller),
      operation: `notificationSettings.contentReset:${id}:${locale}`,
      input: {},
      authorize: () => undefined,
      authorizeReplay: () => undefined,
      execute: async (tx: DatabaseConnection) => {
        await tx.query
          .deleteFrom(CONTENT_OVERRIDES_TABLE)
          .where('scenarioId', '=', id)
          .where('locale', '=', locale)
          .execute();
        if (before)
          await this.deps.audit()?.record(tx, {
            category: 'admin',
            action: 'notification.contentReset',
            objectType: 'notification.settings',
            objectId: `${id}:content`,
            objectLabel: id,
            changes: {
              fields: {
                title: { from: before.title, to: null },
                body: { from: before.body, to: null },
              },
            },
          });
        return { reset: true };
      },
    });
    this.invalidate();
    return { content: await this.content(id), replayed: result.replayed };
  }

  /** At most {@link TEST_LIMIT} test sends per person; per process, which is enough to stop a stuck button. */
  private limit(userId: string): void {
    const now = this.now();
    const recent = (this.tests.get(userId) ?? []).filter(
      (at) => now - at < TEST_LIMIT.windowMs,
    );
    if (recent.length >= TEST_LIMIT.count) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(((recent[0] ?? now) + TEST_LIMIT.windowMs - now) / 1000),
      );
      this.tests.set(userId, recent);
      throw new NotificationSettingsError(
        'TEST_RATE_LIMITED',
        `At most ${TEST_LIMIT.count} test sends every ${TEST_LIMIT.windowMs / 60_000} minutes.`,
        { retryAfterSeconds },
      );
    }
    recent.push(now);
    this.tests.set(userId, recent);
  }

  /** A test of a kind, to the caller only: its real words (saved, or `draft`) with the sample values. */
  async testScenario(
    caller: NotificationSettingsCaller,
    id: string,
    input: {
      readonly channels: readonly ChannelKey[];
      readonly draft?: { readonly title: string; readonly body: string };
    },
    operationKey: string,
  ): Promise<TestResult> {
    const spec = this.spec(id);
    if (input.draft) this.checked(this.editable(id), input.draft);
    const locale = this.deps.locale;
    const base = await this.baseTranslator(locale);
    let content: { title: string; body: string };
    if (spec.content) {
      const t = await this.translator(
        base,
        locale,
        input.draft ? { scenarioId: id, ...input.draft } : undefined,
      );
      content = spec.content.sample(t);
    } else {
      const preview = await this.deps.templates()?.preview(id, locale);
      content = preview
        ? { title: preview.content.title, body: preview.content.body }
        : { title: id, body: id };
    }
    const prefix = base('notificationSettings.test.prefix');
    return this.sendTest(caller, operationKey, {
      reference: id,
      spec,
      channels: input.channels,
      title: `${prefix} ${content.title}`,
      body: content.body,
      path: `/settings/notifications/types/${encodeURIComponent(id)}`,
    });
  }

  /** A short fixed message on one channel, to the caller only: is the channel working at all. */
  async testChannel(
    caller: NotificationSettingsCaller,
    channel: ChannelKey,
    operationKey: string,
  ): Promise<TestResult> {
    const t = await this.baseTranslator();
    const name = t(`notificationSettings.channels.${channel}`);
    return this.sendTest(caller, operationKey, {
      reference: `channel:${channel}`,
      channels: [channel],
      title: `${t('notificationSettings.test.prefix')} ${t('notificationSettings.test.channelTitle', { channel: name })}`,
      body: t('notificationSettings.test.channelBody', { channel: name }),
      path: '/settings/notifications/channels',
    });
  }

  private async sendTest(
    caller: NotificationSettingsCaller,
    operationKey: string,
    input: {
      readonly reference: string;
      readonly spec?: ScenarioSpec;
      readonly channels: readonly ChannelKey[];
      readonly title: string;
      readonly body: string;
      readonly path: string;
    },
  ): Promise<TestResult> {
    const service = this.deps.notifications();
    const idempotencyKey = `${TEST_SOURCE}:${caller.userId}:${operationKey}`;
    // A repeated request with the same key is the same test: not counted again, not sent again.
    const earlier = await service?.getByIdempotencyKey(idempotencyKey);
    if (!earlier) this.limit(caller.userId);
    const messages: Record<string, object> = {};
    const results: {
      channel: ChannelKey;
      status: 'queued' | 'skipped';
      reason?: TestSkipReason;
    }[] = [];
    const skip = (channel: ChannelKey, reason: TestSkipReason) =>
      results.push({ channel, status: 'skipped', reason });
    for (const channel of [...new Set(input.channels)]) {
      if (input.spec && !input.spec.channels.includes(channel)) {
        skip(channel, 'NOT_SUPPORTED');
        continue;
      }
      const name = this.deps.channels[channel];
      if (!name || !service || !this.configured(input.spec, channel)) {
        skip(channel, 'NOT_CONFIGURED');
        continue;
      }
      if (channel === 'inbox')
        messages[name] = {
          to: caller.userId,
          title: input.title,
          body: input.body,
          target: { type: 'route', path: input.path },
        };
      if (channel === 'push') {
        const devices = await this.deps
          .webPush()
          ?.subscriptions.forUser(caller.userId)
          .catch(() => []);
        const enabled = (devices ?? []).filter((device) => device.enabled);
        if (!enabled.length) {
          skip(channel, 'NO_DEVICE');
          continue;
        }
        messages[name] = {
          to: enabled.map((device) => ({
            id: device.id,
            userId: caller.userId,
          })),
          title: input.title,
          body: input.body,
          url: `${this.deps.basePath}${input.path}`,
          dedupeKey: idempotencyKey,
        };
      }
      if (channel === 'email') {
        const address = await this.addressOf(caller.userId);
        if (!address) {
          skip(channel, 'NO_EMAIL');
          continue;
        }
        const link = this.deps.publicOrigin
          ? `${this.deps.publicOrigin}${this.deps.basePath}${input.path}`
          : undefined;
        messages[name] = {
          to: address,
          subject: input.title,
          text: link ? `${input.body}\n\n${link}` : input.body,
        };
      }
      results.push({ channel, status: 'queued' });
    }
    if (!service || !Object.keys(messages).length)
      return { notificationId: null, results };
    const sent = await service.send({
      idempotencyKey,
      source: { type: TEST_SOURCE, referenceId: input.reference },
      messages,
    });
    if (!sent.deduplicated)
      await this.deps
        .audit()
        ?.record(this.deps.database.connection(), {
          category: 'admin',
          action: 'notification.test',
          objectType: 'notification.settings',
          objectId: input.reference,
          objectLabel: input.reference,
          changes: {
            fields: {
              channels: {
                from: null,
                to: results
                  .filter((item) => item.status === 'queued')
                  .map((item) => item.channel),
              },
            },
          },
        })
        .catch((error: unknown) =>
          this.deps.logger?.warn(
            { error: (error as Error).message },
            'notification test not audited',
          ),
        );
    return { notificationId: sent.notificationId, results };
  }

  /** Tab "Lịch sử gửi": the plugin's deliveries, filtered and paged on the server (history.ts), read only. */
  history(filter: HistoryFilter): Promise<HistoryPage> {
    return listHistory(
      this.deps.database.connection(),
      this.deps.channels,
      TEST_SOURCE,
      filter,
    );
  }

  /** Sends a failed delivery again (`retryDelivery` of the notification plugin), with an audit row. */
  async retryDelivery(
    deliveryId: string,
    reason: string | undefined,
  ): Promise<{ deliveryId: string; status: string }> {
    const service = this.deps.notifications();
    if (!service)
      throw new NotificationSettingsError(
        'DELIVERY_NOT_FOUND',
        `There is no delivery ${deliveryId}.`,
      );
    try {
      const snapshot = await service.retryDelivery({
        deliveryId,
        reason: reason?.trim() || 'Sent again from System settings',
      });
      await this.deps
        .audit()
        ?.record(this.deps.database.connection(), {
          category: 'admin',
          action: 'notification.retry',
          objectType: 'notification.settings',
          objectId: `delivery:${deliveryId}`,
          objectLabel: `${snapshot.channelName} ${deliveryId}`,
        })
        .catch(() => undefined);
      return { deliveryId: snapshot.id, status: snapshot.status };
    } catch (error) {
      const message = (error as Error).message ?? '';
      if ((error as Error).name === 'NotificationDeliveryRetryError')
        throw new NotificationSettingsError(
          /not found/iu.test(message)
            ? 'DELIVERY_NOT_FOUND'
            : 'DELIVERY_NOT_RETRYABLE',
          message,
        );
      throw error;
    }
  }
}

function switchRowOf(row: Record<string, unknown>): SwitchRow {
  return {
    scope: row.scope === 'channel' ? 'channel' : 'scenario',
    scenarioId: typeof row.scenarioId === 'string' ? row.scenarioId : '',
    channel: String(row.channel) as ChannelKey,
    // SQLite returns 0 and 1.
    enabled: row.enabled === true || row.enabled === 1 || row.enabled === '1',
    updatedById: (row.updatedById as string | null) ?? null,
    updatedAt: new Date(row.updatedAt as string | Date),
  };
}

function contentRowOf(row: Record<string, unknown>): ContentRow {
  return {
    scenarioId: String(row.scenarioId),
    locale: String(row.locale),
    title: typeof row.title === 'string' ? row.title : '',
    body: typeof row.body === 'string' ? row.body : '',
    updatedById: (row.updatedById as string | null) ?? null,
    updatedAt: new Date(row.updatedAt as string | Date),
  };
}

export const notificationSettingsToken: ServiceToken<NotificationSettingsService> =
  createServiceToken<NotificationSettingsService>('erp2.notification-settings');
