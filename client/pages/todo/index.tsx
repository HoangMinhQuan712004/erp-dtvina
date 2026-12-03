import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, ListChecks } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { Link, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { PersonAvatar } from '#components/person-avatar';
import {
  recordPath,
  type PersonRef,
  type RecordTodo,
} from '#components/record-page/model';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { ToggleGroup, ToggleGroupItem } from '#components/ui/toggle-group';
import { useOriginState } from '#lib/return-origin';
import { SHELL_PAGE_TONES } from '#lib/module-tone';

const STATUSES = ['open', 'closed', 'cancelled'] as const;
type Status = (typeof STATUSES)[number];
const PAGE = 20;

interface MyTodo extends RecordTodo {
  readonly status: Status;
  readonly record: {
    readonly type: string;
    readonly typeTitle: string;
    readonly titleKey: string;
    readonly id: string;
    readonly number: string | null;
  };
}

interface Page {
  readonly items: readonly MyTodo[];
  readonly nextCursor: string | null;
}

function dayText(day: string, language: string): string {
  const [year, month, date] = day.split('-').map(Number);
  if (!year || !month || !date) return day;
  return new Date(year, month - 1, date).toLocaleDateString(language);
}

function todayText(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Route `/todos`, "Việc của tôi": the ToDo list of Frappe for the signed-in person (`todo.py`: what is given to them, what they
 * gave). `GET /api/todos` answers only the caller's own, so the page needs no page authorization of its own. A row opens the
 * record; "Xong" is `assign_to.close`, the assignee's alone.
 */
export default function TodoPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const origin = useOriginState(t('todo.page.title'));
  const api = useApiClient();
  const toaster = useToaster();
  const [params, setParams] = useSearchParams();
  const asked = params.get('status');
  const status: Status = STATUSES.includes(asked as Status)
    ? (asked as Status)
    : 'open';
  const [items, setItems] = useState<readonly MyTodo[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [busy, setBusy] = useState<string | null>(null);

  const read = useCallback(
    async (cursor?: string): Promise<void> => {
      try {
        const { data } = await api.request<{ data: Page }>({
          path: '/todos',
          query: { status, limit: PAGE, ...(cursor ? { cursor } : {}) },
        });
        setItems((old) => (cursor ? [...old, ...data.items] : data.items));
        setNext(data.nextCursor);
        setState('ready');
      } catch {
        setState('failed');
      }
    },
    [api, status],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect -- a new status filter starts a new load
    setState('loading');
    void read();
  }, [read]);

  async function close(todo: MyTodo): Promise<void> {
    setBusy(todo.id);
    try {
      await api.request({
        path: `${recordPath(todo.record.type, todo.record.id)}/assignments/${encodeURIComponent(todo.assignee.id)}/close`,
        method: 'POST',
      });
      toaster.show({ type: 'success', title: t('todo.block.closed') });
      await read();
    } catch {
      toaster.show({
        type: 'error',
        title: t('todo.block.failed', { name: todo.assignee.name }),
      });
    } finally {
      setBusy(null);
    }
  }

  const person = (ref: PersonRef | null): string =>
    ref?.name || t('recordPage.someone');
  return (
    <PageContainer>
      <PageHeader
        icon={ListChecks}
        tone={SHELL_PAGE_TONES.todo}
        title={t('todo.page.title')}
        description={t('todo.page.description')}
      />
      <ToggleGroup
        aria-label={t('todo.page.status')}
        value={[status]}
        onValueChange={(value) => {
          const picked = value[0];
          if (!picked) return;
          const copy = new URLSearchParams(params);
          if (picked === 'open') copy.delete('status');
          else copy.set('status', picked);
          setParams(copy, { replace: true });
        }}
        className='w-fit'
        variant='outline'
      >
        {STATUSES.map((key) => (
          <ToggleGroupItem
            key={key}
            value={key}
            className='min-h-9 px-3 pointer-coarse:min-h-11'
          >
            {t(`todo.status.${key}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {state === 'loading' ? (
        <div className='grid gap-2' data-slot='todo-loading'>
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className='h-16 w-full' />
          ))}
        </div>
      ) : state === 'failed' ? (
        <div
          role='alert'
          className='flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm'
        >
          <span className='flex-1'>{t('todo.page.failed')}</span>
          <Button variant='outline' onClick={() => void read()}>
            {t('todo.page.retry')}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          tone={SHELL_PAGE_TONES.todo}
          title={t(`todo.page.empty.${status}`)}
          description={t('todo.page.emptyHint')}
        />
      ) : (
        <ul
          data-slot='todo-list'
          className='divide-y rounded-lg border bg-card'
        >
          {items.map((todo) => {
            const late =
              status === 'open' && !!todo.dueDate && todo.dueDate < todayText();
            return (
              <li
                key={todo.id}
                data-slot='todo-row'
                className='flex flex-wrap items-start gap-3 px-4 py-3'
              >
                <PersonAvatar
                  id={todo.assignee.id}
                  name={todo.assignee.name}
                  size={24}
                  decorative
                />
                <div className='min-w-0 flex-1 basis-64'>
                  <p className='text-sm font-medium break-words'>
                    {todo.description}
                  </p>
                  <p className='mt-0.5 text-sm break-words'>
                    <Link
                      to={`/records/${encodeURIComponent(todo.record.type)}/${encodeURIComponent(todo.record.id)}`}
                      state={origin}
                      className='text-primary underline-offset-2 hover:underline'
                    >
                      {t(todo.record.titleKey, {
                        defaultValue: todo.record.typeTitle,
                      })}
                      {todo.record.number ? ` ${todo.record.number}` : ''}
                    </Link>
                  </p>
                  <p
                    className={cn(
                      'mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground',
                      late && 'text-destructive',
                    )}
                  >
                    {todo.dueDate ? (
                      <span>
                        {t('todo.block.due', {
                          date: dayText(todo.dueDate, i18n.language),
                        })}
                      </span>
                    ) : null}
                    <span>{t(`todo.priority.${todo.priority}`)}</span>
                    {todo.mine ? (
                      todo.assignedBy ? (
                        <span>
                          {t('todo.page.from', {
                            name: person(todo.assignedBy),
                          })}
                        </span>
                      ) : null
                    ) : (
                      <span>
                        {t('todo.page.to', { name: person(todo.assignee) })}
                      </span>
                    )}
                  </p>
                </div>
                {status === 'open' && todo.mine ? (
                  <Button
                    variant='outline'
                    size='sm'
                    data-slot='todo-done'
                    className='pointer-coarse:min-h-11'
                    disabled={busy === todo.id}
                    onClick={() => void close(todo)}
                  >
                    <Check aria-hidden />
                    {t('todo.block.done')}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {next ? (
        <Button
          variant='outline'
          className='w-fit pointer-coarse:min-h-11'
          onClick={() => void read(next)}
        >
          {t('todo.page.more')}
        </Button>
      ) : null}
    </PageContainer>
  );
}
