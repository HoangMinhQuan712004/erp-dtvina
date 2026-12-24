import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  DownloadIcon,
  FileTextIcon,
  PrinterIcon,
  RefreshCwIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';

import { Loading } from '#components/loading';
import { TouchSwitch } from '#components/touch-switch';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import {
  printRefusal,
  readRun,
  runBlob,
  saveBlob,
  sendPrint,
  PRINT_LANGUAGES,
  toPrintLanguage,
  usePrintLabels,
  usePrintLanguageReady,
  usePrintStartLanguage,
  usePrintTemplates,
  templateNameLines,
  type PrintLabels,
  type PrintLanguage,
  type PrintTarget,
  type PrintTemplate,
} from './model.js';
import { PdfPages } from './pdf-pages.js';

const AUTO = 'auto';
const POLL_MS = 1000;

type View =
  | {
      readonly state: 'loading';
      readonly done?: number;
      readonly total?: number;
    }
  | { readonly state: 'ready'; readonly url: string; readonly blob: Blob }
  | { readonly state: 'failed'; readonly reason: string | undefined };

/** The template a print without a record's own choice starts from: the default, for a report the one its method names. */
function defaultTemplate(
  list: readonly PrintTemplate[],
  method: string | undefined,
): PrintTemplate | undefined {
  const fits = list.filter(
    (item) =>
      !item.whenField ||
      (item.whenField === 'method' && item.whenValue === method),
  );
  return (
    fits.find((item) => item.isDefault && item.whenField) ??
    fits.find((item) => item.isDefault) ??
    fits[0] ??
    list[0]
  );
}

const targetKey = (target: PrintTarget): string =>
  target.kind === 'document' ? target.type : target.report;

/**
 * The print screen (ERPNext's print view): a dialog with the template to print from (the one it will use is chosen), the company
 * header on or off, the PDF as it will print, "In" (the browser's print box), "Tải PDF" and, when the template is a Word or
 * Excel file, "Tải Word" or "Tải Excel". Several records print as one PDF the server makes in the background; the screen
 * follows its progress and shows the PDF when it is done. `.agents/rules/print.md`.
 */
