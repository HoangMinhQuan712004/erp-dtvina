/**
 * The reader of the camera: the browser's own BarcodeDetector where it reads Code 128 (Chrome on Android), otherwise the zxing
 * reader shipped with the app, run in a worker (Safari on iPhone has no BarcodeDetector; owner, 2026-12-20: "trên android vs
 * iphone có quét được đâu"). Loaded once per page, only when a camera is wanted; the wasm is served from this app's own build,
 * never a CDN, so it works behind the customer's firewall too.
 */
import { nearestMiddle, type ScanFormat, type ScanHit } from './scan-accept.js';
import type { DecodeRequest } from './scan-decode.worker.js';

export interface ScanReader {
  /** The code in the middle of this picture, if one can be read. */
  readonly read: (canvas: HTMLCanvasElement) => Promise<ScanHit | undefined>;
}

/** The names the two readers give the same symbologies. */
const NATIVE_NAMES: Readonly<Record<string, ScanFormat>> = {
  ean_13: 'EAN13',
  ean_8: 'EAN8',
  upc_a: 'UPCA',
  upc_e: 'UPCE',
  code_128: 'Code128',
  code_39: 'Code39',
  itf: 'ITF',
  qr_code: 'QRCode',
};

interface NativeDetector {
  detect: (source: HTMLCanvasElement) => Promise<
    readonly {
      readonly rawValue: string;
      readonly format: string;
      readonly boundingBox: { readonly y: number; readonly height: number };
    }[]
  >;
}

type NativeClass = (new (options: { formats: string[] }) => NativeDetector) & {
  getSupportedFormats?: () => Promise<readonly string[]>;
};

async function nativeReader(): Promise<ScanReader | undefined> {
  const Native = (globalThis as { BarcodeDetector?: NativeClass })
    .BarcodeDetector;
  if (!Native) return undefined;
  try {
    const supported = (await Native.getSupportedFormats?.()) ?? [];
    if (!supported.includes('code_128')) return undefined;
    const detector = new Native({
      formats: Object.keys(NATIVE_NAMES).filter((name) =>
        supported.includes(name),
      ),
    });
    return {
      read: async (canvas) => {
        const found = await detector.detect(canvas);
        const hit = nearestMiddle(
          found
            .filter((one) => one.rawValue && NATIVE_NAMES[one.format])
            .map((one) => ({
              value: one.rawValue,
              format: NATIVE_NAMES[one.format],
              span: {
                top: one.boundingBox.y / canvas.height,
                bottom:
                  (one.boundingBox.y + one.boundingBox.height) / canvas.height,
              },
            })),
        );
        return hit && { value: hit.value, format: hit.format };
      },
    };
  } catch {
    return undefined;
  }
}

/**
 * The looks in turn. The first is at a smaller size: most labels read there in a third of the time; the full size is for long or
 * far codes. A look that read something is used again for the next frame, so a code only one look can read gets its second read at
 * once (Code 39 and ITF need two).
 */
const TURNS = [
  { small: true, thorough: false, smooth: false },
  { small: false, thorough: false, smooth: false },
  { small: false, thorough: true, smooth: true },
  { small: true, thorough: false, smooth: true },
  { small: false, thorough: false, smooth: true },
  { small: false, thorough: true, smooth: false },
] as const;
/** The smaller size, as a part of the picture's; a picture already this narrow is not shrunk. */
const SMALL = 0.625;
const SMALL_FROM = 800;

async function workerReader(): Promise<ScanReader | undefined> {
  const [{ default: DecodeWorker }, { default: wasmUrl }] = await Promise.all([
    import('./scan-decode.worker.ts?worker&inline'),
    import('zxing-wasm/reader/zxing_reader.wasm?url'),
  ]);
  const worker = new DecodeWorker();
  const send = (message: DecodeRequest, moved: Transferable[] = []): void =>
    worker.postMessage(message, moved);
  const waiting = new Map<number, (hit: ScanHit | undefined) => void>();
  let next = 0;
  const ready = await new Promise<boolean>((resolve) => {
    worker.onmessage = ({ data }: MessageEvent<{ ready?: boolean }>) =>
      resolve(data.ready === true);
    worker.onerror = () => resolve(false);
    send({ wasmUrl: new URL(wasmUrl, window.location.href).href });
  });
  if (!ready) {
    worker.terminate();
    return undefined;
  }
  worker.onmessage = ({
    data,
  }: MessageEvent<{ id: number; hit?: ScanHit }>) => {
    waiting.get(data.id)?.(data.hit);
    waiting.delete(data.id);
  };
  // A worker the phone killed: the next camera starts a new one.
  let dead = false;
  worker.onerror = () => {
    dead = true;
    loading = undefined;
    waiting.forEach((done) => done(undefined));
    waiting.clear();
    worker.terminate();
  };
  const shrunk = document.createElement('canvas');
  const pixels = (
    canvas: HTMLCanvasElement,
    small: boolean,
  ): ImageData | undefined => {
    let from = canvas;
    if (small && canvas.width > SMALL_FROM) {
      shrunk.width = Math.round(canvas.width * SMALL);
      shrunk.height = Math.round(canvas.height * SMALL);
      shrunk
        .getContext('2d', { willReadFrequently: true })
        ?.drawImage(canvas, 0, 0, shrunk.width, shrunk.height);
      from = shrunk;
    }
    return from
      .getContext('2d', { willReadFrequently: true })
      ?.getImageData(0, 0, from.width, from.height);
  };
  let turn = 0;
  return {
    read: (canvas) => {
      const { small, thorough, smooth } = TURNS[turn % TURNS.length];
      const picture = pixels(canvas, small);
      if (dead || !picture) return Promise.resolve(undefined);
      const id = next++;
      return new Promise((resolve) => {
        waiting.set(id, (hit) => {
          if (!hit) turn++;
          resolve(hit);
        });
        const buffer = picture.data.buffer;
        const { width, height } = picture;
        send({ id, buffer, width, height, thorough, smooth }, [buffer]);
      });
    },
  };
}

let loading: Promise<ScanReader | undefined> | undefined;

/** Loads the reader once per page; resolves undefined only when neither reader can start (the next call tries again). */
export function loadReader(): Promise<ScanReader | undefined> {
  loading ??= (async () => {
    try {
      const reader = (await nativeReader()) ?? (await workerReader());
      if (!reader) loading = undefined;
      return reader;
    } catch {
      loading = undefined;
      return undefined;
    }
  })();
  return loading;
}
