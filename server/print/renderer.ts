import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import carbone from 'carbone';

import { PrintError } from './errors.js';
import { ENGINE_LANGUAGE, type PrintLanguage } from './language.js';
import { sheetTranslations } from './sheet-words.js';
import { sharedWarmConverter, type WarmConverter } from './warm-converter.js';

/**
 * Renders a DOCX or XLSX template with data, and turns the result into a PDF (`.agents/rules/print.md`, "Dựng tệp").
 * The rest of the application sees only {@link TemplateRenderer}: the engine (Carbone) and the converter (LibreOffice)
 * stay behind it.
 *
 * - Carbone fills the template (`carbone.render`, the embedded Node API, without its own converter).
 * - LibreOffice turns the filled file into a PDF: a fresh `soffice --headless` for each conversion with its own profile
 *   directory, a time limit and a process group that is killed when the limit passes; the directory is removed in every
 *   case. At most `concurrency` conversions run at once in a process.
 * - Several PDFs become one with `pdfunite` (poppler-utils).
 *
 * Nothing here reads the database or the request: the template bytes and the data arrive resolved and authorized.
 */

import { placePictures, pictureSizes } from './pictures.js';

export type PrintFormat = 'docx' | 'xlsx';

export interface RenderRequest {
  readonly format: PrintFormat;
  readonly template: Uint8Array;
  readonly data: Record<string, unknown> | readonly Record<string, unknown>[];
  readonly output: 'document' | 'pdf';
  /** The language the template's `{t(...)}` words are written in (default Vietnamese, the language the templates are made in). */
  readonly language?: PrintLanguage;
}

export interface RenderedFile {
  readonly bytes: Buffer;
  readonly mimeType: string;
  readonly extension: 'docx' | 'xlsx' | 'pdf';
}

export interface TemplateRenderer {
  render(request: RenderRequest): Promise<RenderedFile>;
  /** One PDF from several, in the order given. */
  mergePdf(files: readonly Buffer[]): Promise<Buffer>;
  /** Gets the converter ready for a print that is likely soon (the warm LibreOffice); never waits, never fails. */
  prime?(): void;
  /** Stops what the renderer keeps running (the warm LibreOffice); the application calls it as it shuts down. */
  stop?(): void;
}

export const MIME: Readonly<Record<RenderedFile['extension'], string>> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

export interface CarboneRendererOptions {
  /** Where the per-job directories are made (default the system's temporary directory). */
  readonly tempRoot?: string;
  /** The LibreOffice program (default `soffice`, found on the PATH). */
  readonly soffice?: string;
  /** The `pdfunite` program (default `pdfunite`). */
  readonly pdfunite?: string;
  /** A conversion that takes longer is killed (default 60 s). */
  readonly timeoutMs?: number;
  /** Conversions at once in this process (default 1). */
  readonly concurrency?: number;
  /**
   * Convert through a LibreOffice that stays running (warm-converter.ts), falling back to a fresh one per conversion
   * when it cannot. Default on for the default `soffice`, off when `PRINT_WARM_CONVERTER=0`.
   */
  readonly warm?: boolean;
  /** The Python program of the warm converter's UNO bridge (default `python3`). */
  readonly python?: string;
}

const PREFIX = 'erp2-print-';

/**
 * Whether the warm LibreOffice starts with the application and is never stopped for idleness (about 100 MB per server
 * process). On in production (`NODE_ENV=production`, the built application); the development server keeps starting it
 * on the first need and stopping it after the idle time. `PRINT_WARM_ALWAYS=0` turns it off, `PRINT_WARM_ALWAYS=1` on.
 */
export function printWarmAlways(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.PRINT_WARM_CONVERTER === '0') return false;
  if (env.PRINT_WARM_ALWAYS === '0') return false;
  return env.PRINT_WARM_ALWAYS === '1' || env.NODE_ENV === 'production';
}

/** A counting semaphore: `acquire` waits for a place and gives back the way to free it. */
class Gate {
  private active = 0;
  private readonly waiting: (() => void)[] = [];
  constructor(private readonly limit: number) {}

