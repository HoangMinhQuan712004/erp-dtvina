import { useTranslation } from '@nocobase/i18n/client';
import { FileWarningIcon, RefreshCwIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { Button } from '#components/ui/button';

import type { PdfFile, PdfPage } from './pdf-engine.js';

type Opened =
  | { readonly state: 'loading' }
  | { readonly state: 'ready'; readonly file: PdfFile; readonly ratios: readonly number[] }
  | { readonly state: 'failed'; readonly reason: string };

/**
 * The print preview: every page of a PDF drawn on its own canvas, one under another, scrolling down. A browser's own PDF
 * viewer inside a frame is not used because Chrome on Android does not draw it, Safari on iOS shows only the first page
 * and a headless browser has none (`.agents/rules/print.md`). Pages fit the width of the box and are drawn again when
 * the box changes width (a phone turned round, a drawer resized).
 */
export function PdfPages({ blob }: { readonly blob: Blob }): ReactElement {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  // What the screen holds is kept with the file and the attempt it answers: a new file or "Try again" shows "loading" at
  // once, without an effect having to set state before it starts.
  const [stored, setStored] = useState<{ readonly blob: Blob; readonly attempt: number; readonly opened: Opened }>();
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState(0);
  const [progress, setProgress] = useState<{
    readonly file: PdfFile;
    readonly width: number;
    readonly drawn: number;
    readonly failure?: string;
  }>();
  const opened: Opened =
    stored?.blob === blob && stored.attempt === attempt ? stored.opened : { state: 'loading' };

  // The width the pages are drawn at; a change of a few pixels (a scrollbar appearing) does not draw them again.
  useEffect(() => {
    const element = hostRef.current;
    if (!element) return undefined;
    let timer: number | undefined;
    const read = (): void => {
      const next = Math.floor(element.clientWidth);
      setWidth((previous) => (Math.abs(previous - next) < 8 ? previous : next));
    };
    read();
    const watcher = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read, 120);
    });
    watcher.observe(element);
    return () => {
      window.clearTimeout(timer);
      watcher.disconnect();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let file: PdfFile | undefined;
    const show = (next: Opened): void => setStored({ blob, attempt, opened: next });
    void (async () => {
      try {
        const engine = await import('./pdf-engine.js');
        file = await engine.openPdf(await blob.arrayBuffer());
        const first = await file.page(1);
        if (cancelled) return;
        // The other pages' shapes are read as they are drawn; until then every page keeps the first one's shape.
        show({
          state: 'ready',
          file,
          ratios: Array.from({ length: file.pages }, () => first.ratio),
        });
      } catch (error) {
        if (cancelled) return;
        show({
          state: 'failed',
          reason: error instanceof Error && error.message ? error.message : 'unknown',
        });
      }
    })();
    return () => {
      cancelled = true;
      file?.destroy();
    };
  }, [blob, attempt]);

  const ready = opened.state === 'ready' ? opened : undefined;
  const canvasesRef = useRef<(HTMLCanvasElement | null)[]>([]);
  const now = progress?.file === ready?.file && progress?.width === width ? progress : undefined;
  const drawn = now?.drawn ?? 0;
  const failure = now?.failure;

  useEffect(() => {
    if (!ready || width <= 0) return undefined;
    let cancelled = false;
    let stop: (() => void) | undefined;
    const list = canvasesRef.current;
    const file = ready.file;
    void (async () => {
      try {
        for (let number = 1; number <= ready.file.pages; number += 1) {
          const canvas = list[number - 1];
          if (!canvas) continue;
          const page: PdfPage = await ready.file.page(number);
          if (cancelled) return;
          canvas.style.aspectRatio = `1 / ${page.ratio}`;
          const job = page.draw(canvas, width - 2);
          stop = job.cancel;
          await job.done;
          if (cancelled) return;
          canvas.dataset.drawn = 'true';
          setProgress({ file, width, drawn: number });
        }
      } catch (error) {
        const name = (error as { name?: string }).name;
        if (cancelled || name === 'RenderingCancelledException') return;
        setProgress((last) => ({
          file,
          width,
          drawn: last?.file === file && last.width === width ? last.drawn : 0,
          failure: error instanceof Error && error.message ? error.message : 'unknown',
        }));
      }
    })();
    return () => {
      cancelled = true;
      stop?.();
      for (const canvas of list) if (canvas) delete canvas.dataset.drawn;
    };
  }, [ready, width]);

  const failedReason = opened.state === 'failed' ? opened.reason : failure;
  const retry = (): void => {
    setAttempt((count) => count + 1);
  };

  return (
    <div
      ref={hostRef}
      data-slot='print-pdf'
      role='region'
      aria-label={t('print.dialog.frameTitle')}
      data-pages={ready?.file.pages}
      data-drawn={drawn}
      className='bg-muted/40 size-full overflow-y-auto overscroll-contain'
    >
      {ready ? (
        <ol className='mx-auto flex w-full flex-col items-center gap-3 p-2 sm:p-4'>
          {ready.ratios.map((ratio, index) => (
            <li
              // eslint-disable-next-line @eslint-react/no-array-index-key -- pages have no identity but their number
              key={index}
              className='w-full max-w-4xl'
              aria-label={t('print.dialog.pageOf', { page: index + 1, total: ready.file.pages })}
            >
              <canvas
                ref={(node) => {
                  canvasesRef.current[index] = node;
                }}
                data-slot='print-pdf-page'
                style={{ aspectRatio: `1 / ${ratio}` }}
                className='block h-auto w-full rounded-sm border bg-white shadow-sm'
              />
            </li>
          ))}
        </ol>
      ) : null}
      {opened.state === 'loading' || (ready && drawn === 0 && !failedReason) ? (
        <div
          className={ready ? 'pointer-events-none absolute inset-x-0 top-16 flex justify-center' : 'flex h-full flex-col items-center justify-center gap-2'}
        >
          <Loading />
          <p className='text-muted-foreground text-sm'>{t('print.dialog.drawing')}</p>
        </div>
      ) : null}
      {failedReason ? (
        <div role='alert' className='flex h-full flex-col items-center justify-center gap-3 p-6 text-center'>
          <FileWarningIcon className='text-muted-foreground size-8' aria-hidden />
          <p className='max-w-md text-sm'>{t('print.errors.PDF_VIEW_FAILED', { reason: failedReason })}</p>
          <Button variant='outline' className='pointer-coarse:min-h-11' onClick={retry}>
            <RefreshCwIcon aria-hidden />
            {t('print.dialog.retry')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
