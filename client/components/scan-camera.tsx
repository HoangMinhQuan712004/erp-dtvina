import { useTranslation } from '@nocobase/i18n/client';
import { Camera, Flashlight, FlashlightOff, ScanBarcode } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { confirmReads, repeatGate } from '#components/scan-accept';
import {
  openCamera,
  refocus,
  setTorch,
  torchOf,
} from '#components/scan-device';
import { loadReader } from '#components/scan-reader';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';

/**
 * The aim frame, as parts of the shown picture: a band across the middle. Only this part of the picture is read, so a phone reads
 * a third of the pixels per try and a code elsewhere in sight is not taken by mistake (owner, 2026-12-20: "khung ngắm ở giữa").
 */
const AIM = { left: 0.1, top: 0.3, width: 0.8, height: 0.4 } as const;

/** Copies the part of the camera picture under the aim frame into `canvas`; false while the video has no picture yet. */
function cropAim(video: HTMLVideoElement, canvas: HTMLCanvasElement): boolean {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  const boxWidth = video.clientWidth;
  const boxHeight = video.clientHeight;
  if (!sourceWidth || !sourceHeight || !boxWidth || !boxHeight) return false;
  // The video fills its box with object-cover: the shown part is the centre of the picture at this scale.
  const scale = Math.max(boxWidth / sourceWidth, boxHeight / sourceHeight);
  const shownWidth = boxWidth / scale;
  const shownHeight = boxHeight / scale;
  const x = (sourceWidth - shownWidth) / 2 + AIM.left * shownWidth;
  const y = (sourceHeight - shownHeight) / 2 + AIM.top * shownHeight;
  const width = Math.round(AIM.width * shownWidth);
  const height = Math.round(AIM.height * shownHeight);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const draw = canvas.getContext('2d', { willReadFrequently: true });
  if (!draw) return false;
  draw.drawImage(video, x, y, width, height, 0, 0, width, height);
  return true;
}

/** Calls `next` at the video's next frame (or the screen's next paint where the browser has no frame callback). */
function onNextFrame(video: HTMLVideoElement, next: () => void): () => void {
  if ('requestVideoFrameCallback' in video) {
    const handle = video.requestVideoFrameCallback(() => next());
    return () => video.cancelVideoFrameCallback(handle);
  }
  const handle = window.requestAnimationFrame(() => next());
  return () => window.cancelAnimationFrame(handle);
}

/** The aim frame drawn over the picture, with the outside dimmed. */
function AimFrame({ tone }: { readonly tone?: 'ok' | 'error' }): ReactElement {
  return (
    <div
      aria-hidden
      data-slot='scan-aim'
      className={`pointer-events-none absolute rounded-lg border-2 shadow-[0_0_0_100vmax_rgb(0_0_0/0.35)] ${
        tone === 'ok'
          ? 'border-tone-green-foreground'
          : tone === 'error'
            ? 'border-destructive'
            : 'border-white'
      }`}
      style={{
        left: `${AIM.left * 100}%`,
        top: `${AIM.top * 100}%`,
        width: `${AIM.width * 100}%`,
        height: `${AIM.height * 100}%`,
      }}
    />
  );
}
/** A touch screen with a scan box on it: the reader is fetched when the browser is idle, so the camera reads as soon as it opens. */
function useEarlyReader(): void {
  useEffect(() => {
    if (!window.matchMedia?.('(pointer: coarse)').matches) return;
    if (!window.requestIdleCallback) {
      const timer = window.setTimeout(() => void loadReader(), 1500);
      return () => window.clearTimeout(timer);
    }
    const handle = window.requestIdleCallback(() => void loadReader());
    return () => window.cancelIdleCallback(handle);
  }, []);
}

/**
 * The camera button of the scan box (mock ma-vach.html): on a phone or tablet (a touch screen) it opens the camera, reads one code
 * and hands it to the box, which looks it up the way a typed code is. It is hidden for a mouse, where a scanner types the code.
 */
