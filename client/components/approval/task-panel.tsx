import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertCircle,
  CalendarClock,
  FileText,
  ListChecks,
  RotateCcw,
} from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { documentTypeTone } from '#components/command-palette-model';
import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { documentTitle } from '#extensions/nocobase-inbox/rows';
import { useListData } from '#hooks/use-list-data';

import { ApprovalProgress } from './approval-progress.js';
import { formatMoney, isMoneyField } from './money.js';
import { ApprovalDecisionBar } from './decision-bar.js';
import {
  isOverdue,
  personName,
  formatValue,
  refusalOf,
  taskPath,
  taskStatusKey,
  taskTone,
  type DocumentFieldInfo,
  type TaskDetail,
} from './model.js';

/** The fields the summary shows at most: the gist, not the document page. */
const SUMMARY_FIELDS = 8;

/**
 * One approval task in a detail pane (approval.md, "Giao diện: chi tiết"): what document, from whom, which level and by
 * when, the gist of the document, its approval progress, and the decision bar pinned to the bottom. Used by the Inbox;
 * a record page shows the bar and the progress on its own.
 */
export function ApprovalTaskPanel({
  taskId,
  header,
  onDecided,
  deferApprove,
  hasNext,
  approved,
}: {
  /** The Inbox's deferred Duyệt (`ApprovalDecisionBar`): takes the comment and whether to go to the next task. */
  readonly deferApprove?: (comment: string, andNext: boolean) => void;
  readonly hasNext?: boolean;
  readonly approved?: boolean;
  readonly taskId: string;
  /** After a decision, such as to refresh the list the task came from. */
  readonly onDecided?: () => void;
  /** What the pane puts above, such as the Inbox's back button on a narrow screen. */
  readonly header?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const detail = useListData<{ data: TaskDetail }>(taskPath(taskId));
  const [revision, setRevision] = useState(0);
  const task = detail.data?.data;
  if (detail.error && !task) {
    const refusal = refusalOf(detail.error);
    return (
      <div className='grid gap-3 p-4'>
        {header}
        <div
          role='alert'
          className='flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm'
        >
          <AlertCircle className='size-4 text-destructive' aria-hidden />
          <span className='min-w-0 flex-1'>
            {t(refusal.key ?? 'approval.task.failed')}
          </span>
          {refusal.status === 404 ? null : (
            <Button
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              onClick={detail.reload}
            >
              <RotateCcw aria-hidden />
              {t('approval.progress.retry')}
            </Button>
          )}
        </div>
      </div>
    );
  }
  if (!task)
    return (
      <div className='grid gap-3 p-4' aria-busy='true'>
        {header}
        <Skeleton className='h-10 w-2/3' />
        <Skeleton className='h-28 w-full' />
        <Skeleton className='h-40 w-full' />
      </div>
    );
  const title = documentTitle(task.type, task.typeTitle, task.number, t);
  const overdue = task.status === 'pending' && isOverdue(task.dueAt);
  return (
    <div className='flex min-h-full flex-col'>
      <div className='grid flex-1 content-start gap-4 p-4'>
        {header}
        <div className='flex min-w-0 items-start gap-3'>
          <IconTile
            icon={FileText}
            tone={documentTypeTone(task.type)}
            size={40}
          />
          <div className='grid min-w-0 flex-1 gap-1'>
            <h2 className='text-lg leading-snug font-semibold break-words'>
              {title}
            </h2>
            <div className='flex flex-wrap items-center gap-2'>
              <StatusBadge tone={taskTone(task.status)}>
                {t(taskStatusKey(task.status))}
              </StatusBadge>
              {task.kind !== 'original' ? (
                <StatusBadge tone='info'>
                  {t(`approval.kinds.${task.kind}`, {
                    defaultValue: task.kind,
                  })}
                </StatusBadge>
              ) : null}
              {overdue ? (
                <StatusBadge tone='danger'>
                  {t('approval.task.overdue')}
                </StatusBadge>
              ) : null}
            </div>
          </div>
        </div>
        <dl className='grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]'>
          <dt className='text-muted-foreground'>
            {t('approval.task.submitter')}
          </dt>
          <dd className='flex min-w-0 items-center gap-2'>
            <PersonAvatar
              id={task.submitter?.id ?? 'unknown'}
              name={task.submitter?.name}
              size={24}
              decorative
            />
            <span className='min-w-0 break-words'>
              {t('approval.task.submittedBy', {
                name: personName(
                  task.submitter,
                  t('approval.progress.someone'),
                ),
                when: relativeTime(task.submittedAt, i18n.language),
              })}
            </span>
          </dd>
          {task.level ? (
            <>
              <dt className='text-muted-foreground'>
                {t('approval.task.level')}
              </dt>
              <dd className='min-w-0 break-words'>
                {t('approval.task.levelN', {
                  index: task.level.index + 1,
                  title: task.level.title,
                })}
              </dd>
            </>
          ) : null}
          {task.dueAt ? (
            <>
              <dt className='text-muted-foreground'>
                {t('approval.task.due')}
              </dt>
              <dd className='flex items-center gap-2'>
                <CalendarClock
                  className='size-4 text-muted-foreground'
                  aria-hidden
                />
                <time
                  dateTime={task.dueAt}
                  title={new Date(task.dueAt).toLocaleString(i18n.language)}
                >
                  {new Date(task.dueAt).toLocaleString(i18n.language, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>
              </dd>
            </>
          ) : null}
          {task.delegatedFrom ? (
            <>
              <dt className='text-muted-foreground'>
                {t('approval.task.onBehalf')}
              </dt>
              <dd className='min-w-0 break-words'>
                {personName(task.delegatedFrom, t('approval.progress.someone'))}
              </dd>
            </>
          ) : null}
          {task.addedBy && task.kind !== 'original' ? (
            <>
              <dt className='text-muted-foreground'>
                {t('approval.task.addedBy')}
              </dt>
              <dd className='min-w-0 break-words'>
                {personName(task.addedBy, t('approval.progress.someone'))}
              </dd>
            </>
          ) : null}
        </dl>
        {task.comment && task.status !== 'pending' ? (
          <blockquote className='rounded-md bg-muted px-3 py-2 text-sm whitespace-pre-wrap'>
            {task.comment}
          </blockquote>
        ) : null}
        <DocumentSummary task={task} />
        <section className='grid gap-3 rounded-lg border p-3'>
          <h3 className='flex items-center gap-2 text-sm font-semibold'>
            <IconTile icon={ListChecks} tone='lime' size={24} />
            {t('approval.progress.title')}
          </h3>
          <ApprovalProgress
            type={task.type}
            recordId={task.recordId}
            runId={task.runId}
            refreshKey={revision}
          />
        </section>
      </div>
      <ApprovalDecisionBar
        key={task.taskId}
        task={task}
        sticky
        deferApprove={deferApprove}
        hasNext={hasNext}
        approved={approved}
        onDecided={() => {
          detail.reload();
          setRevision((value) => value + 1);
          onDecided?.();
        }}
      />
    </div>
  );
}

function DocumentSummary({
  task,
}: {
  readonly task: TaskDetail;
}): ReactElement | null {
  const { t } = useTranslation();
  const document = task.document;
  if (!document)
    return (
      <p className='rounded-lg border p-3 text-sm text-muted-foreground'>
        {t('approval.task.noDocument')}
      </p>
    );
  const fields = (task.fields ?? [])
    .filter(
      (field) =>
        !field.ref &&
        document[field.name] != null &&
        document[field.name] !== '',
    )
    .slice(0, SUMMARY_FIELDS);
  if (!fields.length) return null;
  return (
    <section className='grid gap-3 rounded-lg border p-3'>
      <h3 className='flex items-center gap-2 text-sm font-semibold'>
        <IconTile
          icon={FileText}
          tone={documentTypeTone(task.type)}
          size={24}
        />
        {t('approval.task.summary')}
      </h3>
      <dl className='grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[minmax(8rem,auto)_1fr]'>
        {fields.map((field) => (
          <FieldRow
            key={field.name}
            field={field}
            value={document[field.name]}
          />
        ))}
      </dl>
    </section>
  );
}

/**
 * A field's label. A type that has not translated its title leaves the key itself ("title", "amount"), which would
 * show raw: the field's common names read in words, anything else as its name spaced out ("deliveryDate" as "Delivery date").
 */
function fieldLabel(
  field: DocumentFieldInfo,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  const label = t(field.title, { defaultValue: '' });
  if (label && label !== field.title) return label;
  const spaced = field.name
    .replace(/([a-z0-9])([A-Z])/gu, '$1 $2')
    .replace(/[_-]+/gu, ' ')
    .toLowerCase();
  return t(`inboxPage.fieldNames.${field.name}`, {
    defaultValue: spaced.charAt(0).toUpperCase() + spaced.slice(1),
  });
}

function FieldRow({
  field,
  value,
}: {
  readonly field: DocumentFieldInfo;
  readonly value: unknown;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <>
      <dt className='text-muted-foreground break-words'>
        {fieldLabel(field, t)}
      </dt>
      <dd className='min-w-0 break-words'>
        {isMoneyField(field) && Number.isFinite(Number(value))
          ? formatMoney(Number(value), i18n.language)
          : formatValue(value, field.type, i18n.language, t)}
      </dd>
    </>
  );
}
