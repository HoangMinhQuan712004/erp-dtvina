import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { Camera, Image as ImageIcon, Upload, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
} from 'react';

import { useMediaQuery } from '#components/list-detail/layout';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Spinner } from '#components/ui/spinner';

import { PhotoError, shrinkImage } from './shrink-image.js';

/** The boxes on screen, newest last: Ctrl V goes to the one on top (a quick-add dialog over an add form). */
const pasteStack: ((file: File) => void)[] = [];

function usePaste(take: (file: File) => void, off: boolean): void {
  const takeRef = useRef(take);
  useEffect(() => {
    takeRef.current = take;
  });
  useEffect(() => {
    if (off) return undefined;
    const entry = (file: File): void => takeRef.current(file);
    pasteStack.push(entry);
    const onPaste = (event: ClipboardEvent): void => {
      if (pasteStack.at(-1) !== entry) return;
      const file = [...(event.clipboardData?.files ?? [])].find((one) =>
        one.type.startsWith('image/'),
      );
      if (!file) return;
      event.preventDefault();
      entry(file);
    };
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('paste', onPaste);
      pasteStack.splice(pasteStack.indexOf(entry), 1);
    };
  }, [off]);
}

export interface PhotoBoxProps {
  /** The picture shown: the stored one, or the one waiting to be sent. */
  readonly src?: string;
  readonly onPick: (file: File) => void;
  readonly onRemove: () => void;
  readonly uploading?: boolean;
  /** The last send failed; `onRetry` sends the same picture again. */
  readonly failed?: boolean;
  readonly onRetry?: () => void;
  /** Read only: the picture, or nothing to do. */
  readonly locked?: boolean;
  readonly className?: string;
  /** The record's left column: from 48rem of page the picture takes the column's width, with "Đổi ảnh" in its corner. */
  readonly large?: boolean;
}

/**
 * The one picture of an item (mau-mat-hang-6): empty, dragged over, filled (× takes it off), "Đổi ảnh" under the pointer,
 * sending, and failed. A phone's tap offers the camera or the library. The file is shrunk here before it leaves.
 */
