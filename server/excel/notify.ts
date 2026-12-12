import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';

import type {
  NotificationSettingsService,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';
import { clientWord } from '../shared/client-words.js';
import type { ExcelNotice, ExcelTask, Translate } from './service.js';

/**
 * What an export or an import tells the person who ran it (permissions.md, "File lớn thì chạy nền, xong thì báo vào hộp
 * thư kèm link tải"; "Nhập Excel", item 4). Inbox only: the person started it and waits for it. The content is the
 * type, the counts and a link to the task, never a value of the file.
 */
export const EXCEL_NOTICE_KINDS = [
  'exportReady',
  'exportFailed',
  'importDone',
  'importFailed',
  'undoDone',
] as const;
export type ExcelNoticeKind = (typeof EXCEL_NOTICE_KINDS)[number];

export interface ExcelNoticeVariables {
  readonly type: string;
  readonly seq: string;
  readonly rows: string;
  readonly created: string;
  readonly updated: string;
  readonly failed: string;
  readonly undone: string;
  readonly skipped: string;
}

export function noticeKindOf(task: ExcelTask): ExcelNoticeKind {
  if (task.kind === 'export')
    return task.status === 'completed' ? 'exportReady' : 'exportFailed';
  if (task.status === 'undone') return 'undoDone';
  return task.status === 'completed' ? 'importDone' : 'importFailed';
}

export function variablesOf(
  task: ExcelTask,
  type: string,
): ExcelNoticeVariables {
  const count = (name: string) => String(task.counts[name] ?? 0);
  return {
    type,
    seq: String(task.seq ?? ''),
    rows: count('rows'),
    created: count('created'),
    updated: count('updated'),
    failed: count('failed'),
    undone: count('undone'),
    skipped: count('skipped'),
  };
}

/** The one renderer of the Inbox message and of the template directory's preview. Pure. */
export function renderExcelNotice(
  kind: ExcelNoticeKind,
  variables: ExcelNoticeVariables,
  t: Translate,
): { title: string; body: string } {
  const vars = { ...variables } as unknown as Record<string, string>;
  return {
    title: t(`excel.notices.${kind}.title`, vars),
    body: t(`excel.notices.${kind}.body`, vars),
  };
}

export interface ExcelNotifierDependencies {
  readonly notifications: () => NotificationService | undefined;
  readonly inbox?: string;
  readonly locale: string;
  readonly translator: (locale: string) => Promise<Translate>;
  /** System settings › Thông báo: the switches and the rewritten words. */
  readonly settings?: () => NotificationSettingsService | undefined;
}

export const excelScenarioId = (kind: ExcelNoticeKind): string =>
  `erp2.excel.${kind}`;

export class ExcelNotifier {
  constructor(private readonly deps: ExcelNotifierDependencies) {}

  get configured(): boolean {
    return !!this.deps.inbox;
  }

  get locale(): string {
    return this.deps.locale;
  }

  async translator(locale = this.deps.locale): Promise<Translate> {
    const base = await this.deps.translator(locale);
    const settings = this.deps.settings?.();
    return settings ? settings.translator(base, locale) : base;
  }

  /**
   * The type's name for the message. A person's own import or export carries the title the page showed; one started
   * through the API carries none, and the type key ("bankTransaction") is not something to read.
   */
  private async typeName(
    notice: ExcelNotice,
    translate: Translate,
  ): Promise<string> {
    if (notice.typeTitle !== notice.task.typeKey || !notice.typeTitleKey)
      return notice.typeTitle;
    const own = translate(notice.typeTitleKey);
    if (own && own !== notice.typeTitleKey) return own;
    return (
      (await clientWord(this.deps.locale, notice.typeTitleKey)) ??
      notice.typeTitle
    );
  }

  /** One Inbox message per finished task; its id is the idempotency key, so a retried job sends it once. */
  async send(notice: ExcelNotice): Promise<void> {
    const service = this.deps.notifications();
    const inbox = this.deps.inbox;
    if (!service || !inbox) return;
    const kind = noticeKindOf(notice.task);
    // The Inbox is the only channel; turned off, the task page still shows the result.
    const settings = this.deps.settings?.();
    if (
      settings &&
      !(await settings.gate(excelScenarioId(kind), notice.task.userId)).inbox
    )
      return;
    const translate = await this.translator();
    const content = renderExcelNotice(
      kind,
      variablesOf(notice.task, await this.typeName(notice, translate)),
      translate,
    );
    await service.send({
      idempotencyKey: `excel:${notice.task.id}:${kind}`,
      source: { type: excelScenarioId(kind), referenceId: notice.task.id },
      messages: {
        [inbox]: {
          to: notice.task.userId,
          title: content.title,
          body: content.body,
          target: {
            type: 'route',
            path: `/excel/tasks/${encodeURIComponent(notice.task.id)}`,
          },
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

const SAMPLE: ExcelNoticeVariables = {
  type: 'Khách hàng',
  seq: '12',
  rows: '18 500',
  created: '15',
  updated: '32',
  failed: '3',
  undone: '45',
  skipped: '2',
};

const SCENARIOS: Record<ExcelNoticeKind, [string, string]> = {
  exportReady: [
    'Excel export ready',
    'A background export of more than 1,000 rows finishes',
  ],
  exportFailed: [
    'Excel export failed',
    'A background export stops on an error',
  ],
  importDone: [
    'Excel import finished',
    'An import confirmed after its preview finishes',
  ],
  importFailed: ['Excel import failed', 'An import stops on an error'],
  undoDone: ['Excel import undone', 'Undoing an import finishes'],
};

/** The scenarios of the template directory (`.agents/rules/notification-templates.md`), one per notice kind. */
export function excelTemplateDefinitions(
  notifier: ExcelNotifier,
  channels: NotificationTemplateDefinition['channels'],
): NotificationTemplateDefinition[] {
  return EXCEL_NOTICE_KINDS.map((kind) => ({
    id: excelScenarioId(kind),
    contributor: 'erp2',
    contributorLabel: text(
      'excel.templates.contributor',
      'Excel import and export',
    ),
    category: text('excel.templates.category', 'Excel import and export'),
    name: text(`excel.templates.${kind}.name`, SCENARIOS[kind][0]),
    trigger: text(`excel.templates.${kind}.trigger`, SCENARIOS[kind][1]),
    recipients: text('excel.templates.recipients', 'The person who started it'),
    businessRule: text(
      'excel.templates.businessRule',
      'Inbox only. Only the type, the counts and a link to the task, never a value of the file.',
    ),
    locales: [notifier.locale],
    languagePolicy: text(
      'excel.templates.languagePolicy',
      "Written in the application's default language for every recipient.",
    ),
    variables: (
      [
        'type',
        'seq',
        'rows',
        'created',
        'updated',
        'failed',
        'undone',
        'skipped',
      ] as const
    ).map((name) => ({
      name,
      description: text(`excel.templates.variables.${name}`, name),
    })),
    channels,
    render: async (locale, example) => {
      const t = await notifier.translator(locale);
      const placeholders = Object.fromEntries(
        Object.keys(SAMPLE).map((name) => [name, `{{${name}}}`]),
      ) as unknown as ExcelNoticeVariables;
      return renderExcelNotice(
        kind,
        example === 'sample' ? SAMPLE : placeholders,
        t,
      );
    },
  }));
}

const EXCEL_VARIABLES: Record<
  ExcelNoticeKind,
  readonly (keyof ExcelNoticeVariables)[]
> = {
  exportReady: ['type', 'rows'],
  exportFailed: ['type'],
  importDone: ['type', 'seq', 'rows', 'created', 'updated', 'failed'],
  importFailed: ['type', 'seq'],
  undoDone: ['type', 'seq', 'undone', 'skipped'],
};

/** The kinds of System settings › Thông báo (notification-settings.md); Inbox only. */
export function excelScenarios(): ScenarioSpec[] {
  return EXCEL_NOTICE_KINDS.map((kind) => ({
    id: excelScenarioId(kind),
    group: 'excel',
    category: text('excel.templates.category', 'Excel import and export'),
    name: text(`excel.templates.${kind}.name`, SCENARIOS[kind][0]),
    trigger: text(`excel.templates.${kind}.trigger`, SCENARIOS[kind][1]),
    recipients: text('excel.templates.recipients', 'The person who started it'),
    channels: ['inbox'],
    content: {
      titleKey: `excel.notices.${kind}.title`,
      bodyKey: `excel.notices.${kind}.body`,
      variables: EXCEL_VARIABLES[kind].map((name) => ({
        name,
        description: text(`excel.templates.variables.${name}`, name),
        sample: SAMPLE[name],
      })),
      appended: [],
      sample: (t) => renderExcelNotice(kind, SAMPLE, t),
    },
  }));
}