  async acquire(timeoutMs: number): Promise<() => void> {
    if (this.active >= this.limit) {
      // A place freed hands itself to the first one waiting (the count stays), so none is taken twice.
      await new Promise<void>((resolve, reject) => {
        const entry = (): void => {
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(() => {
          const at = this.waiting.indexOf(entry);
          if (at >= 0) this.waiting.splice(at, 1);
          reject(
            new PrintError(
              'CONVERTER_TIMEOUT',
              'The converter stayed busy for too long.',
            ),
          );
        }, timeoutMs);
        this.waiting.push(entry);
      });
    } else this.active += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.waiting.shift();
      if (next) next();
      else this.active -= 1;
    };
  }
}

export class CarboneRenderer implements TemplateRenderer {
  private readonly root: string;
  private readonly soffice: string;
  private readonly pdfunite: string;
  private readonly timeoutMs: number;
  private readonly gate: Gate;
  private configured = false;
  private readonly warm: WarmConverter | undefined;

  constructor(options: CarboneRendererOptions = {}) {
    this.root = options.tempRoot ?? tmpdir();
    this.soffice = options.soffice ?? 'soffice';
    this.pdfunite = options.pdfunite ?? 'pdfunite';
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.gate = new Gate(Math.max(1, options.concurrency ?? 1));
    // A custom `soffice` is a test double or a special install: only the default program is kept warm.
    if (
      options.warm ??
      (options.soffice === undefined && process.env.PRINT_WARM_CONVERTER !== '0')
    )
      this.warm = sharedWarmConverter({
        soffice: this.soffice,
        ...(options.python ? { python: options.python } : {}),
        tempRoot: this.root,
        timeoutMs: this.timeoutMs,
        keepWarm: printWarmAlways(),
        // How long an idle instance stays in memory (about 100 MB with its Python bridge); default 10 minutes.
        ...(Number(process.env.PRINT_WARM_IDLE_MINUTES) > 0
          ? { idleMs: Number(process.env.PRINT_WARM_IDLE_MINUTES) * 60_000 }
          : {}),
      });
  }

  prime(): void {
    this.warm?.prime();
  }

  /** Stops the warm LibreOffice, if one runs (a test that checks for leftovers, a server shutting down). */
  stop(): void {
    this.warm?.stop();
  }

  /** The directories this renderer's jobs left behind (none, when every job cleaned up); for tests and the sweep. */
  async leftovers(): Promise<string[]> {
    try {
      return (await readdir(this.root)).filter((name) => name.startsWith(PREFIX));
    } catch {
      return [];
    }
  }

  private async directory(): Promise<string> {
    await mkdir(this.root, { recursive: true });
    return mkdtemp(path.join(this.root, PREFIX));
  }

  private configure(directory: string): void {
    // Process-level, once: the engine's own scratch space and the language its date formatters know. A request never
    // changes it.
    if (this.configured) return;
    carbone.set({
      tempPath: directory,
      templatePath: directory,
      lang: 'vi',
      timezone: 'Asia/Ho_Chi_Minh',
    });
    this.configured = true;
  }