export function PhotoBox({
  src,
  onPick,
  onRemove,
  uploading = false,
  failed = false,
  onRetry,
  locked = false,
  className,
  large = false,
}: PhotoBoxProps): ReactElement {
  const { t } = useTranslation();
  const phone = useMediaQuery('(pointer: coarse)');
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [broken, setBroken] = useState<string>();
  const filled = Boolean(src && src !== broken);

  const take = async (file: File | undefined): Promise<void> => {
    if (!file || locked || uploading) return;
    setProblem(undefined);
    try {
      onPick(await shrinkImage(file));
    } catch (error) {
      const reason = error instanceof PhotoError ? error.problem : 'unreadable';
      setProblem(t(`itemPhoto.problem.${reason}`));
    }
  };
  usePaste((file) => void take(file), locked);

  const drag = locked
    ? {}
    : {
        onDragOver: (event: DragEvent) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (event: DragEvent) => {
          event.preventDefault();
          setOver(false);
          void take(event.dataTransfer.files[0]);
        },
      };

  const face = (
    <>
      {over ? (
        <span className='grid justify-items-center gap-1 text-primary'>
          <Upload className='size-6' />
          {t('itemPhoto.drop')}
        </span>
      ) : filled ? (
        <img
          src={src}
          alt={t('itemPhoto.label')}
          // The large box is wider than most pictures: the whole thing is shown, not its middle (mock mau-xem-mat-hang).
          className={cn(
            'size-full object-cover',
            large && '@min-[48rem]/record:object-contain',
          )}
          onError={() => setBroken(src)}
        />
      ) : (
        <span className='grid justify-items-center gap-1'>
          <Camera className='size-6 text-primary' />
          {locked ? t('itemPhoto.none') : t('itemPhoto.add')}
        </span>
      )}
      {filled && !over && !locked && !uploading ? (
        <span
          className={cn(
            'absolute inset-x-0 bottom-0 bg-foreground/70 py-1 text-12 text-background opacity-0 group-hover/photo:opacity-100 group-focus-visible/photo:opacity-100 pointer-coarse:opacity-100',
            large &&
              '@min-[48rem]/record:inset-x-auto @min-[48rem]/record:right-3 @min-[48rem]/record:bottom-3 @min-[48rem]/record:rounded-lg @min-[48rem]/record:border @min-[48rem]/record:bg-background @min-[48rem]/record:px-3 @min-[48rem]/record:py-2 @min-[48rem]/record:font-semibold @min-[48rem]/record:text-foreground @min-[48rem]/record:opacity-100',
          )}
        >
          {large ? (
            <Camera className='mr-1.5 hidden size-4 align-[-3px] @min-[48rem]/record:inline-block' />
          ) : null}
          {t('itemPhoto.change')}
        </span>
      ) : null}
      {uploading ? (
        <span
          role='status'
          aria-label={t('itemPhoto.uploading')}
          className='absolute inset-0 grid place-items-center bg-background/70'
        >
          <Spinner className='size-6' />
        </span>
      ) : null}
    </>
  );
  const faceClass = cn(
    'group/photo relative flex size-24 flex-col items-center justify-center overflow-hidden rounded-[14px] text-center text-13 font-semibold text-muted-foreground',
    over
      ? 'border-2 border-primary bg-accent'
      : filled
        ? 'border bg-muted'
        : 'border-[1.5px] border-dashed border-input bg-muted/40',
    !locked && 'cursor-pointer',
    large &&
      '@min-[48rem]/record:aspect-[5/3] @min-[48rem]/record:h-auto @min-[48rem]/record:w-full',
  );
  const name = t(filled ? 'itemPhoto.change' : 'itemPhoto.add');

  return (
    <div
      data-slot='item-photo'
      className={cn(
        'grid w-24 shrink-0 content-start gap-1.5',
        large && '@min-[48rem]/record:w-full',
        className,
      )}
    >
      <div
        className={cn(
          'relative size-24',
          large && '@min-[48rem]/record:h-auto @min-[48rem]/record:w-full',
        )}
        {...drag}
      >
        {locked ? (
          <div className={faceClass}>{face}</div>
        ) : phone || (large && filled) ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button type='button' aria-label={name} className={faceClass} />
              }
            >
              {face}
            </DropdownMenuTrigger>
            <DropdownMenuContent align='start' className='w-56'>
              {phone ? (
                <DropdownMenuItem
                  className='min-h-11 gap-3 font-semibold'
                  onClick={() => cameraRef.current?.click()}
                >
                  <Camera />
                  {t('itemPhoto.camera')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                className='min-h-11 gap-3 font-semibold'
                onClick={() => fileRef.current?.click()}
              >
                <ImageIcon />
                {large && filled
                  ? t('itemPhoto.changeOther')
                  : t('itemPhoto.library')}
              </DropdownMenuItem>
              {large && filled && !uploading ? (
                <DropdownMenuItem
                  variant='destructive'
                  className='min-h-11 gap-3 font-semibold'
                  onClick={onRemove}
                >
                  <X />
                  {t('itemPhoto.remove')}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <button
            type='button'
            aria-label={name}
            className={faceClass}
            onClick={() => fileRef.current?.click()}
          >
            {face}
          </button>
        )}
        {filled && !locked && !uploading && !large ? (
          <button
            type='button'
            aria-label={t('itemPhoto.remove')}
            // 26px to see, 44px to touch.
            className='absolute -top-2 -right-2 grid size-[26px] place-items-center rounded-full border bg-background text-muted-foreground after:absolute after:-inset-[9px] hover:text-foreground'
            onClick={onRemove}
          >
            <X className='size-3.5' />
          </button>
        ) : null}
      </div>
      <input
        ref={fileRef}
        type='file'
        hidden
        data-slot='item-photo-file'
        accept='image/png,image/jpeg,image/webp,image/heic,image/heif'
        onChange={(event) => {
          void take(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <input
        ref={cameraRef}
        type='file'
        hidden
        data-slot='item-photo-camera'
        accept='image/*'
        capture='environment'
        onChange={(event) => {
          void take(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {problem ? (
        <p role='alert' className='text-12 text-destructive'>
          {problem}
        </p>
      ) : null}
      {failed && !uploading ? (
        <div role='alert' className='grid justify-items-start text-12 text-destructive'>
          {t('itemPhoto.failed')}
          {onRetry ? (
            <button
              type='button'
              className='min-h-11 font-semibold text-primary underline-offset-4 hover:underline'
              onClick={onRetry}
            >
              {t('itemPhoto.retry')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
