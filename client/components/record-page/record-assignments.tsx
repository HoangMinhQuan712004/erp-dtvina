import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, Plus, UserPlus, X } from 'lucide-react';
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import { DocDialog, DocField } from '#components/document-form';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Label } from '#components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Textarea } from '#components/ui/textarea';

import { UserPicker } from '../../pages/settings/organization/user-picker.js';
import type { OrgPerson } from '../../pages/settings/organization/model.js';
import { useRecordPage } from './context.js';
import { recordPath, type RecordTodo } from './model.js';
import { SideSection, SideSectionAction } from './side-section.js';

/** The people the block names before "Xem tất cả" (`assign_to.js`: `count === 3`). */
const SHOWN = 3;
const PRIORITIES = ['high', 'medium', 'low'] as const;

/** A `yyyy-mm-dd` day as the language writes it, read as a calendar day and not as midnight in some zone. */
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
 * One person of "Được giao" (`assign_to.js` `get_assignment_row`): the person; for the assignee a "Xong" button
 * (`close`); for the assignee and whoever may edit the record a "Huỷ giao" button (`remove`). The note and the date
 * read under the name, so a dialog of many people stays one line each.
 */
function AssignmentRow({
  todo,
  canCancel,
  busy,
  onClose,
  onCancel,
}: {
  readonly todo: RecordTodo;
  readonly canCancel: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const late = !!todo.dueDate && todo.dueDate < todayText();
  return (
    <li
      data-slot='assignment-row'
      data-user={todo.assignee.id}
      className='group/item flex min-h-11 items-start gap-2 py-1'
    >
      <PersonAvatar
        id={todo.assignee.id}
        name={todo.assignee.name}
        size={24}
        decorative
      />
      <div className='min-w-0 flex-1'>
        <p className='min-w-0 text-sm break-words'>{todo.assignee.name}</p>
        <p
          className={cn(
            'flex flex-wrap gap-x-3 text-xs text-muted-foreground',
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
          {todo.priority !== 'medium' ? (
            <span>{t(`todo.priority.${todo.priority}`)}</span>
          ) : null}
        </p>
        {todo.description ? (
          <p className='mt-0.5 text-xs break-words text-muted-foreground'>
            {todo.description}
          </p>
        ) : null}
      </div>
      <div className='flex shrink-0 items-center'>
        {todo.mine ? (
          <Button
            variant='ghost'
            size='icon-sm'
            data-slot='assignment-close'
            aria-label={t('todo.block.done')}
            title={t('todo.block.done')}
            disabled={busy}
            onClick={onClose}
          >
            <Check aria-hidden />
          </Button>
        ) : null}
        {canCancel ? (
          <Button
            variant='ghost'
            size='icon-sm'
            data-slot='assignment-cancel'
            aria-label={t('todo.block.cancel', { name: todo.assignee.name })}
            title={t('todo.block.cancel', { name: todo.assignee.name })}
            disabled={busy}
            onClick={onCancel}
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/**
 * "Thêm vào việc cần làm" (`AssignToDialog`): "Giao cho tôi", the people, "Hoàn thành trước", the priority and the comment.
 * The people are those who may be given this record (`GET …/assignOptions`).
 */
export function AssignDialog({
  open,
  onClose,
  type,
  recordId,
  onDone,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly type: string;
  readonly recordId: string;
  readonly onDone: (todos: readonly RecordTodo[]) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const submission = useSubmission();
  const me = session?.user;
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [date, setDate] = useState('');
  const [priority, setPriority] = useState<string>('medium');
  const [description, setDescription] = useState('');
  const [problem, setProblem] = useState('');
  const mine = !!me && people.some((person) => person.id === me.id);
  const busy = submission.submitting;

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect -- the dialog opens blank each time, as Frappe's dialog does
    setPeople([]);
    setDate('');
    setPriority('medium');
    setDescription('');
    setProblem('');
  }, [open]);

  async function save(): Promise<void> {
    if (!people.length || busy) return;
    const input = {
      assignTo: people.map((person) => person.id),
      description: description.trim() || undefined,
      date: date || undefined,
      priority,
    };
    try {
      const result = await submission.run(
        { type, recordId, input },
        (idempotencyKey) =>
          api
            .request<{
              data: {
                assignments: RecordTodo[];
                alreadyAssigned: { id: string; name: string }[];
              };
            }>({
              path: `${recordPath(type, recordId)}/assignments`,
              method: 'POST',
              headers: { 'Idempotency-Key': idempotencyKey },
              json: input,
            })
            .then(({ data }) => data),
      );
      if (!result) return;
      if (result.alreadyAssigned.length)
        toaster.show({
          type: 'info',
          title: t('todo.dialog.already', {
            names: result.alreadyAssigned
              .map((person) => person.name)
              .join(', '),
          }),
        });
      else toaster.show({ type: 'success', title: t('todo.dialog.added') });
      onDone(result.assignments);
      onClose();
    } catch (error) {
      const failure = error as { reason?: string } | null;
      setProblem(
        t(`todo.errors.${failure?.reason}`, {
          defaultValue: t('todo.dialog.failed'),
        }),
      );
    }
  }

  if (!open) return null;
  const priorities = PRIORITIES.map((key) => ({
    value: key,
    label: t(`todo.priority.${key}`),
  }));
  return (
    <DocDialog
      open={open}
      onClose={onClose}
      size='md'
      title={t('todo.dialog.title')}
      busy={busy}
      dirty={!!people.length || !!description}
      primary={{
        label: t('todo.dialog.add'),
        onSelect: () => void save(),
        disabled: busy || !people.length,
      }}
    >
      <div className='grid gap-4' data-slot='assign-dialog'>
        {me ? (
          <div className='flex min-h-8 items-center gap-2 pointer-coarse:min-h-11'>
            <Checkbox
              id='assign-me'
              checked={mine}
              onCheckedChange={(checked) =>
                setPeople(
                  checked
                    ? [
                        ...people.filter((person) => person.id !== me.id),
                        { id: me.id, name: me.name },
                      ]
                    : people.filter((person) => person.id !== me.id),
                )
              }
            />
            <Label htmlFor='assign-me'>{t('todo.dialog.me')}</Label>
          </div>
        ) : null}
        <DocField
          name='assignTo'
          label={t('todo.dialog.people')}
          htmlFor='assign-people'
          required
          {...(problem ? { error: problem } : {})}
        >
          <UserPicker
            id='assign-people'
            label={t('todo.dialog.people')}
            multiple
            value={people}
            onChange={setPeople}
            source={`${recordPath(type, recordId)}/assignOptions`}
          />
        </DocField>
        <div className='grid gap-4 sm:grid-cols-2'>
          <DocField
            name='date'
            label={t('todo.dialog.date')}
            htmlFor='assign-date'
          >
            <DatePicker
              id='assign-date'
              label={t('todo.dialog.date')}
              value={date}
              onChange={setDate}
            />
          </DocField>
          <DocField
            name='priority'
            label={t('todo.dialog.priority')}
            htmlFor='assign-priority'
          >
            <Select
              items={priorities}
              value={priority}
              onValueChange={(next) => setPriority(String(next))}
            >
              <SelectTrigger
                id='assign-priority'
                className='w-full pointer-coarse:min-h-11'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {priorities.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </DocField>
        </div>
        <DocField
          name='description'
          label={t('todo.dialog.comment')}
          htmlFor='assign-comment'
        >
          <Textarea
            id='assign-comment'
            rows={3}
            maxLength={5000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </DocField>
      </div>
    </DocDialog>
  );
}

/** "Xem tất cả" (`AssignmentDialog`): every person with their buttons. */
function AllDialog({
  open,
  onClose,
  rows,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly rows: ReactNode;
}): ReactElement | null {
  const { t } = useTranslation();
  if (!open) return null;
  return (
    <DocDialog
      open={open}
      onClose={onClose}
      size='md'
      title={t('todo.block.all')}
      primary={{ label: t('todo.block.close'), onSelect: onClose }}
    >
      <ul data-slot='assignment-all' className='divide-y'>
        {rows}
      </ul>
    </DocDialog>
  );
}

/**
 * "Được giao" in the record's side column: who the record is given to (the thanh bên "Assigned To" of a Frappe form). It reads
 * the bundle's `assignments` and keeps the list the actions answer with, so nothing is fetched on its own.
 */
/**
 * The block of Frappe's form sidebar (`assign_to.js`). `placement='main'` puts it in the foot of a narrow page and of a document frame,
 * which has no side column.
 */
export function AssignmentsBlock({
  placement = 'side',
}: {
  /** `row`: a row of the "Người" group at the end of the property column (rule 25): label left, "Giao" right, people under. */
  readonly placement?: 'side' | 'main' | 'row';
} = {}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { bundle } = useRecordPage();
  const type = bundle.type.key;
  const recordId = String(bundle.record.id);
  const [items, setItems] = useState<readonly RecordTodo[]>(
    bundle.assignments ?? [],
  );
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect, @eslint-react/set-state-in-effect -- the page bundle is the source; a refresh of it replaces the local list
    setItems(bundle.assignments ?? []);
  }, [bundle.assignments]);
  // A cancelled document is closed to new work, as a record that cannot be edited (the server still decides).
  async function act(
    todo: RecordTodo,
    path: string,
    method: 'POST' | 'DELETE',
    done: string,
  ): Promise<void> {
    setBusy(true);
    try {
      const answer = await api.request<{ data: RecordTodo[] }>({
        path,
        method,
      });
      setItems(answer.data);
      toaster.show({ type: 'success', title: done });
      if (!answer.data.length) setAll(false);
    } catch {
      toaster.show({
        type: 'error',
        title: t('todo.block.failed', { name: todo.assignee.name }),
      });
    } finally {
      setBusy(false);
    }
  }
  const row = (todo: RecordTodo): ReactElement => (
    <AssignmentRow
      key={todo.id}
      todo={todo}
      busy={busy}
      canCancel={todo.mine || bundle.permissions.update}
      onClose={() =>
        void act(
          todo,
          `${recordPath(type, recordId)}/assignments/${encodeURIComponent(todo.assignee.id)}/close`,
          'POST',
          t('todo.block.closed'),
        )
      }
      onCancel={() =>
        void act(
          todo,
          `${recordPath(type, recordId)}/assignments/${encodeURIComponent(todo.assignee.id)}`,
          'DELETE',
          t('todo.block.removed', { name: todo.assignee.name }),
        )
      }
    />
  );
  if (placement === 'row')
    return (
      <div data-slot='record-assignments' data-placement='row'>
        <div className='flex min-h-8 items-center justify-between gap-3 text-[13px]'>
          <span className='text-muted-foreground'>{t('todo.block.title')}</span>
          <button
            type='button'
            data-slot='assignment-add'
            title={t('todo.block.add')}
            className='inline-flex min-h-8 items-center gap-1 text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
            onClick={() => setAdding(true)}
          >
            <UserPlus aria-hidden className='size-3.5' />
            {t('doc.frame.assign')}
          </button>
        </div>
        {items.length ? <ul>{items.slice(0, SHOWN).map(row)}</ul> : null}
        {items.length > SHOWN ? (
          <button
            type='button'
            data-slot='assignment-view-all'
            className='mt-1 min-h-8 text-xs text-muted-foreground underline-offset-2 hover:underline pointer-coarse:min-h-11'
            onClick={() => setAll(true)}
          >
            {t('todo.block.viewAll', { count: items.length })}
          </button>
        ) : null}
        <AssignDialog
          open={adding}
          onClose={() => setAdding(false)}
          type={type}
          recordId={recordId}
          onDone={setItems}
        />
        <AllDialog
          open={all}
          onClose={() => setAll(false)}
          rows={items.map(row)}
        />
      </div>
    );
  return (
    <SideSection
      title={t('todo.block.title')}
      count={items.length}
      dataSlot='record-assignments'
      placement={placement}
      action={
        <SideSectionAction
          icon={Plus}
          label={t('todo.block.add')}
          onClick={() => setAdding(true)}
        />
      }
    >
      {items.length ? (
        <ul>{items.slice(0, SHOWN).map(row)}</ul>
      ) : (
        <p className='flex min-h-8 items-center gap-2 text-sm text-muted-foreground'>
          <UserPlus aria-hidden className='size-4 shrink-0' />
          {t('todo.block.empty')}
        </p>
      )}
      {items.length > SHOWN ? (
        <button
          type='button'
          data-slot='assignment-view-all'
          className='mt-1 min-h-8 text-xs text-muted-foreground underline-offset-2 hover:underline pointer-coarse:min-h-11'
          onClick={() => setAll(true)}
        >
          {t('todo.block.viewAll', { count: items.length })}
        </button>
      ) : null}
      <AssignDialog
        open={adding}
        onClose={() => setAdding(false)}
        type={type}
        recordId={recordId}
        onDone={setItems}
      />
      <AllDialog
        open={all}
        onClose={() => setAll(false)}
        rows={items.map(row)}
      />
    </SideSection>
  );
}