export function PrintDialog({
  open,
  onOpenChange,
  target,
  title,
  fixedTemplate,
  preview = false,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly target: PrintTarget;
  /** What the dialog is about: the record's number, "3 chứng từ", the report's name. */
  readonly title: string;
  /** A template the screen is for (the preview of one); the choice of template is not shown. */
  readonly fixedTemplate?: string;
  /** A manager's trial of a template on a real record: `erp.print` `manage` instead of `print`. */
  readonly preview?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const key = targetKey(target);
  // A manager's preview reads the template itself, so a turned-off one can be tried; everyone else sees the turned-on ones.
  const templates = usePrintTemplates(
    { kind: target.kind, key },
    open,
    preview,
  );
  const [picked, setPicked] = useState<string>();
  const list = templates.data ?? [];
  // Several records of a type with conditional templates: the server chooses for each one, unless the person names one.
  const perRecord =
    target.kind === 'document' &&
    target.ids.length > 1 &&
    list.some((item) => item.whenField);
  // The language a print starts in, in Frappe's order (print.js `set_default_print_language`): the document's own, then the
  // template's default, then the person's. The person may change it here; the labels and the template's words follow it.
  const [pickedLanguage, setPickedLanguage] = useState<PrintLanguage>();
  const firstId = target.kind === 'document' ? target.ids[0] : undefined;
  const asked =
    fixedTemplate ?? (picked === AUTO ? undefined : (picked ?? undefined));
  const start = usePrintStartLanguage(
    target.kind === 'document' && firstId
      ? { type: target.type, id: firstId }
      : undefined,
    asked,
    preview,
    open,
  );
  const fallback = defaultTemplate(
    list,
    target.kind === 'report' ? target.method : undefined,
  );
  // The template the print is made from, named before it is asked for; none while the server chooses for each record.
  const templateId =
    asked ??
    (perRecord
      ? undefined
      : target.kind === 'document' && target.ids.length === 1
        ? start.language === undefined
          ? undefined
          : (start.templateId ?? fallback?.id)
        : fallback?.id);
  const chosen = list.find((item) => item.id === templateId);
  const known =
    templates.data !== undefined &&
    (target.kind === 'report' || start.language !== undefined);
  // A template without words of its own (the circulars' forms) prints in Vietnamese: there is nothing to choose.
  const follows = chosen
    ? chosen.followsLanguage
    : known
      ? list.some((item) => item.followsLanguage)
      : undefined;
  const language: PrintLanguage | undefined =
    follows === false
      ? 'vi-VN'
      : (pickedLanguage ??
        (known
          ? ((target.kind === 'report'
              ? chosen?.defaultPrintLanguage
              : start.language) ??
            toPrintLanguage(i18n.language) ??
            'vi-VN')
          : undefined));
  const languageReady = usePrintLanguageReady(language);
  const documentLabels = usePrintLabels(
    target.kind === 'document' ? target.type : undefined,
    open && target.kind === 'document' && !!language,
    language,
  );
  const [letterhead, setLetterhead] = useState(true);
  // What the screen shows is kept with the request it answers: a changed request shows "loading" at once, without the
  // effect having to set state before it starts.
  const [stored, setStored] = useState<{
    readonly forKey: string;
    readonly view: View;
  }>();
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);

  const labelsNow: PrintLabels | undefined =
    target.kind === 'document'
      ? documentLabels.labels
      : languageReady
        ? {
            ...(typeof target.labels === 'function'
              ? language
                ? target.labels(language)
                : undefined
              : target.labels),
            $type: { title: target.title },
          }
        : undefined;
  // The words are built again on every render; the print starts again only when a word changes, so the effect below
  // depends on this stable copy (a fresh object each time would start a print, set the state and loop).
  const labelsText = labelsNow ? JSON.stringify(labelsNow) : undefined;
  const labels = useMemo<PrintLabels | undefined>(
    () => (labelsText ? (JSON.parse(labelsText) as PrintLabels) : undefined),
    [labelsText],
  );
  const ids = target.kind === 'document' ? target.ids.join(',') : '';
  const filters =
    target.kind === 'report' ? JSON.stringify(target.filters) : '';
  const method = target.kind === 'report' ? (target.method ?? '') : '';
  const runKey = JSON.stringify([
    templateId,
    letterhead,
    ids,
    filters,
    method,
    key,
    attempt,
    preview,
    language,
    labelsText,
    templates.data?.map((item) => item.id),
  ]);
  const view: View =
    templates.data?.length === 0
      ? { state: 'failed', reason: 'NO_TEMPLATE' }
      : stored?.forKey === runKey
        ? stored.view
        : { state: 'loading' };

  useEffect(() => {
    if (!open) return undefined;
    if (!templates.data || !labels || !language) return undefined;
    if (templates.data.length === 0) return undefined;
    const abort = new AbortController();
    let revoke: string | undefined;
    const show = (next: View): void =>
      setStored({ forKey: runKey, view: next });
    const request = {
      ...(templateId ? { templateId } : {}),
      output: 'pdf' as const,
      letterhead,
      labels,
      language,
      ...(preview ? { preview: true } : {}),
    };
    const finish = (blob: Blob) => {
      if (abort.signal.aborted) return;
      revoke = URL.createObjectURL(blob);
      show({ state: 'ready', url: revoke, blob });
    };
    const follow = async (id: string) => {
      for (;;) {
        const run = await readRun(api, id, abort.signal);
        if (abort.signal.aborted) return;
        if (run.status === 'failed')
          throw Object.assign(new Error(run.message ?? 'failed'), {
            runFailed: run.message,
          });
        if (run.status === 'done') {
          finish(await runBlob(api, id, abort.signal));
          return;
        }
        show({
          state: 'loading',
          done: run.processed,
          total: run.total ?? undefined,
        });
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, POLL_MS);
          abort.signal.addEventListener(
            'abort',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
      }
    };
    void (async () => {
      try {
        let answer;
        try {
          answer = await sendPrint(api, target, request, abort.signal);
        } catch (error) {
          // A report too big for one answer goes to the background and is followed like a run.
          if (
            target.kind === 'report' &&
            printRefusal(error).reason === 'REPORT_TOO_LARGE'
          )
            answer = await sendPrint(
              api,
              target,
              { ...request, background: true },
              abort.signal,
            );
          else throw error;
        }
        if (abort.signal.aborted) return;
        if (answer.kind === 'file') finish(answer.blob);
        else await follow(answer.run.id);
      } catch (error) {
        if (abort.signal.aborted) return;
        const runFailed = (error as { runFailed?: string }).runFailed;
        const reason = runFailed?.split(':')[0];
        show({
          state: 'failed',
          reason: reason ?? printRefusal(error).reason,
        });
      }
    })();
    return () => {
      abort.abort();
      if (revoke) URL.revokeObjectURL(revoke);
    };
    // The target is read by the strings that stand for it: the same records and filters print the same way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    templates.data,
    labels,
    language,
    templateId,
    letterhead,
    ids,
    filters,
    method,
    key,
    attempt,
    preview,
    runKey,
  ]);

  // "In" opens the PDF in a tab of its own and the browser's own viewer prints it from there. Printing a PDF held in a
  // hidden frame was tried first and left out: Chrome on Android and Safari on iOS do not print a frame's PDF, and a
  // tab opened by a tap works on every machine. When the browser refuses the tab, the file is saved instead.
  const printNow = useCallback(() => {
    if (view.state !== 'ready') return;
    const tab = window.open(view.url, '_blank');
    if (!tab) void saveBlob(view.blob, `${target.fileName}.pdf`);
  }, [view, target.fileName]);

  const fileBase = target.fileName;
  const downloadPdf = () => {
    if (view.state === 'ready') void saveBlob(view.blob, `${fileBase}.pdf`);
  };
  const downloadNative = async () => {
    if (!labels || !nativeFormat) return;
    setBusy(true);
    try {
      const answer = await sendPrint(
        api,
        target,
        {
          ...(chosen ? { templateId: chosen.id } : {}),
          output: 'native',
          letterhead,
          labels,
          ...(language ? { language } : {}),
          ...(preview ? { preview: true } : {}),
        },
        undefined,
        nativeFormat,
      );
      if (answer.kind === 'file')
        await saveBlob(answer.blob, `${fileBase}.${nativeFormat}`);
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(`print.errors.${printRefusal(error).reason ?? 'GENERIC'}`, {
          defaultValue: t('print.errors.GENERIC'),
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  const items = [
    ...(perRecord ? [{ value: AUTO, label: t('print.dialog.auto') }] : []),
    ...list.map((item) => ({
      value: item.id,
      label: templateNameLines(item.name).title,
    })),
  ];
  const single = target.kind === 'report' || target.ids.length === 1;
  const nativeFormat = chosen?.format;
  const nativeLabel = nativeFormat
    ? t(
        nativeFormat === 'xlsx'
          ? 'print.dialog.downloadExcel'
          : 'print.dialog.downloadWord',
      )
    : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-slot='print-dialog'
        // On a phone the preview takes the whole screen (as the command palette does): a page of A4 needs every pixel to be read.
        className='flex h-[92dvh] max-h-[92dvh] w-[calc(100vw-1rem)] max-w-5xl flex-col gap-3 sm:max-w-5xl max-sm:inset-0 max-sm:h-dvh max-sm:max-h-none max-sm:w-screen max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:ring-0'
      >
        <DialogHeader>
          <DialogTitle>
            {t('print.dialog.titleFor', { name: title })}
          </DialogTitle>
          <DialogDescription className='sr-only'>
            {t('print.dialog.description')}
          </DialogDescription>
        </DialogHeader>
        <div
          data-slot='print-options'
          className='flex flex-wrap items-center gap-x-4 gap-y-2'
        >
          {fixedTemplate || list.length < 2 || !(perRecord || chosen) ? null : (
            <Select
              items={items}
              value={templateId ?? AUTO}
              onValueChange={(value) => setPicked(String(value ?? AUTO))}
            >
              <SelectTrigger
                aria-label={t('print.dialog.template')}
                data-slot='print-template'
                className='min-w-0 flex-1 basis-full pointer-coarse:data-[size=default]:h-11 sm:w-80 sm:flex-none sm:basis-auto'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent
                align='start'
                alignItemWithTrigger={false}
                className='w-max min-w-(--anchor-width) max-w-[min(32rem,calc(100vw-1rem))]'
              >
                {items.map((item) => {
                  const template = list.find((one) => one.id === item.value);
                  const note = template
                    ? templateNameLines(template.name).note
                    : undefined;
                  return (
                    <SelectItem
                      key={item.value}
                      value={item.value}
                      className='pointer-coarse:min-h-11 [&>div]:min-w-0 [&>div]:shrink [&>div]:whitespace-normal'
                    >
                      <span className='flex flex-col'>
                        <span>{item.label}</span>
                        {note ? (
                          <span className='text-muted-foreground text-xs'>
                            {note}
                          </span>
                        ) : null}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          )}
          {!follows ? null : (
            <Select
              items={PRINT_LANGUAGES.map((item) => ({
                value: item,
                label: t(`print.languages.${item}`),
              }))}
              value={language ?? ''}
              onValueChange={(value) =>
                setPickedLanguage(value as PrintLanguage)
              }
            >
              <SelectTrigger
                aria-label={t('print.dialog.language')}
                data-slot='print-language'
                className='min-w-0 flex-1 pointer-coarse:data-[size=default]:h-11 sm:w-44 sm:flex-none'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRINT_LANGUAGES.map((item) => (
                  <SelectItem
                    key={item}
                    value={item}
                    className='pointer-coarse:min-h-11'
                  >
                    {t(`print.languages.${item}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <TouchSwitch
            id='print-letterhead'
            checked={letterhead}
            onCheckedChange={setLetterhead}
            label={t('print.dialog.letterhead')}
          />
        </div>
        <div
          data-slot='print-view'
          className='bg-muted/40 relative min-h-0 flex-1 overflow-hidden rounded-md border'
        >
          {view.state === 'ready' ? <PdfPages blob={view.blob} /> : null}
          {view.state === 'loading' ? (
            <div className='flex h-full flex-col items-center justify-center gap-2'>
              <Loading />
              <p className='text-muted-foreground text-sm'>
                {view.total
                  ? t('print.dialog.progress', {
                      done: view.done ?? 0,
                      total: view.total,
                    })
                  : t('print.dialog.preparing')}
              </p>
            </div>
          ) : null}
          {view.state === 'failed' ? (
            <div
              role='alert'
              className='flex h-full flex-col items-center justify-center gap-3 p-6 text-center'
            >
              <FileTextIcon
                className='text-muted-foreground size-8'
                aria-hidden
              />
              <p className='max-w-md text-sm'>
                {t(`print.errors.${view.reason ?? 'GENERIC'}`, {
                  defaultValue: t('print.errors.GENERIC'),
                })}
              </p>
              {view.reason === 'NO_TEMPLATE' ? null : (
                <Button
                  variant='outline'
                  className='pointer-coarse:min-h-11'
                  onClick={() => setAttempt((count) => count + 1)}
                >
                  <RefreshCwIcon aria-hidden />
                  {t('print.dialog.retry')}
                </Button>
              )}
            </div>
          ) : null}
        </div>
        <div
          data-slot='print-actions'
          className='flex flex-wrap items-center justify-end gap-2'
        >
          {single && nativeFormat ? (
            <Button
              variant='outline'
              disabled={busy || view.state === 'loading'}
              className='pointer-coarse:min-h-11'
              onClick={() => void downloadNative()}
            >
              <DownloadIcon aria-hidden />
              {nativeLabel}
            </Button>
          ) : null}
          <Button
            variant='outline'
            disabled={view.state !== 'ready'}
            className='pointer-coarse:min-h-11'
            onClick={downloadPdf}
          >
            <DownloadIcon aria-hidden />
            {t('print.dialog.downloadPdf')}
          </Button>
          <Button
            disabled={view.state !== 'ready'}
            className='pointer-coarse:min-h-11'
            onClick={printNow}
          >
            <PrinterIcon aria-hidden />
            {t('print.dialog.print')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