export function ScanCamera({
  onCode,
  disabled,
  inline = false,
  continuous = false,
  iconOnly = false,
  label,
  typing = false,
  aim,
}: {
  /** The colour of the aim frame after a code: found or not. */
  readonly aim?: 'ok' | 'error';
  /** The button's words; left out, "Camera". */
  readonly label?: string;
  /** The dialog also takes a code typed by hand. */
  readonly typing?: boolean;
  readonly onCode: (code: string) => void;
  readonly disabled?: boolean;
  /** The camera runs in a frame in the page (no button, no dialog), from the first draw until the page leaves; for the van's scan screen. */
  readonly inline?: boolean;
  /** Keeps reading after a code: the same code is given again only after 2.5 seconds out of sight. The default reads one code and stops. */
  readonly continuous?: boolean;
  /** The button is the camera alone, for a box that has no room for its word (a barcode cell). */
  readonly iconOnly?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // Why there is no picture to read: the camera refused, or no reader can start here.
  const [problem, setProblem] = useState<'denied' | 'unsupported'>();
  // The phone's lamp: whether it has one, and whether it is lit.
  const [lamp, setLamp] = useState<boolean>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack>(undefined);
  // The camera must not restart each time the box draws again with a new callback.
  const giveRef = useRef(onCode);
  useEffect(() => {
    giveRef.current = onCode;
  }, [onCode]);
  useEarlyReader();

  useEffect(() => {
    if (!open && !inline) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let cancel = (): void => undefined;
    const sure = confirmReads();
    const fresh = repeatGate();
    const canvas = document.createElement('canvas');
    // The reader and the camera start together: neither waits for the other.
    const reading = loadReader();
    const run = async (): Promise<void> => {
      let opened: MediaStream;
      try {
        opened = await openCamera();
      } catch {
        if (!stopped) setProblem('denied');
        return;
      }
      const element = videoRef.current;
      if (stopped || !element) {
        opened.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = opened;
      const track = opened.getVideoTracks()[0];
      trackRef.current = track;
      element.srcObject = opened;
      // What the phone really gave, for whoever checks a phone that reads badly.
      const size = track.getSettings();
      element.dataset.camera = `${size.width}x${size.height}`;
      await element.play();
      setLamp(torchOf(track) ? false : undefined);
      const reader = await reading;
      if (!reader) {
        opened.getTracks().forEach((each) => each.stop());
        if (!stopped) setProblem('unsupported');
        return;
      }
      // One try at a time: the next starts at the first frame after the last try ends, so a slow phone reads less often instead
      // of piling tries up, and a fast one tries every frame (owner, 2026-12-20: no 250 ms pause between tries).
      const look = (): void => {
        if (stopped) return;
        const again = (): void => {
          if (!stopped) cancel = onNextFrame(element, look);
        };
        if (!cropAim(element, canvas)) {
          again();
          return;
        }
        reader
          .read(canvas)
          .then((hit) => {
            if (stopped) return;
            const now = Date.now();
            const code = hit && sure(hit, now);
            if (code === undefined) {
              again();
              return;
            }
            if (continuous) {
              if (fresh(code, now)) giveRef.current(code);
              again();
              return;
            }
            stopped = true;
            stream?.getTracks().forEach((each) => each.stop());
            setOpen(false);
            giveRef.current(code);
          })
          .catch(again);
      };
      look();
    };
    void run().catch(() => {
      if (!stopped) setProblem('denied');
    });
    return () => {
      stopped = true;
      cancel();
      trackRef.current = undefined;
      setLamp(undefined);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [open, inline, continuous]);

  const failure = problem && t(`k57.camera.${problem}`);
  const view = (background: string): ReactElement => (
    <>
      <video
        ref={videoRef}
        muted
        playsInline
        className={`block aspect-[4/3] w-full object-cover ${background}`}
        onClick={() => {
          if (trackRef.current) refocus(trackRef.current);
        }}
      />
      <AimFrame tone={inline ? aim : undefined} />
      {lamp === undefined ? null : (
        <Button
          type='button'
          variant='secondary'
          size='icon'
          data-slot='scan-torch'
          className='absolute top-2 right-2 size-11'
          aria-label={t('k57.camera.torch')}
          aria-pressed={lamp}
          onClick={() => {
            const track = trackRef.current;
            if (track) void setTorch(track, !lamp).then(setLamp);
          }}
        >
          {lamp ? <FlashlightOff aria-hidden /> : <Flashlight aria-hidden />}
        </Button>
      )}
    </>
  );

  if (inline)
    return (
      <div data-slot='scan-camera-inline' className='grid w-full gap-2'>
        {failure ? (
          <p role='alert' className='text-center text-sm text-white'>
            {failure}
          </p>
        ) : (
          <div className='relative overflow-hidden rounded-xl'>
            {view('bg-black')}
          </div>
        )}
      </div>
    );

  return (
    <>
      <Button
        type='button'
        variant='outline'
        data-slot='scan-camera'
        disabled={disabled}
        className='hidden h-11 pointer-coarse:inline-flex'
        onClick={() => {
          setProblem(undefined);
          setOpen(true);
        }}
      >
        <Camera aria-hidden />
        {/* A short form's phone shows a barcode in its place (short-form.css). */}
        <ScanBarcode aria-hidden data-scan-barcode className='hidden' />
        {iconOnly ? (
          <span className='sr-only'>{t('k57.camera.button')}</span>
        ) : (
          (label ?? t('k57.camera.button'))
        )}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='max-w-md'>
          <DialogTitle>{t('k57.camera.title')}</DialogTitle>
          <DialogDescription>{t('k57.camera.hint')}</DialogDescription>
          {failure ? (
            <p role='alert' className='text-sm text-destructive'>
              {failure}
            </p>
          ) : (
            <div className='relative overflow-hidden rounded-lg'>
              {view('bg-muted')}
            </div>
          )}
          {typing ? (
            <Input
              data-slot='scan-typed'
              className='h-11 text-base'
              autoComplete='off'
              enterKeyHint='done'
              aria-label={t('k57.scan.label')}
              placeholder={t('shortForms.frame.scanHint')}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                const code = event.currentTarget.value.trim();
                if (!code) return;
                setOpen(false);
                onCode(code);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
