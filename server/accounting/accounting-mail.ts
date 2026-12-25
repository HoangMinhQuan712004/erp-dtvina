import { createHash } from 'node:crypto';

import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { channelsOf, isIdempotencyConflict } from '../approval/notify.js';
import type { Translate } from '../excel/service.js';
import type {
  NotificationSettingsService,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';

/**
 * The letters and notices of the accounting module (B13 follow-up, B14): the dunning letter, the payment request, and the two notices
 * of an auto repeat. Everything goes through the notification service the application already has, as the approval notices do
 * (`.agents/rules/notifications.md`): one `send` per recipient, an idempotency key, the kind as `source.type`, the switches and the
 * rewritten words of System settings › Thông báo read through `NotificationSettingsService`.
 *
 * ERPNext (accounts/doctype/dunning, payment_request.py `send_email`, frappe auto_repeat.py `send_notification`) sends these
 * through `frappe.sendmail` or the form's Email dialog, with a print format as attachment and a Communication row on the document.
 * Here: a plain text message (printing is a later phase), the notification log is the record of what was sent, and the variables of
 * the text are `{{name}}` of the notification settings, not Jinja. Nothing is sent to a real address by a test: the notification
 * service is the seam (a test spies on `send`).
 */

export const ACCOUNTING_NOTICE_KINDS = [
  'dunningLetter',
  'paymentRequest',
  'autoRepeatCreated',
  'autoRepeatFailed',
  // B19: a deferral run that could not book some rows.
  'deferredFailed',
  // B20-2: depreciation that could not be booked (error or closed period).
  'depreciationFailed',
  // F112: an Auto Email Report (frappe auto_email_report.py send).
  'autoEmailReport',
] as const;
export type AccountingNoticeKind = (typeof ACCOUNTING_NOTICE_KINDS)[number];

export const accountingNoticeId = (kind: AccountingNoticeKind): string =>
  `erp2.accounting.${kind}`;

/** The variables of each kind; the sample is what the template directory and the test send show. */
export const NOTICE_VARIABLES: Readonly<
  Record<AccountingNoticeKind, readonly (readonly [string, string])[]>
> = {
  dunningLetter: [
    ['type', 'Phiếu nhắc nợ 1'],
    ['number', 'NN-11-26-0001'],
    ['postingDate', '2026-11-29'],
    ['customerName', 'Công ty Mẫu'],
    ['addressDisplay', '1 Phố Mẫu, Hà Nội'],
    ['bodyText', 'Hoá đơn của quý khách đã quá hạn.'],
    ['closingText', 'Đề nghị quý khách thanh toán ngay.'],
    ['overduePayments', 'HDB-2026-0001 | 2026-10-01 | 5000000 | 12000'],
    ['totalOutstanding', '5000000'],
    ['dunningFee', '50000'],
    ['totalInterest', '12000'],
    ['grandTotal', '5062000'],
  ],
  paymentRequest: [
    ['subject', 'Yêu cầu thanh toán hoá đơn HDB-2026-0001'],
    ['number', 'YCTT-2026-0001'],
    ['invoiceType', 'Hoá đơn bán'],
    ['invoiceNumber', 'SI-2026-0001'],
    ['partyName', 'Công ty Mẫu'],
    ['grandTotal', '5500000'],
    ['message', 'Đề nghị thanh toán hoá đơn.'],
  ],
  autoRepeatCreated: [
    ['doctype', 'Phiếu kế toán'],
    ['number', 'PKT-2026-00042'],
    ['autoRepeat', 'AUT-AR-00001'],
    ['message', 'Một phiếu lặp lại đã được tạo cho bạn.'],
  ],
  autoRepeatFailed: [
    ['doctype', 'Phiếu kế toán'],
    ['reference', 'PKT-2026-00041'],
    ['autoRepeat', 'AUT-AR-00001'],
    ['error', 'Ngày ghi sổ nằm trong kỳ đã khoá.'],
  ],
  deferredFailed: [
    ['number', 'CPB-00001'],
    ['type', 'Doanh thu chưa thực hiện'],
    ['endDate', '2026-11-30'],
    ['count', '2'],
    ['errors', 'HDB-2026-0001: ngày ghi sổ nằm trong kỳ đã khoá.'],
  ],
  depreciationFailed: [
    ['date', '2026-11-30'],
    ['count', '2'],
    ['assets', 'TS-00001, TS-00002'],
    [
      'errors',
      'TS-00001 2026-11-30: kỳ đã khoá hoặc bị đóng băng, chưa hạch toán',
    ],
  ],
  autoEmailReport: [
    ['title', 'Bảng cân đối phát sinh'],
    ['description', 'Bảng cân đối phát sinh hằng ngày'],
    ['date', '2026-12-01'],
  ],
};

const variablesOf = (
  kind: AccountingNoticeKind,
  values: Readonly<Record<string, string>>,
): Record<string, string> => {
  const own: Record<string, string> = {};
  for (const [name] of NOTICE_VARIABLES[kind]) own[name] = values[name] ?? '';
  return own;
};

/** The one renderer of the message and of the template directory's preview. Pure. */
export function renderAccountingNotice(
  kind: AccountingNoticeKind,
  values: Readonly<Record<string, string>>,
  t: Translate,
): { title: string; body: string } {
  const vars = variablesOf(kind, values);
  return {
    title: t(`accounting.notices.${kind}.title`, vars),
    body: t(`accounting.notices.${kind}.body`, vars),
  };
}

export interface MailChannels {
  readonly inbox?: string;
  readonly email?: string;
}

export interface AccountingMailerDeps {
  readonly notifications: () => NotificationService | undefined;
  readonly channels: () => MailChannels;
  readonly locale: string;
  readonly translator: (locale: string) => Promise<Translate>;
  readonly settings?: () => NotificationSettingsService | undefined;
  readonly logger?: { warn: (bindings: object, message: string) => void };
}

/**
 * A file sent with an email, by reference into the drive (the `ERP patch` of the notification providers, `.agents/rules/
 * notifications.md`, "Email attachments (patched)"). The size is the file's when it was stored.
 */
export interface AccountingMailAttachment {
  readonly filename: string;
  readonly contentType?: string;
  readonly size: number;
  readonly file: { readonly key: string; readonly disk?: string };
}

/** The most the files of one email may weigh (`MAIL_ATTACHMENTS_MAX_BYTES` of the patched `@nocobase/mailer`). */
export const EMAIL_ATTACHMENTS_MAX_BYTES = 18 * 1024 * 1024;

export type MailRefusal = 'notConfigured' | 'switchedOff';

/** A person's address list: split on comma, semicolon, space or line, empty and repeated ones dropped. */
export function addressesOf(text: string | null | undefined): string[] {
  return [
    ...new Set(
      (text ?? '')
        .split(/[\s,;]+/u)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
export const isAddress = (value: string): boolean => ADDRESS.test(value);

export class AccountingMailer {
  constructor(private readonly deps: AccountingMailerDeps) {}

  get locale(): string {
    return this.deps.locale;
  }

  async translator(locale = this.deps.locale): Promise<Translate> {
    const base = await this.deps.translator(locale);
    const settings = this.deps.settings?.();
    return settings ? settings.translator(base, locale) : base;
  }

  /** Whether an email can leave for this kind now, and why not. */
  async canEmail(kind: AccountingNoticeKind): Promise<MailRefusal | null> {
    return this.canSend(accountingNoticeId(kind));
  }

  /** The same question for a notice of another subsystem, by the id of its kind. */
  async canSend(scenarioId: string): Promise<MailRefusal | null> {
    if (!this.deps.notifications() || !this.deps.channels().email)
      return 'notConfigured';
    const settings = this.deps.settings?.();
    if (settings && !(await settings.gate(scenarioId)).email)
      return 'switchedOff';
    return null;
  }

  /**
   * One email with files to one address, for a notice of another subsystem (a request for quotation to a supplier).
   * The same `key` sends once, also when two processes ask at the same moment: the answer is false when it was already sent.
   * Call {@link canSend} first.
   */
  async sendFiles(
    scenarioId: string,
    input: {
      readonly key: string;
      readonly referenceId: string;
      readonly to: string;
      readonly subject: string;
      readonly text: string;
      /** The address an answer goes to (the person who sends), when it is not the mailbox's own. */
      readonly replyTo?: string;
      /** The thread an answer belongs to: `<id>` of the letter answered, and `<id> <id>` of those before it. */
      readonly inReplyTo?: string;
      readonly references?: string;
      readonly attachments: readonly AccountingMailAttachment[];
    },
  ): Promise<boolean> {
    try {
      await this.deps.notifications()!.send({
        idempotencyKey: filesMessageKey(scenarioId, input.key, input.to),
        source: { type: scenarioId, referenceId: input.referenceId },
        messages: {
          [this.deps.channels().email!]: {
            to: input.to,
            subject: input.subject,
            text: input.text,
            ...(input.replyTo ? { replyTo: input.replyTo } : {}),
            ...(input.inReplyTo ? { inReplyTo: input.inReplyTo } : {}),
            ...(input.references ? { references: input.references } : {}),
            ...(input.attachments.length
              ? { attachments: input.attachments }
              : {}),
          },
        },
      });
      return true;
    } catch (error) {
      if (!isIdempotencyConflict(error)) throw error;
      return false;
    }
  }

  /**
   * One email to each address, the same words. `key` makes a retry of the same request send once; `subject` and `message`, when
   * given, replace the title and body of the kind (the person edited them in the dialog, as in ERPNext's Email dialog).
   * Returns the addresses queued. Refuses (returns the reason) when no email channel is configured or the kind's switch is off.
   */
  async email(
    kind: AccountingNoticeKind,
    input: {
      readonly key: string;
      readonly referenceId: string;
      readonly to: readonly string[];
      readonly values: Readonly<Record<string, string>>;
      readonly subject?: string;
      readonly message?: string;
    },
  ): Promise<{ queued: string[] } | { refused: MailRefusal }> {
    const refused = await this.canEmail(kind);
    if (refused) return { refused };
    const service = this.deps.notifications()!;
    const channel = this.deps.channels().email!;
    const content = renderAccountingNotice(
      kind,
      input.values,
      await this.translator(),
    );
    const queued: string[] = [];
    for (const address of input.to) {
      await service.send({
        idempotencyKey: `accounting:${kind}:${input.key}:${digest(address)}`,
        source: {
          type: accountingNoticeId(kind),
          referenceId: input.referenceId,
        },
        messages: {
          [channel]: {
            to: address,
            subject: input.subject?.trim() || content.title,
            text: input.message?.trim() || content.body,
          },
        },
      });
      queued.push(address);
    }
    return { queued };
  }

  /**
   * An Auto Email Report: one email to each address with the report as the HTML body (the notification service's email message
   * has `html`) and, for the file formats, the report's file attached by reference. The title and the text come from the saved
   * report, not from the kind's words.
   */
  async emailReport(input: {
    readonly key: string;
    readonly referenceId: string;
    readonly to: readonly string[];
    readonly subject: string;
    readonly html: string;
    readonly text: string;
    /** Files kept on the drive that go with the email (Frappe `attachments`). */
    readonly attachments?: readonly AccountingMailAttachment[];
  }): Promise<{ queued: string[] } | { refused: MailRefusal }> {
    const refused = await this.canEmail('autoEmailReport');
    if (refused) return { refused };
    const service = this.deps.notifications()!;
    const channel = this.deps.channels().email!;
    const queued: string[] = [];
    for (const address of input.to) {
      await service.send({
        idempotencyKey: `accounting:autoEmailReport:${input.key}:${digest(address)}`,
        source: {
          type: accountingNoticeId('autoEmailReport'),
          referenceId: input.referenceId,
        },
        messages: {
          [channel]: {
            to: address,
            subject: input.subject,
            text: input.text,
            html: input.html,
            ...(input.attachments?.length
              ? { attachments: input.attachments }
              : {}),
          },
        },
      });
      queued.push(address);
    }
    return { queued };
  }

  /** An Inbox message (and, when configured and switched on, an email) to one person; never throws, a notice is not worth a failed job. */
  async toPerson(
    kind: AccountingNoticeKind,
    input: {
      readonly key: string;
      readonly referenceId: string;
      readonly userId: string;
      readonly address?: string | null;
      readonly values: Readonly<Record<string, string>>;
      readonly path: string;
    },
  ): Promise<void> {
    const service = this.deps.notifications();
    if (!service) return;
    try {
      const settings = this.deps.settings?.();
      const open = settings
        ? await settings.gate(accountingNoticeId(kind))
        : { inbox: true, push: true, email: true };
      const content = renderAccountingNotice(
        kind,
        input.values,
        await this.translator(),
      );
      const { inbox, email } = this.deps.channels();
      const messages: Record<string, unknown> = {};
      if (inbox && open.inbox)
        messages[inbox] = {
          to: input.userId,
          title: content.title,
          body: content.body,
          target: { type: 'route', path: input.path },
        };
      if (email && open.email && input.address)
        messages[email] = {
          to: input.address,
          subject: content.title,
          text: content.body,
        };
      if (!Object.keys(messages).length) return;
      await service.send({
        idempotencyKey: `accounting:${kind}:${input.key}`,
        source: {
          type: accountingNoticeId(kind),
          referenceId: input.referenceId,
        },
        messages,
      } as never);
    } catch (error) {
      this.deps.logger?.warn(
        { kind, error: (error as Error).message },
        'accounting notice not queued',
      );
    }
  }
}

/** The idempotency key `sendFiles` queues a message under, to follow what becomes of it. */
export const filesMessageKey = (
  scenarioId: string,
  key: string,
  to: string,
): string => `${scenarioId}:${key}:${digest(to)}`;

const digest = (text: string): string =>
  createHash('sha1').update(text.toLowerCase()).digest('hex').slice(0, 12);

export const accountingMailerToken: ServiceToken<AccountingMailer> =
  createServiceToken<AccountingMailer>('erp2.accounting.mailer');

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key,
  defaultValue,
});

const NAMES: Record<AccountingNoticeKind, [string, string, string, string]> = {
  dunningLetter: [
    'Dunning letter',
    'A person sends an approved dunning to the customer',
    'The addresses typed in the send dialog (the contact email of the dunning by default)',
    'Email only. The letter text of the dunning type, the overdue payments and the totals; nothing is sent until a person asks.',
  ],
  paymentRequest: [
    'Payment request email',
    'A person sends (or sends again) an approved payment request',
    'The email of the payment request',
    'Email only. The subject and message of the payment request; nothing is sent until a person asks.',
  ],
  autoRepeatCreated: [
    'Auto repeat created a document',
    'An auto repeat that notifies by email has created its next document',
    'The recipients of the auto repeat',
    'Email only, and only when the auto repeat notifies by email.',
  ],
  autoRepeatFailed: [
    'Auto repeat failed',
    'An auto repeat could not create its document and was switched off',
    'The person who made the auto repeat',
    'Inbox, and email when the person has an address. The auto repeat is switched off until someone fixes it.',
  ],
  deferredFailed: [
    'Deferred accounting run failed',
    'A deferral run could not book some invoice rows',
    'The system administrators (the people holding a role that skips every check), as ERPNext writes to its System Managers',
    'Inbox, and email when the person has an address. The rows that failed are tried again by the next run.',
  ],
  depreciationFailed: [
    'Depreciation entry failed',
    'The depreciation job could not book some asset rows, or they fall in a closed or frozen period',
    'The people who hold the role in Accounts Settings (the person of the company when none does)',
    'Inbox, and email when the person has an address. A failed row is tried again by the next run; a row in a closed period is booked once the period is open.',
  ],
  autoEmailReport: [
    'Emailed report',
    'The daily job (or Send now) sends an Auto Email Report',
    'The addresses of the Auto Email Report',
    'Email only. The message carries the table (HTML format) or the report as an attached file (Excel, CSV, PDF); nothing is sent when it has no rows and "Send only if there is data" is on.',
  ],
};

const CHANNELS: Record<AccountingNoticeKind, ('inbox' | 'email')[]> = {
  dunningLetter: ['email'],
  paymentRequest: ['email'],
  autoRepeatCreated: ['email'],
  autoRepeatFailed: ['inbox', 'email'],
  deferredFailed: ['inbox', 'email'],
  depreciationFailed: ['inbox', 'email'],
  autoEmailReport: ['email'],
};

/** The kinds of System settings › Thông báo. Group `record`: the page has no accounting group yet (U11-B14). */
export function accountingScenarios(): ScenarioSpec[] {
  return ACCOUNTING_NOTICE_KINDS.map((kind) => ({
    id: accountingNoticeId(kind),
    group: 'record',
    category: text('accounting.notices.category', 'Accounting'),
    name: text(`accounting.notices.${kind}.name`, NAMES[kind][0]),
    trigger: text(`accounting.notices.${kind}.trigger`, NAMES[kind][1]),
    recipients: text(`accounting.notices.${kind}.recipients`, NAMES[kind][2]),
    channels: CHANNELS[kind],
    content: {
      titleKey: `accounting.notices.${kind}.title`,
      bodyKey: `accounting.notices.${kind}.body`,
      variables: NOTICE_VARIABLES[kind].map(([name, sample]) => ({
        name,
        description: text(`accounting.notices.variables.${name}`, name),
        sample,
      })),
      appended: [],
      sample: (t: Translate) =>
        renderAccountingNotice(
          kind,
          Object.fromEntries(NOTICE_VARIABLES[kind]),
          t,
        ),
    },
  }));
}

/** The scenarios of the template directory (`.agents/rules/notification-templates.md`), one per kind; synthetic samples only. */
export function accountingTemplateDefinitions(
  mailer: AccountingMailer,
  channels: NotificationTemplateDefinition['channels'],
): NotificationTemplateDefinition[] {
  return ACCOUNTING_NOTICE_KINDS.map((kind) => ({
    id: accountingNoticeId(kind),
    contributor: 'erp2',
    contributorLabel: text('accounting.notices.contributor', 'Accounting'),
    category: text('accounting.notices.category', 'Accounting'),
    name: text(`accounting.notices.${kind}.name`, NAMES[kind][0]),
    trigger: text(`accounting.notices.${kind}.trigger`, NAMES[kind][1]),
    recipients: text(`accounting.notices.${kind}.recipients`, NAMES[kind][2]),
    businessRule: text(`accounting.notices.${kind}.rule`, NAMES[kind][3]),
    locales: [mailer.locale],
    languagePolicy: text(
      'accounting.notices.languagePolicy',
      "Written in the application's default language for every recipient.",
    ),
    variables: NOTICE_VARIABLES[kind].map(([name]) => ({
      name,
      description: text(`accounting.notices.variables.${name}`, name),
    })),
    channels,
    render: async (locale, example) => {
      const t = await mailer.translator(locale);
      const placeholders = Object.fromEntries(
        NOTICE_VARIABLES[kind].map(([name]) => [name, `{{${name}}}`]),
      );
      return renderAccountingNotice(
        kind,
        example === 'sample'
          ? Object.fromEntries(NOTICE_VARIABLES[kind])
          : placeholders,
        t,
      );
    },
  }));
}

export { channelsOf };
