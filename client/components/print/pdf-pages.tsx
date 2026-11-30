import { useTranslation } from '@nocobase/i18n/client';
import { FileWarningIcon, MinusIcon, PlusIcon, RefreshCwIcon, ScanIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactElement } from 'react';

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
 * the box changes width (a phone turned round, a drawer resized) or when the person zooms: "+" and "−" step through
 * `ZOOMS`, "Vừa bề rộng" goes back to 100%, and two fingers pinch (the page is drawn again at the new size so the text
 * stays sharp; while the fingers are down the drawn page is only scaled). Zoomed in, the box scrolls both ways.
 */
const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3] as const;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
/** The page never shows wider than this at 100% (the `max-w-4xl` it always had), however wide the box. */
const PAGE_MAX = 896;
export function PdfPages({ blob }: { readonly blob: Blob }): ReactElement {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  // What the screen holds is kept with the file and the attempt it answers: a new file or "Try again" shows "loading" at
  // once, without an effect having to set state before it starts.
  const [stored, setStored] = useState<{ readonly blob: Blob; readonly attempt: number; readonly opened: Opened }>();
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  // While two fingers are down: the factor the pages are scaled by on screen (committed to `zoom` when they lift).
  const [pinch, setPinch] = useState(1);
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
  // What a page is drawn at, in CSS pixels: the box's width, times the zoom.
  const drawWidth = Math.round(width * zoom);
  const now = progress?.file === ready?.file && progress?.width === drawWidth ? progress : undefined;
  const drawn = now?.drawn ?? 0;
  const failure = now?.failure;

  useEffect(() => {
    if (!ready || drawWidth <= 0) return undefined;
    let cancelled = false;
    let stop: (() => void) | undefined;
    let running = false;
    let count = 0;
    const list = canvasesRef.current;
    const file = ready.file;
    // Only the pages near the box are drawn, and a page that scrolls far away gives its pixels back: a report of a few
    // hundred pages (a whole day book) held every canvas at once, gigabytes in the browser.
    const near = new Set<number>();
    const release = (canvas: HTMLCanvasElement): void => {
      canvas.width = 1;
      canvas.height = 1;
      delete canvas.dataset.drawn;
    };
    const pump = async (): Promise<void> => {
      if (running) return;
      running = true;
      try {
        for (;;) {
          list.forEach((canvas, at) => {
            if (canvas?.dataset.drawn && !near.has(at)) release(canvas);
          });
          const at = [...near]
            .sort((x, y) => x - y)
            .find((index) => list[index] && !list[index].dataset.drawn);
          if (at === undefined || cancelled) return;
          const canvas = list[at]!;
          const page: PdfPage = await file.page(at + 1);
          if (cancelled) return;
          canvas.style.aspectRatio = `1 / ${page.ratio}`;
          const job = page.draw(canvas, drawWidth - 2);
          stop = job.cancel;
          await job.done;
          if (cancelled) return;
          canvas.dataset.drawn = 'true';
          count += 1;
          setProgress({ file, width: drawWidth, drawn: count });
        }
      } catch (error) {
        const name = (error as { name?: string }).name;
        if (cancelled || name === 'RenderingCancelledException') return;
        setProgress((last) => ({
          file,
          width: drawWidth,
          drawn: last?.file === file && last.width === drawWidth ? last.drawn : 0,
          failure: error instanceof Error && error.message ? error.message : 'unknown',
        }));
      } finally {
        running = false;
      }
    };
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const at = list.indexOf(entry.target as HTMLCanvasElement);
          if (at < 0) continue;
          if (entry.isIntersecting) near.add(at);
          else near.delete(at);
        }
        void pump();
      },
      { root: hostRef.current, rootMargin: '100% 0px' },
    );
    for (const canvas of list) if (canvas) watcher.observe(canvas);
    return () => {
      cancelled = true;
      stop?.();
      watcher.disconnect();
      for (const canvas of list) if (canvas) delete canvas.dataset.drawn;
    };
  }, [ready, drawWidth]);

  const failedReason = opened.state === 'failed' ? opened.reason : failure;
  const retry = (): void => {
    setAttempt((count) => count + 1);
  };

  // Zoom: the scroll position follows the point the person looks at (the box's middle for the buttons, the fingers' middle
  // for a pinch), so the page does not jump to its top left corner.
  const anchorRef = useRef<{ readonly factor: number; readonly x: number; readonly y: number } | undefined>(undefined);
  const change = (next: number, around?: { readonly x: number; readonly y: number }): void => {
    const target = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(next * 100) / 100));
    if (target === zoom) return;
    const element = hostRef.current;
    anchorRef.current = {
      factor: target / zoom,
      x: around?.x ?? (element?.clientWidth ?? 0) / 2,
      y: around?.y ?? (element?.clientHeight ?? 0) / 2,
    };
    setZoom(target);
  };
  useLayoutEffect(() => {
    const element = hostRef.current;
    const pending = anchorRef.current;
    anchorRef.current = undefined;
    if (!element || !pending) return;
    element.scrollLeft = (element.scrollLeft + pending.x) * pending.factor - pending.x;
    element.scrollTop = (element.scrollTop + pending.y) * pending.factor - pending.y;
  }, [zoom]);
  const step = (direction: 1 | -1): void => {
    const next =
      direction > 0
        ? ZOOMS.find((value) => value > zoom + 0.001)
        : [...ZOOMS].reverse().find((value) => value < zoom - 0.001);
    if (next) change(next);
  };

  // Two fingers: the distance between them against the distance when the second one landed.
  const fingersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{ readonly distance: number; readonly base: number; x: number; y: number } | undefined>(undefined);
  const spread = (): { distance: number; x: number; y: number } => {
    const [one, two] = [...fingersRef.current.values()];
    const box = hostRef.current?.getBoundingClientRect();
    return {
      distance: Math.hypot(one.x - two.x, one.y - two.y) || 1,
      x: (one.x + two.x) / 2 - (box?.left ?? 0),
      y: (one.y + two.y) / 2 - (box?.top ?? 0),
    };
  };
  const down = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.pointerType !== 'touch') return;
    fingersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingersRef.current.size === 2) {
      const { distance, x, y } = spread();
      gestureRef.current = { distance, base: zoom, x, y };
    }
  };
  const move = (event: PointerEvent<HTMLDivElement>): void => {
    if (!fingersRef.current.has(event.pointerId)) return;
    fingersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const start = gestureRef.current;
    if (!start || fingersRef.current.size !== 2) return;
    const now = spread();
    const wanted = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, start.base * (now.distance / start.distance)));
    start.x = now.x;
    start.y = now.y;
    setPinch(wanted / start.base);
  };
  const up = (event: PointerEvent<HTMLDivElement>): void => {
    if (!fingersRef.current.delete(event.pointerId)) return;
    const start = gestureRef.current;
    if (!start || fingersRef.current.size >= 2) return;
    gestureRef.current = undefined;
    setPinch(1);
    // Commit: drawn again at the new size. A pinch that moved almost nothing is a touch, not a zoom.
    if (Math.abs(pinchRef.current - 1) > 0.03) change(start.base * pinchRef.current, { x: start.x, y: start.y });
  };
  const pinchRef = useRef(1);
  useEffect(() => {
    pinchRef.current = pinch;
  }, [pinch]);

  const gutter = width >= 640 ? 32 : 16;
  const pageWidth = Math.max(0, Math.min(width - gutter, PAGE_MAX)) * zoom;
  const percent = Math.round(zoom * 100);

  return (
    <div className='relative flex size-full flex-col'>
    <div
      ref={hostRef}
      data-slot='print-pdf'
      role='region'
      aria-label={t('print.dialog.frameTitle')}
      data-pages={ready?.file.pages}
      data-drawn={drawn}
      data-zoom={percent}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      // Two fingers are the app's zoom, not the browser's; one finger still scrolls both ways.
      style={{ touchAction: 'pan-x pan-y' }}
      className='bg-muted/40 min-h-0 flex-1 overflow-auto overscroll-contain'
    >
      {ready ? (
        <ol
          className='flex w-max min-w-full flex-col items-center gap-3 p-2 sm:p-4'
          style={pinch === 1 ? undefined : { transform: `scale(${pinch})`, transformOrigin: '0 0' }}
        >
          {ready.ratios.map((ratio, index) => (
            <li
              // eslint-disable-next-line @eslint-react/no-array-index-key -- pages have no identity but their number
              key={index}
              style={{ width: pageWidth > 0 ? `${pageWidth}px` : undefined }}
              className={pageWidth > 0 ? undefined : 'w-full max-w-4xl'}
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
      {ready ? (
        <div
          data-slot='print-zoom'
          role='group'
          aria-label={t('print.dialog.zoom')}
          className='bg-background flex shrink-0 items-center justify-center gap-1 border-t p-1'
        >
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('print.dialog.zoomOut')}
            disabled={zoom <= MIN_ZOOM}
            className='pointer-coarse:size-11'
            onClick={() => step(-1)}
          >
            <MinusIcon aria-hidden />
          </Button>
          <span className='min-w-12 text-center text-sm tabular-nums' aria-live='polite'>
            {percent}%
          </span>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('print.dialog.zoomIn')}
            disabled={zoom >= MAX_ZOOM}
            className='pointer-coarse:size-11'
            onClick={() => step(1)}
          >
            <PlusIcon aria-hidden />
          </Button>
          <Button
            type='button'
            variant='ghost'
            className='pointer-coarse:min-h-11'
            disabled={zoom === 1}
            onClick={() => change(1)}
          >
            <ScanIcon aria-hidden />
            {t('print.dialog.zoomFit')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
