import { useTranslation } from '@nocobase/i18n/client';
import { Camera } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '#components/ui/dialog';

/**
 * The reader: the browser's own BarcodeDetector where it reads Code 128 (Chrome on Android), otherwise the zxing reader shipped with
 * the app (Safari on iPhone has no BarcodeDetector; owner, 2026-12-20: "trên android vs iphone có quét được đâu"). The zxing wasm is
 * served from this app's own build, never a CDN, so it works behind the customer's firewall too.
 */
interface Detector {
  detect: (
    source: HTMLVideoElement,
  ) => Promise<readonly { readonly rawValue: string }[]>;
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
}: {
  readonly onCode: (code: string) => void;
  readonly disabled?: boolean;
  /** The camera runs in a frame in the page (no button, no dialog), from the first draw until the page leaves; for the van's scan screen. */
  readonly inline?: boolean;
  /** Keeps reading after a code: the same code is given again only after 2.5 seconds out of sight. The default reads one code and stops. */
  readonly continuous?: boolean;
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
    let timer = 0;
    const reader = new Reader();
    const look = (): void => {
      const element = videoRef.current;
      if (stopped || !element) return;
      reader
        .detect(element)
        .then((found) => {
          const value = found[0]?.rawValue;
          if (value && !stopped) {
            if (continuous) {
              // The same code is given again only after it has been out of sight for 2.5 seconds: a box held under the camera
              // gives its code once (and one beep), not every 2.5 seconds.
              const now = Date.now();
              const seen = lastRef.current;
              lastRef.current = { code: value, at: now };
              if (value !== seen.code || now - seen.at > 2500) giveRef.current(value);
              timer = window.setTimeout(look, 250);
              return;
            }
            stopped = true;
            setOpen(false);
            giveRef.current(value);
            return;
          }
          timer = window.setTimeout(look, 250);
        })
        .catch(() => {
          timer = window.setTimeout(look, 500);
        });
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
      window.clearTimeout(timer);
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
          <video
            ref={videoRef}
            muted
            playsInline
            className='aspect-[4/3] w-full rounded-xl bg-black object-cover'
          />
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
        {t('k57.camera.button')}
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
            <video
              ref={videoRef}
              muted
              playsInline
              className='aspect-[4/3] w-full rounded-lg bg-muted object-cover'
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
