import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type PointerEvent, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '#components/ui/dialog';
import { cn } from '#lib/utils';

import { stamp } from './comment-time.js';
import type { CommentFile } from './model.js';

/** A picture or video the viewer steps through, with who sent it and when. */
export interface ViewedFile extends CommentFile {
  readonly author: string;
  readonly createdAt: string;
}

const MAX_ZOOM = 5;

/** A picture that two fingers enlarge and one then drags; a double tap goes back. */
function ZoomImage({ file }: { readonly file: ViewedFile }): ReactElement {
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const points = useRef(new Map<number, { x: number; y: number }>());
  const spread = () => {
    const [a, b] = [...points.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const down = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };
  const move = (event: PointerEvent) => {
    const before = points.current.get(event.pointerId);
    if (!before) return;
    const was = spread();
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.current.size === 2 && was) {
      const ratio = spread() / was;
      setView((old) => {
        const scale = Math.min(MAX_ZOOM, Math.max(1, old.scale * ratio));
        return scale === 1 ? { scale, x: 0, y: 0 } : { ...old, scale };
      });
    } else if (points.current.size === 1) {
      setView((old) =>
        old.scale === 1
          ? old
          : {
              ...old,
              x: old.x + event.clientX - before.x,
              y: old.y + event.clientY - before.y,
            },
      );
    }
  };
  const up = (event: PointerEvent) => {
    points.current.delete(event.pointerId);
  };
  return (
    <img
      src={file.url}
      alt={file.filename}
      draggable={false}
      className='absolute inset-0 size-full touch-none select-none object-contain'
      style={{
        transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={() =>
        setView((old) =>
          old.scale === 1
            ? { scale: 2.5, x: 0, y: 0 }
            : { scale: 1, x: 0, y: 0 },
        )
      }
    />
  );
}

function Video({ file }: { readonly file: ViewedFile }): ReactElement {
  const { t } = useTranslation();
  const [broken, setBroken] = useState(false);
  if (broken)
    return (
      <div
        role='alert'
        className='grid justify-items-center gap-3 px-4 text-center'
      >
        <p>{t('recordPage.comments.viewer.cannotPlay')}</p>
        <Button
          variant='secondary'
          nativeButton={false}
          render={<a href={file.url} download={file.filename} />}
        >
          <Download aria-hidden />
          {t('recordPage.comments.viewer.download')}
        </Button>
      </div>
    );
  return (
    <video
      src={file.url}
      controls
      autoPlay
      playsInline
      className='absolute inset-0 size-full'
      onError={() => setBroken(true)}
    />
  );
}

function Step({
  icon: Icon,
  label,
  disabled,
  onClick,
  className,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly disabled: boolean;
  readonly onClick: () => void;
  readonly className: string;
}): ReactElement {
  return (
    <Button
      variant='secondary'
      size='icon-lg'
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn('absolute top-1/2 size-11 -translate-y-1/2', className)}
    >
      <Icon aria-hidden />
    </Button>
  );
}

/** The large view of the pictures and videos: previous, next, download, Esc closes. */
export function CommentViewer({
  files,
  index,
  onIndex,
}: {
  readonly files: readonly ViewedFile[];
  /** The shown one; null is closed. */
  readonly index: number | null;
  readonly onIndex: (index: number | null) => void;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const file = index === null ? undefined : files[index];
  if (!file || index === null) return null;
  const step = (by: number) => {
    const next = index + by;
    if (next >= 0 && next < files.length) onIndex(next);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onIndex(null)}>
      <DialogContent
        showCloseButton={false}
        data-slot='comment-viewer'
        className='flex h-[100dvh] max-h-none w-screen max-w-none flex-col gap-0 rounded-none bg-foreground p-0 text-background sm:max-w-none dark:bg-background dark:text-foreground'
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') step(-1);
          if (event.key === 'ArrowRight') step(1);
        }}
      >
        <header className='flex items-center gap-2 px-3 py-2'>
          <div className='min-w-0 flex-1'>
            <DialogTitle className='truncate text-sm font-semibold'>
              {file.filename}
            </DialogTitle>
            <p className='text-xs opacity-70'>
              {t('recordPage.comments.viewer.position', {
                author: file.author,
                time: stamp(file.createdAt, t, i18n.language),
                index: index + 1,
                count: files.length,
              })}
            </p>
          </div>
          <Button
            variant='ghost'
            size='icon'
            className='size-11'
            nativeButton={false}
            aria-label={t('recordPage.comments.viewer.download')}
            render={<a href={file.url} download={file.filename} />}
          >
            <Download aria-hidden />
          </Button>
          <Button
            variant='ghost'
            size='icon'
            className='size-11'
            aria-label={t('recordPage.comments.viewer.close')}
            onClick={() => onIndex(null)}
          >
            <X aria-hidden />
          </Button>
        </header>
        <div className='relative grid min-h-0 flex-1 place-items-center overflow-hidden'>
          {file.kind === 'video' ? (
            <Video key={file.id} file={file} />
          ) : (
            <ZoomImage key={file.id} file={file} />
          )}
          {files.length > 1 ? (
            <>
              <Step
                icon={ChevronLeft}
                label={t('recordPage.comments.viewer.previous')}
                disabled={index === 0}
                onClick={() => step(-1)}
                className='left-2'
              />
              <Step
                icon={ChevronRight}
                label={t('recordPage.comments.viewer.next')}
                disabled={index === files.length - 1}
                onClick={() => step(1)}
                className='right-2'
              />
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
