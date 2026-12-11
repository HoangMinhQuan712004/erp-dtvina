import type { AIToolRendererProps } from '@nocobase/app-plugin-agents/client/chat';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { REPORT_QUESTIONS } from './report-questions.js';

/** What a report tool answers (`AiReportAnswer` in `server/ai-reports/service.ts`), as far as the card reads it. */
interface Answer {
  readonly source?: string;
  readonly truncated?: boolean;
  readonly hint?: string | null;
}

function answerOf(output: unknown): Answer | undefined {
  let value = output;
  if (typeof value === 'string')
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return undefined;
    }
  if (!value || typeof value !== 'object') return undefined;
  const object = value as Record<string, unknown>;
  // Some providers wrap a tool result in `{ value }` or `{ output }`.
  const inner =
    object.source === undefined ? (object.value ?? object.output) : object;
  return inner && typeof inner === 'object' ? (inner as Answer) : undefined;
}

/**
 * The card of a report tool (docs/design/lam-lai-ai.md, mục 8.4): one line, "Đã đọc: Báo cáo … (kỳ)", and a sentence when
 * the answer was cut, with the raw result one click away. It replaces the plugin's raw tool card and not the agent's text.
 */
export function ReportToolCard({ part }: AIToolRendererProps): ReactElement {
  const { t } = useTranslation();
  const state = (part as { state?: string }).state;
  const output = (part as { output?: unknown }).output;
  const answer = answerOf(output);
  if (state === 'output-error')
    return (
      <div
        data-slot='report-card'
        className='rounded-lg border px-3 py-2 text-sm text-destructive'
      >
        {t('pageTabs.ai.chat.failed')}
      </div>
    );
  if (state !== 'output-available')
    return (
      <div
        data-slot='report-card'
        className='rounded-lg border px-3 py-2 text-sm text-muted-foreground'
      >
        {t('pageTabs.ai.chat.reading')}
      </div>
    );
  return (
    <details
      data-slot='report-card'
      className='rounded-lg border px-3 py-2 text-sm'
    >
      <summary className='cursor-pointer'>
        {t('pageTabs.ai.chat.read', { source: answer?.source ?? '' })}
      </summary>
      {answer?.truncated ? (
        <p className='mt-1 text-(--status-warning)'>
          {t('pageTabs.ai.chat.truncated')}
        </p>
      ) : null}
      <pre className='mt-2 max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs'>
        {typeof output === 'string' ? output : JSON.stringify(output, null, 2)}
      </pre>
    </details>
  );
}

/**
 * The empty chat's starting questions (docs/design/lam-lai-ai.md, mục 8.1). Only for who may read the accounting
 * reports, since without that every answer is refused; a click puts the text in the box, never sends it.
 */
export function ReportQuestions({
  insertText,
}: {
  readonly agentId: string | null;
  readonly insertText: (text: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const may = useCan({
    resource: { type: 'settings', id: 'accounting.reports' },
    action: 'view',
  }).can;
  if (!may) return null;
  return (
    <div
      data-slot='report-questions'
      className='mx-auto w-full max-w-sm px-4 pb-4'
    >
      <p className='mb-2 text-center text-sm text-muted-foreground'>
        {t('pageTabs.ai.chat.questionsHint')}
      </p>
      {REPORT_QUESTIONS.map((question) => {
        const text = t(`pageTabs.ai.chat.questions.${question.id}`);
        return (
          <button
            key={question.id}
            type='button'
            className='mb-2 block w-full rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring'
            onClick={() => insertText(text)}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}
