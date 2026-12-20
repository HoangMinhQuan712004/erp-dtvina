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

/** The browser's own reader (Chrome and Safari on phones); where it is missing, the button says so instead of failing silently. */
interface Detector {
  detect: (
    source: HTMLVideoElement,
  ) => Promise<readonly { readonly rawValue: string }[]>;
}
type DetectorClass = new (options?: { formats?: string[] }) => Detector;

function detectorClass(): DetectorClass | undefined {
  return (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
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
  /** Keeps reading after a code: the same code is not given twice within 2.5 seconds. The default reads one code and stops. */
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

  useEffect(() => {
    if (!open && !inline) return;
    const Reader = detectorClass();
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
              const now = Date.now();
              if (value !== lastRef.current.code || now - lastRef.current.at > 2500) {
                lastRef.current = { code: value, at: now };
                giveRef.current(value);
              }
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
  }, [open, inline, continuous, t]);

  if (inline)
    return (
      <div data-slot='scan-camera-inline' className='grid w-full gap-2'>
        {problem || !detectorClass() ? (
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
          {problem || !detectorClass() ? (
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
