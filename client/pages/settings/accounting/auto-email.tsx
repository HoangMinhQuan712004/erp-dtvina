import { createUuid, useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Download, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

import { AutoEmailDialog } from '#components/accounting-report/auto-email-dialog';
import {
  AUTO_EMAIL_ROOT,
  type AutoEmailRow,
} from '#components/accounting-report/auto-email-model';
import { saveStream } from '#components/excel/model';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Badge } from '#components/ui/badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';

import { refusalData } from '#lib/refusal-metadata';
import { SettingsModulePage } from '../settings-module-page.js';

type State =
  | { readonly phase: 'loading' }
  | { readonly phase: 'failed' }
  | { readonly phase: 'ready'; readonly rows: readonly AutoEmailRow[] };

const dayText = (value: string | null): string =>
  value
    ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`
    : '';

/**
 * Kế toán › Báo cáo › Gửi báo cáo qua email (Frappe's Auto Email Report list, `auto_email_report_list.js` and `auto_email_report.js`):
 * the reports that are mailed by themselves, who gets each, how often and in what format; "Gửi ngay" (`send_now`) and "Tải xuống"
 * (`download`) on each row. The daily job sends the rest (`server/accounting/auto-email-report.ts`). A person sees their own;
 * the manager of the accounting settings sees every one.
 */
export default function AccountingAutoEmailPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [state, setState] = useState<State>({ phase: 'loading' });
  const [editing, setEditing] = useState<AutoEmailRow | 'new' | null>(null);
  const [removing, setRemoving] = useState<AutoEmailRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Bumped to read the list again after a save or a delete.
  const [version, setVersion] = useState(0);
  const load = (): void => setVersion((value) => value + 1);
  useEffect(() => {
    let live = true;
    void api
      .request<{ data: AutoEmailRow[] }>({ path: AUTO_EMAIL_ROOT })
      .then((answer) => {
        if (live) setState({ phase: 'ready', rows: answer.data });
      })
      .catch(() => {
        if (live) setState({ phase: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [api, version]);

  async function sendNow(row: AutoEmailRow): Promise<void> {
    setBusyId(row.id);
    try {
      const answer = await api.request<{
        data: { sent: boolean; queued?: string[]; reason?: string };
      }>({
        path: `${AUTO_EMAIL_ROOT}/${encodeURIComponent(row.id)}/sendNow`,
        method: 'POST',
        json: {},
        headers: { 'Idempotency-Key': createUuid() },
      });
      toaster.show(
        answer.data.sent
          ? {
              type: 'success',
              title: t('accounting.autoEmail.sentNow', {
                to: (answer.data.queued ?? []).join(', '),
              }),
            }
          : {
              type: 'error',
              title: t(`accounting.autoEmail.notSent.${answer.data.reason}`),
            },
      );
    } catch (error) {
      const reason = (error as { reason?: string } | null)?.reason;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: t('accounting.autoEmail.failed'),
        }),
      });
    } finally {
      setBusyId(null);
    }
  }

  async function download(row: AutoEmailRow): Promise<void> {
    setBusyId(row.id);
    try {
      const stream = await api.stream({
        path: `${AUTO_EMAIL_ROOT}/${encodeURIComponent(row.id)}/download`,
      });
      await saveStream(
        stream,
        `${row.name}.${row.format === 'csv' || row.format === 'html' || row.format === 'pdf' ? row.format : 'xlsx'}`,
      );
    } catch {
      toaster.show({ type: 'error', title: t('accounting.autoEmail.failed') });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: AutoEmailRow): Promise<void> {
    setBusyId(row.id);
    try {
      await api.request({
        path: `${AUTO_EMAIL_ROOT}/${encodeURIComponent(row.id)}`,
        method: 'DELETE',
        headers: { 'Idempotency-Key': createUuid() },
      });
      setRemoving(null);
      load();
    } catch {
      toaster.show({ type: 'error', title: t('accounting.autoEmail.failed') });
    } finally {
      setBusyId(null);
    }
  }

  const rows = state.phase === 'ready' ? state.rows : [];
  return (
    <SettingsModulePage
      layout='form'
      ownPage
      title={t('accounting.autoEmail.tab')}
      description={t('accounting.autoEmail.intro')}
    >
      <div className='flex flex-col gap-4' data-slot='auto-email-page'>
        <div className='flex flex-wrap items-center justify-end gap-2'>
          <Button
            type='button'
            data-slot='auto-email-new'
            className='pointer-coarse:min-h-11'
            onClick={() => setEditing('new')}
          >
            <Plus aria-hidden />
            {t('accounting.autoEmail.add')}
          </Button>
        </div>
        {state.phase === 'loading' ? (
          <Skeleton className='h-32 w-full' />
        ) : null}
        {state.phase === 'failed' ? (
          <p className='text-sm text-destructive'>
            {t('accounting.autoEmail.loadFailed')}
          </p>
        ) : null}
        {state.phase === 'ready' && !rows.length ? (
          <p className='rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground'>
            {t('accounting.autoEmail.empty')}
          </p>
        ) : null}
        <ul className='flex flex-col gap-2' data-slot='auto-email-list'>
          {rows.map((row) => (
            <li
              key={row.id}
              data-slot='auto-email-row'
              className='flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between'
            >
              <div className='min-w-0'>
                <div className='flex flex-wrap items-center gap-2'>
                  <span className='truncate font-medium'>{row.name}</span>
                  <Badge variant={row.enabled ? 'default' : 'secondary'}>
                    {row.enabled
                      ? t('accounting.autoEmail.on')
                      : t('accounting.autoEmail.off')}
                  </Badge>
                </div>
                <p className='text-sm text-muted-foreground'>
                  {t(`accounting.autoEmail.frequency.${row.frequency}`)}
                  {row.frequency === 'weekly'
                    ? ` ${t(`accounting.autoEmail.day.${row.dayOfWeek}`)}`
                    : ''}
                  {' - '}
                  {t(`accounting.autoEmail.format.${row.format}`)}
                  {' - '}
                  {row.emailTo.split('\n').join(', ')}
                </p>
                {row.lastSentOn ? (
                  <p className='text-xs text-muted-foreground'>
                    {t('accounting.autoEmail.lastSent', {
                      date: dayText(row.lastSentOn),
                    })}
                  </p>
                ) : null}
              </div>
              <div className='flex shrink-0 flex-wrap gap-2'>
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  disabled={busyId === row.id}
                  data-slot='auto-email-send'
                  className='pointer-coarse:min-h-11'
                  onClick={() => void sendNow(row)}
                >
                  <Send aria-hidden />
                  {t('accounting.autoEmail.sendNow')}
                </Button>
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  disabled={busyId === row.id}
                  data-slot='auto-email-download'
                  className='pointer-coarse:min-h-11'
                  onClick={() => void download(row)}
                >
                  <Download aria-hidden />
                  {t('accounting.autoEmail.download')}
                </Button>
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  aria-label={t('accounting.autoEmail.edit')}
                  className='pointer-coarse:min-h-11'
                  onClick={() => setEditing(row)}
                >
                  <Pencil aria-hidden />
                </Button>
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  aria-label={t('accounting.autoEmail.delete')}
                  className='pointer-coarse:min-h-11'
                  onClick={() => setRemoving(row)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {editing ? (
        <AutoEmailDialog
          open
          row={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      ) : null}
      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('accounting.autoEmail.deleteTitle', {
                name: removing?.name ?? '',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('accounting.autoEmail.deleteBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus>
              {t('accounting.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              onClick={(event) => {
                event.preventDefault();
                if (removing) void remove(removing);
              }}
            >
              {t('accounting.autoEmail.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsModulePage>
  );
}
