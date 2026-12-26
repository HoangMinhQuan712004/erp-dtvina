/**
 * The zxing reader, off the screen's thread so the picture never stutters while a frame is read (owner, 2026-12-26). The wasm is
 * the app's own file, its full address given by the page (this worker is inlined, so it has no address of its own to resolve
 * against). The page says for each frame how to look (`scan-reader.ts`): quickly, or thoroughly (turned, scaled down, more lines,
 * several codes), and whether to average the picture down the columns first. The bars stand upright, so that takes the grain of a
 * dark warehouse out without softening them (measured: a dim long code went from no read in the quick look to every frame).
 */
import {
  prepareZXingModule,
  readBarcodes,
  type ReaderOptions,
} from 'zxing-wasm/reader';

import { nearestMiddle, SCAN_FORMATS, type ScanFormat } from './scan-accept.js';

const QUICK: ReaderOptions = {
  formats: [...SCAN_FORMATS],
  tryHarder: false,
  tryRotate: false,
  tryInvert: false,
  tryDownscale: false,
  maxNumberOfSymbols: 1,
};

const THOROUGH: ReaderOptions = {
  ...QUICK,
  tryHarder: true,
  tryRotate: true,
  tryDownscale: true,
  // The band under the aim frame is lower than zxing's own limit for scaling down, so it is lowered: a soft picture reads at half
  // size.
  downscaleThreshold: 200,
  downscaleFactor: 2,
  maxNumberOfSymbols: 4,
};

export type DecodeRequest =
  | { readonly wasmUrl: string }
  | {
      readonly id: number;
      readonly buffer: ArrayBuffer;
      readonly width: number;
      readonly height: number;
      readonly thorough: boolean;
      readonly smooth: boolean;
    };

/** Each point becomes the mean of the 7 points above and below it, in grey. */
function smoothDown(pixels: Uint8ClampedArray, width: number, height: number) {
  const out = new Uint8ClampedArray(pixels.length).fill(255);
  const row = width * 4;
  for (let x = 0; x < width; x++) {
    let sum = 0;
    let count = 0;
    for (let y = 0; y < height + 3; y++) {
      if (y < height) {
        sum += pixels[y * row + x * 4 + 1];
        count++;
      }
      if (y >= 7) {
        sum -= pixels[(y - 7) * row + x * 4 + 1];
        count--;
      }
      const at = (y - 3) * row + x * 4;
      if (y >= 3) out[at] = out[at + 1] = out[at + 2] = sum / count;
    }
  }
  return out;
}

interface Scope {
  onmessage: ((event: MessageEvent<DecodeRequest>) => void) | null;
  postMessage: (message: unknown) => void;
}

const scope = self as unknown as Scope;

async function handle(data: DecodeRequest): Promise<void> {
  if ('wasmUrl' in data) {
    try {
      await prepareZXingModule({
        overrides: {
          locateFile: (path: string, prefix: string) =>
            path.endsWith('.wasm') ? data.wasmUrl : prefix + path,
        },
        fireImmediately: true,
      });
      scope.postMessage({ ready: true });
    } catch {
      scope.postMessage({ ready: false });
    }
    return;
  }
  const { id, buffer, width, height, thorough, smooth } = data;
  try {
    const pixels = new Uint8ClampedArray(buffer);
    const found = await readBarcodes(
      new ImageData(
        smooth ? smoothDown(pixels, width, height) : pixels,
        width,
        height,
      ),
      thorough ? THOROUGH : QUICK,
    );
    const hit = nearestMiddle(
      found
        .filter((one) => one.isValid && one.text)
        .map((one) => {
          const at = one.position;
          const rows = [
            at.topLeft.y,
            at.topRight.y,
            at.bottomLeft.y,
            at.bottomRight.y,
          ];
          return {
            value: one.text,
            format: one.format as ScanFormat,
            span: {
              top: Math.min(...rows) / height,
              bottom: Math.max(...rows) / height,
            },
          };
        }),
    );
    scope.postMessage({
      id,
      hit: hit ? { value: hit.value, format: hit.format } : undefined,
    });
  } catch {
    scope.postMessage({ id });
  }
}

scope.onmessage = ({ data }) => void handle(data);
