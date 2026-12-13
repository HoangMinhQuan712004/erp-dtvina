import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import { FileTextIcon } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import {
  printRefusal,
  sendPrint,
  toPrintLanguage,
  usePrintLabels,
  type PrintLanguage,
  type PrintTarget,
  type PrintTemplate,
} from '#components/print/model';
import { PdfPages } from '#components/print/pdf-pages';
import { Button } from '#components/ui/button';

/** A preview that takes longer than this is reported, with a way to try again. */
const SLOW_MS = 20_000;

type View =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly blob: Blob }
  | { readonly state: 'empty' }
  | { readonly state: 'failed'; readonly reason?: string };

/**
 * The template as it prints (docs/design/lam-lai-5-module.md, "In ấn": the preview is the main part of the template's
 * drawer). A document template is tried on the newest record of its type, a report on the report's default period; the
 * print counts as a preview (`erp.print` `manage`). `onBlob` hands the PDF to the drawer's "In thử" and "Tải về".
 */
export function TemplatePreviewPane({
  template,
  onBlob,
}: {
  readonly template: PrintTemplate;
  readonly onBlob: (blob: Blob | undefined) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const isDocument = template.targetKind === 'document';
  // A record to try the template on; none yet means nothing to show, not an error.
  const record = useQuery({
    queryKey: ['print-preview-record', template.targetKey],
    enabled: isDocument,
    staleTime: 60_000,
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: { items: { id: string }[] } }>({
          path: `documents/${encodeURIComponent(template.targetKey)}/records`,
          query: { limit: 1, sort: '-createdAt' },
          signal,
        })
      ).data.items[0]?.id ?? null,
  });
  const language: PrintLanguage =
    template.defaultPrintLanguage ?? toPrintLanguage(i18n.language) ?? 'vi-VN';
  const documentLabels = usePrintLabels(
    isDocument ? template.targetKey : undefined,
    isDocument && !!record.data,
    language,
  );
  const target = useMemo<PrintTarget | undefined>(() => {
    if (!isDocument)
      return {
        kind: 'report',
        report: template.targetKey as Extract<
          PrintTarget,
          { kind: 'report' }
        >['report'],
        ...((template.targetKey === 'tt99.b03' ||
          template.targetKey === 'tt133.b03') &&
        template.whenValue
          ? { method: template.whenValue as 'indirect' | 'direct' }
          : {}),
        filters: {},
        fileName: template.targetKey,
        title: template.name,
      };
    return record.data
      ? {
          kind: 'document',
          type: template.targetKey,
          ids: [record.data],
          fileName: template.name,
        }
      : undefined;
  }, [isDocument, record.data, template]);
  const labelsText = isDocument
    ? documentLabels.labels && JSON.stringify(documentLabels.labels)
    : '{}';
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([
    template.id,
    template.revisionId,
    language,
    labelsText,
    record.data,
    attempt,
  ]);
  const [stored, setStored] = useState<{ key: string; view: View }>();
  const view: View =
    isDocument && record.isSuccess && record.data === null
      ? { state: 'empty' }
      : stored?.key === key
        ? stored.view
        : { state: 'loading' };

  useEffect(() => {
    if (!target || !labelsText) return undefined;
    const abort = new AbortController();
    const show = (next: View) => setStored({ key, view: next });
    const slow = window.setTimeout(() => {
      show({ state: 'failed', reason: 'SLOW' });
      abort.abort();
    }, SLOW_MS);
    void (async () => {
      try {
        const answer = await sendPrint(
          api,
          target,
          {
            templateId: template.id,
            output: 'pdf',
            letterhead: true,
            labels: JSON.parse(labelsText) as never,
            language,
            preview: true,
          },
          abort.signal,
        );
        window.clearTimeout(slow);
        if (abort.signal.aborted) return;
        if (answer.kind === 'file') show({ state: 'ready', blob: answer.blob });
        else show({ state: 'failed' });
      } catch (error) {
        window.clearTimeout(slow);
        if (!abort.signal.aborted)
          show({ state: 'failed', reason: printRefusal(error).reason });
      }
    })();
    return () => {
      window.clearTimeout(slow);
      abort.abort();
    };
    // The request is the strings that stand for it: the same template, record and words print the same way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const blob = view.state === 'ready' ? view.blob : undefined;
  useEffect(() => {
    onBlob(blob);
  }, [blob, onBlob]);

  return (
    <div
      data-slot='print-view'
      className='relative h-[min(42dvh,52rem)] min-h-72 sm:h-[min(70dvh,52rem)] overflow-hidden rounded-md border bg-muted/40'
    >
      {view.state === 'ready' ? <PdfPages blob={view.blob} /> : null}
      {view.state === 'loading' ? (
        <div
          role='status'
          className='flex h-full items-center justify-center p-6 text-center text-sm'
        >
          {t('printRedo.rendering')}
        </div>
      ) : null}
      {view.state === 'empty' || view.state === 'failed' ? (
        <div
          role={view.state === 'failed' ? 'alert' : undefined}
          className='flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-sm'
        >
          <FileTextIcon className='size-8 text-muted-foreground' aria-hidden />
          <p className='max-w-sm'>
            {view.state === 'empty'
              ? t('printRedo.noRecord')
              : view.reason === 'SLOW'
                ? t('printRedo.previewSlow')
                : t(`print.errors.${view.reason ?? 'GENERIC'}`, {
                    defaultValue: t('print.errors.GENERIC'),
                  })}
          </p>
          {view.state === 'failed' ? (
            <Button
              variant='outline'
              onClick={() => setAttempt((count) => count + 1)}
            >
              {t('printRedo.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
