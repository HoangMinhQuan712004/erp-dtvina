import { useTranslation } from '@nocobase/i18n/client';
import { Camera, ScanBarcode } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';

/**
 * The reader: the browser's own BarcodeDetector where it reads Code 128 (Chrome on Android), otherwise the zxing reader shipped with
 * the app (Safari on iPhone has no BarcodeDetector; owner, 2026-12-20: "trên android vs iphone có quét được đâu"). The zxing wasm is
 * served from this app's own build, never a CDN, so it works behind the customer's firewall too.
 */
interface Detector {
  detect: (
    source: HTMLCanvasElement,
  ) => Promise<readonly { readonly rawValue: string }[]>;
}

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
function AimFrame({
  tone,
}: {
  readonly tone?: 'ok' | 'error';
}): ReactElement {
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
type DetectorClass = (new (options?: { formats?: string[] }) => Detector) & {
  getSupportedFormats?: () => Promise<readonly string[]>;
};

let loading: Promise<DetectorClass | undefined> | undefined;

async function nativeReader(): Promise<DetectorClass | undefined> {
  const Native = (globalThis as { BarcodeDetector?: DetectorClass })
    .BarcodeDetector;
  if (!Native) return undefined;
  try {
    const formats = (await Native.getSupportedFormats?.()) ?? [];
    return formats.includes('code_128') ? Native : undefined;
  } catch {
    return undefined;
  }
}

/** Loads the reader once per page; resolves undefined only when neither reader can start. */
function loadReader(): Promise<DetectorClass | undefined> {
  loading ??= (async () => {
    const native = await nativeReader();
    if (native) return native;
    try {
      const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] =
        await Promise.all([
          import('barcode-detector/ponyfill'),
          import('zxing-wasm/reader/zxing_reader.wasm?url'),
        ]);
      await prepareZXingModule({
        overrides: {
          locateFile: (path: string, prefix: string) =>
            path.endsWith('.wasm') ? wasmUrl : prefix + path,
        },
        fireImmediately: true,
      });
      return BarcodeDetector as unknown as DetectorClass;
    } catch {
      loading = undefined;
      return undefined;
    }
  })();
  return loading;
}

/** The reader for this page, or `undefined` while it loads and `null` when no reader can start here. */
function useReader(wanted: boolean): DetectorClass | null | undefined {
  const [reader, setReader] = useState<DetectorClass | null>();
  useEffect(() => {
    if (!wanted || reader !== undefined) return;
    let gone = false;
    void loadReader().then((found) => {
      // A class is a function: hand it over through an updater, or React would call it as one.
      if (!gone) setReader(() => found ?? null);
    });
    return () => {
      gone = true;
    };
  }, [wanted, reader]);
  return reader;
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
  const [problem, setProblem] = useState<string>();
  const videoRef = useRef<HTMLVideoElement>(null);
  // The camera must not restart each time the box draws again with a new callback.
  const giveRef = useRef(onCode);
  const lastRef = useRef({ code: '', at: 0 });
  useEffect(() => {
    giveRef.current = onCode;
  }, [onCode]);

  const Reader = useReader(open || inline);

  useEffect(() => {
    if (!open && !inline) return;
    if (!Reader) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let cancel = (): void => undefined;
    const reader = new Reader();
    const canvas = document.createElement('canvas');
    // One try at a time: the next starts at the first frame after the last try ends, so a slow phone reads less often instead of
    // piling tries up, and a fast one tries every frame (owner, 2026-12-20: no 250 ms pause between tries).
    const look = (): void => {
      const element = videoRef.current;
      if (stopped || !element) return;
      const again = (): void => {
        if (!stopped) cancel = onNextFrame(element, look);
      };
      if (!cropAim(element, canvas)) {
        again();
        return;
      }
      reader
        .detect(canvas)
        .then((found) => {
          const value = found[0]?.rawValue;
          if (value && !stopped) {
            if (continuous) {
              // The same code is given again only after it has been out of sight for 2.5 seconds: a box held under the camera
              // gives its code once (and one beep), not every 2.5 seconds.
              const now = Date.now();
              const seen = lastRef.current;
              lastRef.current = { code: value, at: now };
              if (value !== seen.code || now - seen.at > 2500)
                giveRef.current(value);
              again();
              return;
            }
            stopped = true;
            setOpen(false);
            giveRef.current(value);
            return;
          }
          again();
        })
        .catch(again);
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then(async (opened) => {
        if (stopped) {
          opened.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = opened;
        const element = videoRef.current;
        if (!element) return;
        element.srcObject = opened;
        await element.play();
        look();
      })
      .catch(() => {
        if (!stopped) setProblem(t('k57.camera.denied'));
      });
    return () => {
      stopped = true;
      cancel();
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [open, inline, continuous, t, Reader]);

  if (inline)
    return (
      <div data-slot='scan-camera-inline' className='grid w-full gap-2'>
        {problem || Reader === null ? (
          <p role='alert' className='text-center text-sm text-white'>
            {problem ?? t('k57.camera.unsupported')}
          </p>
        ) : (
          <div className='relative overflow-hidden rounded-xl'>
            <video
              ref={videoRef}
              muted
              playsInline
              className='block aspect-[4/3] w-full bg-black object-cover'
            />
            <AimFrame tone={aim} />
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
          {problem || Reader === null ? (
            <p role='alert' className='text-sm text-destructive'>
              {problem ?? t('k57.camera.unsupported')}
            </p>
          ) : (
            <div className='relative overflow-hidden rounded-lg'>
              <video
                ref={videoRef}
                muted
                playsInline
                className='block aspect-[4/3] w-full bg-muted object-cover'
              />
              <AimFrame />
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
