import { useTranslation } from '@nocobase/i18n/client';
import { Download, FileWarning, Maximize2, RefreshCw, X as XIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import type { PdfFile } from '#components/print/pdf-engine';
import { PdfPages } from '#components/print/pdf-pages';
import { Button } from '#components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '#components/ui/dialog';
import { Skeleton } from '#components/ui/skeleton';

import { saveBlob, type SentFile } from './send-helpers.js';

/**
 * The pages of the PDF drawn to the width of the box they are in, one under another (`first`: only the first, the small
 * picture of the file on a phone). The full reader with zoom is `PdfPages`, behind "Phóng to".
 */
function Sheets({ blob, first, onFail }: { readonly blob: Blob; readonly first?: boolean; readonly onFail: () => void }): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<Blob>();
  const failed = useRef(onFail);
  useEffect(() => {
    failed.current = onFail;
  });
  useEffect(() => {
    let cancelled = false;
    let file: PdfFile | undefined;
    void (async () => {
      try {
        const engine = await import('#components/print/pdf-engine');
        file = await engine.openPdf(await blob.arrayBuffer());
        const box = host.current;
        if (cancelled || !box) return;
        // A phone's picture is drawn larger than it shows, so it stays sharp.
        const width = first ? 184 : box.clientWidth;
        const canvases: HTMLCanvasElement[] = [];
        for (let number = 1; number <= (first ? 1 : file.pages); number += 1) {
          const page = await file.page(number);
          const canvas = document.createElement('canvas');
          canvas.className = first
            ? 'block size-full bg-white object-cover object-top dark:brightness-90'
            : 'block w-full rounded-sm bg-white shadow-md dark:brightness-90';
          if (!first) canvas.style.aspectRatio = `1 / ${page.ratio}`;
          await page.draw(canvas, width).done;
          if (cancelled) return;
          canvases.push(canvas);
          box.replaceChildren(...canvases);
          if (number === 1) setDrawn(blob);
        }
      } catch {
        if (!cancelled) failed.current();
      }
    })();
    return () => {
      cancelled = true;
      file?.destroy();
    };
  }, [blob, first]);
  return (
    <div className={cn('relative', first && 'size-full')}>
      {drawn !== blob ? <Skeleton className={cn('w-full', first ? 'absolute inset-0' : 'aspect-[210/297]')} /> : null}
      <div ref={host} data-slot='send-sheets' className={cn(first ? 'size-full' : 'grid gap-3')} />
    </div>
  );
}

function Failed({ onRetry }: { readonly onRetry: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <div role='alert' className='flex flex-col items-center gap-3 px-4 py-10 text-center'>
      <FileWarning aria-hidden className='size-8 text-muted-foreground' />
      <p className='text-13'>{t('sales.screens.quotation.send.pdfFailed')}</p>
      <Button type='button' variant='outline' className='pointer-coarse:h-11' onClick={onRetry}>
        <RefreshCw data-icon='inline-start' />
        {t('sales.screens.quotation.send.retry')}
      </Button>
    </div>
  );
}

/** The sheet the customer will receive, over the whole screen. */
export function FileViewer({
  file,
  name,
  open,
  onClose,
}: {
  readonly file: SentFile;
  readonly name: string;
  readonly open: boolean;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent showCloseButton={false} className='flex h-dvh max-h-dvh w-full max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 sm:max-w-full'>
        <div className='flex h-12 shrink-0 items-center gap-1 pr-2 pl-4 pointer-coarse:h-14'>
          <DialogTitle className='min-w-0 flex-1 truncate text-sm font-semibold'>{name}</DialogTitle>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='pointer-coarse:size-11'
            aria-label={t('sales.screens.quotation.send.download')}
            disabled={!file.blob}
            onClick={() => file.blob && saveBlob(file.blob, name)}
          >
            <Download />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='pointer-coarse:size-11'
            aria-label={t('actions.close')}
            onClick={onClose}
          >
            <XIcon />
          </Button>
        </div>
        <div className='min-h-0 flex-1'>{file.blob ? <PdfPages blob={file.blob} /> : null}</div>
      </DialogContent>
    </Dialog>
  );
}

/** The left of the box on a wide screen: the file, with "Phóng to" and "Tải PDF" over it. */
export function PreviewPane({ file, name, onZoom }: { readonly file: SentFile; readonly name: string; readonly onZoom: () => void }): ReactElement {
  const { t } = useTranslation();
  const [broken, setBroken] = useState<Blob>();
  const failed = file.failed || (file.blob !== undefined && broken === file.blob);
  return (
    <div data-slot='send-preview' className='flex min-h-0 flex-col border-r bg-muted'>
      <div className='flex h-[52px] shrink-0 items-center gap-1 pr-3 pl-5'>
        <b className='min-w-0 flex-1 truncate text-13 font-semibold'>{name}</b>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          className='text-muted-foreground pointer-coarse:size-11'
          aria-label={t('sales.screens.quotation.send.zoom')}
          title={t('sales.screens.quotation.send.zoom')}
          disabled={!file.blob || failed}
          onClick={onZoom}
        >
          <Maximize2 />
        </Button>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          className='text-muted-foreground pointer-coarse:size-11'
          aria-label={t('sales.screens.quotation.send.download')}
          title={t('sales.screens.quotation.send.download')}
          disabled={!file.blob}
          onClick={() => file.blob && saveBlob(file.blob, name)}
        >
          <Download />
        </Button>
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-0.5 pb-4'>
        {failed ? (
          <Failed
            onRetry={() => {
              setBroken(undefined);
              file.retry();
            }}
          />
        ) : file.blob ? (
          <Sheets blob={file.blob} onFail={() => setBroken(file.blob)} />
        ) : (
          <Skeleton className='aspect-[210/297] w-full' />
        )}
      </div>
    </div>
  );
}

/** The file as one row on a phone or a narrow screen; "Xem" opens it over the whole screen. */
export function FileRow({
  file,
  name,
  summary,
  onView,
}: {
  readonly file: SentFile;
  readonly name: string;
  readonly summary: string;
  readonly onView: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [broken, setBroken] = useState<Blob>();
  const failed = file.failed || (file.blob !== undefined && broken === file.blob);
  return (
    <div data-slot='send-file' className='flex shrink-0 items-center gap-3 rounded-xl border py-2 pr-2 pl-2'>
      <div className='h-[58px] w-[46px] shrink-0 overflow-hidden rounded-sm border shadow-sm'>
        {file.blob && !failed ? <Sheets blob={file.blob} first onFail={() => setBroken(file.blob)} /> : <Skeleton className='size-full' />}
      </div>
      <div className='min-w-0 flex-1'>
        <b className='block font-semibold break-all'>{name}</b>
        <small className='block text-13 text-muted-foreground' role={failed ? 'alert' : undefined}>
          {failed ? t('sales.screens.quotation.send.pdfFailed') : summary}
        </small>
      </div>
      <Button
        type='button'
        variant='ghost'
        className='h-11 min-w-11 font-semibold text-primary'
        disabled={!failed && !file.blob}
        onClick={() => {
          if (!failed) return onView();
          setBroken(undefined);
          file.retry();
        }}
      >
        {t(failed ? 'sales.screens.quotation.send.retry' : 'sales.screens.quotation.send.view')}
      </Button>
    </div>
  );
}
