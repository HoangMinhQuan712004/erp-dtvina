import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { PrintError } from './errors.js';

const run = promisify(execFile);

/** Width of the first-page picture in pixels: enough for a card of the template gallery on a sharp screen. */
const WIDTH = 420;

/** One picture at a time: LibreOffice is the heavy part, and a gallery asks for many pictures at once. */
let queue: Promise<unknown> = Promise.resolve();

/** The first page of a PDF as a PNG (`pdftoppm`, poppler-utils: the package the renderer's `pdfunite` comes from). */
export async function firstPagePng(pdf: Uint8Array): Promise<Buffer> {
  {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'erp2-thumb-'));
    try {
      await writeFile(path.join(directory, 'in.pdf'), pdf);
      await run(
        'pdftoppm',
        [
          '-png',
          '-singlefile',
          '-f',
          '1',
          '-l',
          '1',
          '-scale-to-x',
          String(WIDTH),
          '-scale-to-y',
          '-1',
          path.join(directory, 'in.pdf'),
          path.join(directory, 'out'),
        ],
        { timeout: 30_000 },
      );
      return await readFile(path.join(directory, 'out.png'));
    } catch (error) {
      throw new PrintError(
        'CONVERTER_FAILED',
        error instanceof Error
          ? error.message
          : 'The picture could not be made.',
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}

/** Runs `work` after every earlier picture job: a gallery opening for the first time asks for many, LibreOffice does one. */
export function inThumbnailLine<T>(work: () => Promise<T>): Promise<T> {
  const job = queue.then(work);
  queue = job.catch(() => undefined);
  return job;
}
