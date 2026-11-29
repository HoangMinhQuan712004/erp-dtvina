// The PDF reader behind the print screen, kept in its own module so the screen loads it only when a PDF is shown
// (`import('./pdf-engine.js')`) and a test can replace it. The "legacy" build is used on purpose: it runs on the older
// phones and tablets (Safari before 17.4, older Android WebViews) that the current build does not.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export interface PdfPage {
  /** The page's height divided by its width, so a placeholder can keep the space before the page is drawn. */
  readonly ratio: number;
  /** Draws the page on the canvas at the given width in CSS pixels; resolves when drawn, rejects when `cancel` ran. */
  readonly draw: (canvas: HTMLCanvasElement, cssWidth: number) => { readonly done: Promise<void>; readonly cancel: () => void };
}

export interface PdfFile {
  readonly pages: number;
  readonly page: (number: number) => Promise<PdfPage>;
  readonly destroy: () => void;
}

/** Longest side of a canvas in device pixels: phones refuse canvases much larger than this. */
const MAX_SIDE = 4096;

export async function openPdf(data: ArrayBuffer): Promise<PdfFile> {
  const task = getDocument({ data: new Uint8Array(data) });
  const pdf = await task.promise;
  return {
    pages: pdf.numPages,
    page: async (number) => {
      const page = await pdf.getPage(number);
      const base = page.getViewport({ scale: 1 });
      return {
        ratio: base.height / base.width,
        draw: (canvas, cssWidth) => {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const fit = Math.min(1, MAX_SIDE / (cssWidth * dpr * Math.max(1, base.height / base.width)));
          const viewport = page.getViewport({ scale: (cssWidth / base.width) * dpr * fit });
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const render = page.render({ canvas, viewport });
          return {
            done: render.promise,
            cancel: () => render.cancel(),
          };
        },
      };
    },
    destroy: () => {
      void task.destroy();
    },
  };
}
