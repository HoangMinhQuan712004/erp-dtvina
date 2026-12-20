import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookmarkIcon } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactElement,
} from 'react';
import { cn } from 'cn';

import { ToolbarOverlay } from '#components/list-toolbar';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useFeatureOff } from '#lib/features';

/** A report saved from a report (ERPNext Custom Report): its name and the filters it keeps, as the query of the screen. */
export interface CustomReport {
  readonly id: string;
  readonly report: string;
  readonly name: string;
  readonly filters: string;
}

/**
 * The reports saved from one report, site-wide like ERPNext's Custom Reports (`GET /api/accounting/customReports`), and the way to
 * save one (`save_report`: a name that exists is updated). `reportKey` is the report they are saved from.
 */
function useCustomReports(reportKey: string): {
  readonly reports: readonly CustomReport[];
  readonly save: (name: string, filters: string) => Promise<boolean | null>;
} {
  const api = useApiClient();
  // `/api/accounting/customReports` is closed with Kế toán: nothing is asked while it is off (the equipment reports keep no saved views).
  const booksOff = useFeatureOff('accounting');
  const [reports, setReports] = useState<readonly CustomReport[]>([]);
  const read = useCallback(async (): Promise<void> => {
    try {
      const { data } = await api.request<{ data: CustomReport[] }>({
        path: 'accounting/customReports',
        query: { report: reportKey },
      });
      setReports(data);
    } catch {
      setReports([]);
    }
  }, [api, reportKey]);
  useEffect(() => {
    if (booksOff) return;
    let live = true;
    api
      .request<{ data: CustomReport[] }>({
        path: 'accounting/customReports',
        query: { report: reportKey },
      })
      .then(({ data }) => {
        if (live) setReports(data);
      })
      .catch(() => {
        if (live) setReports([]);
      });
    return () => {
      live = false;
    };
  }, [api, reportKey, booksOff]);
  const save = useCallback(
    async (name: string, filters: string): Promise<boolean | null> => {
      if (booksOff) return null;
      try {
        const { data } = await api.request<{ data: { created: boolean } }>({
          path: 'accounting/customReports',
          method: 'POST',
          json: { report: reportKey, name, filters },
        });
        await read();
        return data.created;
      } catch {
        return null;
      }
    },
    [api, reportKey, read, booksOff],
  );
  return { reports, save };
}

/** "Save Report": one field, the Report Name (`query_report.js`, the dialog of "Save"). */
function SaveReportForm({
  onSubmit,
  onCancel,
}: {
  readonly onSubmit: (name: string) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const trimmed = name.trim();
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (trimmed) onSubmit(trimmed);
  };
  return (
    <form
      data-slot='save-report-form'
      className='flex flex-col gap-3 p-3'
      onSubmit={submit}
    >
      <p className='text-sm font-medium'>
        {t('accountingReports.custom.saveTitle')}
      </p>
      <label className='flex flex-col gap-1.5 text-sm'>
        <span className='text-muted-foreground'>
          {t('accountingReports.custom.name')}
        </span>
        <Input
          autoFocus
          required
          value={name}
          maxLength={140}
          aria-label={t('accountingReports.custom.name')}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className='flex justify-end gap-2'>
        <Button
          type='button'
          variant='ghost'
          className='pointer-coarse:min-h-11'
          onClick={onCancel}
        >
          {t('accountingReports.custom.cancel')}
        </Button>
        <Button
          type='submit'
          disabled={!trimmed}
          className='pointer-coarse:min-h-11'
        >
          {t('accountingReports.custom.save')}
        </Button>
      </div>
    </form>
  );
}

/**
 * The saved reports of a report: "Save" (the menu of `query_report.js`) and "Related Reports" (`set_related_reports_dropdown`, the
 * reports saved from the same base; nothing to list, nothing drawn but "Save"). A press on a related report puts its filters back on the
 * address, as opening it does in ERPNext. `controlled` opens it from the "⋯" menu of a narrow toolbar.
 */
export function CustomReportsMenu({
  reportKey,
  query,
  apply,
  controlled,
}: {
  readonly reportKey: string;
  /** The filters now on the screen, as the query a saved report keeps. */
  readonly query: string;
  readonly apply: (saved: string) => void;
  readonly controlled?: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
  };
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const { reports, save } = useCustomReports(reportKey);
  const [own, setOwn] = useState(false);
  const [saving, setSaving] = useState(false);
  const open = controlled ? controlled.open : own;
  const setOpen = (next: boolean): void => {
    if (controlled) controlled.onOpenChange(next);
    else setOwn(next);
    if (!next) setSaving(false);
  };
  const row =
    'flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-12';
  return (
    <ToolbarOverlay
      open={open}
      onOpenChange={setOpen}
      title={t('accountingReports.custom.title')}
      trigger={
        controlled ? (
          <span hidden aria-hidden />
        ) : (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            data-slot='custom-reports'
            aria-label={t('accountingReports.custom.title')}
            title={t('accountingReports.custom.title')}
            className='pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-lg:px-2'
          >
            <BookmarkIcon aria-hidden />
            <span className='max-lg:sr-only'>
              {t('accountingReports.custom.title')}
            </span>
          </Button>
        )
      }
    >
      {saving ? (
        <SaveReportForm
          onCancel={() => setSaving(false)}
          onSubmit={(name) => {
            void save(name, query).then((created) => {
              if (created === null) {
                toaster.show({
                  type: 'error',
                  title: t('accountingReports.custom.failed'),
                });
                return;
              }
              setOpen(false);
              toaster.show({
                type: 'success',
                title: created
                  ? t('accountingReports.custom.saved', { name })
                  : t('accountingReports.custom.updated'),
              });
            });
          }}
        />
      ) : (
        <div role='menu' className='flex flex-col gap-0.5 p-1'>
          {reports.length ? (
            <>
              <p className='px-2 pt-1 text-xs text-muted-foreground'>
                {t('accountingReports.custom.related')}
              </p>
              {reports.map((report) => (
                <button
                  key={report.id}
                  type='button'
                  role='menuitem'
                  className={cn(row, 'min-w-0')}
                  onClick={() => {
                    apply(report.filters);
                    setOpen(false);
                  }}
                >
                  <span className='min-w-0 flex-1 truncate'>{report.name}</span>
                </button>
              ))}
            </>
          ) : null}
          <div
            className={cn(reports.length && 'mt-1 border-t border-border pt-1')}
          >
            <button
              type='button'
              role='menuitem'
              className={cn(row, 'text-primary')}
              onClick={() => setSaving(true)}
            >
              {t('accountingReports.custom.saveReport')}
            </button>
          </div>
        </div>
      )}
    </ToolbarOverlay>
  );
}