  async render(request: RenderRequest): Promise<RenderedFile> {
    const directory = await this.directory();
    try {
      const file = path.join(directory, `template.${request.format}`);
      await writeFile(file, request.template);
      const engine = path.join(directory, 'engine');
      await mkdir(engine);
      this.configure(engine);
      const filled = await new Promise<Buffer>((resolve, reject) => {
        carbone.render(
          file,
          request.data,
          {
            lang: ENGINE_LANGUAGE[request.language ?? 'vi-VN'],
            timezone: 'Asia/Ho_Chi_Minh',
            translations: sheetTranslations(),
          },
          (error, result) => {
            if (error)
              reject(
                new PrintError(
                  'TEMPLATE_RENDER_FAILED',
                  error instanceof Error ? error.message : JSON.stringify(error),
                ),
              );
            else if (!Buffer.isBuffer(result))
              reject(
                new PrintError(
                  'TEMPLATE_RENDER_FAILED',
                  'The engine returned no document.',
                ),
              );
            else resolve(result);
          },
        );
      });
      const placed =
        request.format === 'docx' ? await placePictures(filled, pictureSizes(request.data)) : filled;
      if (request.output === 'document')
        return { bytes: placed, mimeType: MIME[request.format], extension: request.format };
      const pdf = await this.convert(directory, placed, request.format);
      return { bytes: pdf, mimeType: MIME.pdf, extension: 'pdf' };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  /** A document that is already filled (a report built as a workbook) as a PDF; the same one-at-a-time conversion. */
  async toPdf(bytes: Uint8Array, format: PrintFormat): Promise<Buffer> {
    const directory = await this.directory();
    try {
      return await this.convert(directory, Buffer.from(bytes), format);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  /** Runs LibreOffice on `filled` in `directory` (removed by the caller) and reads the PDF it wrote. */
  private async convert(
    directory: string,
    filled: Buffer,
    format: PrintFormat,
  ): Promise<Buffer> {
    const release = await this.gate.acquire(this.timeoutMs * 2);
    try {
      const input = path.join(directory, `filled.${format}`);
      const out = path.join(directory, 'out');
      const profile = path.join(directory, 'profile');
      await mkdir(out);
      await writeFile(input, filled);
      if (this.warm) {
        try {
          await this.warm.convert(
            input,
            path.join(out, 'filled.pdf'),
            format === 'xlsx' ? 'calc_pdf_Export' : 'writer_pdf_Export',
          );
          return await readFile(path.join(out, 'filled.pdf'));
        } catch {
          // Anything wrong with the warm instance (no Python UNO, a stuck conversion) runs the cold way below.
        }
      }
      await this.run(
        this.soffice,
        [
          '--headless',
          '--norestore',
          '--nologo',
          '--nodefault',
          '--nolockcheck',
          `-env:UserInstallation=file://${profile}`,
          '--convert-to',
          'pdf',
          '--outdir',
          out,
          input,
        ],
        { HOME: directory },
        'CONVERTER_MISSING',
      );
      try {
        return await readFile(path.join(out, 'filled.pdf'));
      } catch {
        throw new PrintError(
          'CONVERTER_FAILED',
          format === 'xlsx'
            ? 'The converter wrote no PDF; an Excel template needs LibreOffice Calc (libreoffice-calc) installed.'
            : 'The converter finished without writing a PDF.',
        );
      }
    } finally {
      release();
    }
  }

  async mergePdf(files: readonly Buffer[]): Promise<Buffer> {
    if (files.length === 1) return files[0];
    const directory = await this.directory();
    try {
      const names: string[] = [];
      for (const [index, bytes] of files.entries()) {
        const name = path.join(directory, `part-${String(index).padStart(5, '0')}.pdf`);
        await writeFile(name, bytes);
        names.push(name);
      }
      const merged = path.join(directory, 'merged.pdf');
      await this.run(this.pdfunite, [...names, merged], {}, 'MERGE_MISSING');
      return await readFile(merged);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  /** One child process in its own process group, killed with the group when the time limit passes. */
  private run(
    program: string,
    args: readonly string[],
    env: Record<string, string>,
    missing: 'CONVERTER_MISSING' | 'MERGE_MISSING',
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(program, [...args], {
        stdio: ['ignore', 'ignore', 'pipe'],
        detached: true,
        env: { ...process.env, ...env },
      });
      let stderr = '';
      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 2000) stderr += chunk.toString('utf8');
      });
      let settled = false;
      const finish = (error?: PrintError): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      };
      const timer = setTimeout(() => {
        try {
          if (child.pid) process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
        finish(
          new PrintError(
            'CONVERTER_TIMEOUT',
            `${path.basename(program)} took longer than ${this.timeoutMs} ms and was stopped.`,
          ),
        );
      }, this.timeoutMs);
      child.once('error', (error: NodeJS.ErrnoException) => {
        finish(
          new PrintError(
            error.code === 'ENOENT' ? missing : 'CONVERTER_FAILED',
            error.code === 'ENOENT'
              ? `${program} is not installed.`
              : error.message,
          ),
        );
      });
      child.once('close', (code) => {
        if (code === 0) finish();
        else
          finish(
            new PrintError(
              'CONVERTER_FAILED',
              `${path.basename(program)} exited with ${String(code)}: ${stderr.trim().slice(0, 300)}`,
            ),
          );
      });
    });
  }
}
