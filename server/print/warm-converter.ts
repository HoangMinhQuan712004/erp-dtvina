import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

/**
 * A LibreOffice that stays running between conversions (perf-database.md, "In theo mẫu"). Starting `soffice` for each
 * conversion costs 2.5 to 3.5 s on the development machine, nearly all of it start-up; a conversion through a running
 * instance takes about 0.85 s. One `soffice` listens on a pipe private to this process; one small Python program (the
 * UNO bridge that ships with LibreOffice, package `python3-uno`) takes `{ input, output, filter }` lines on stdin and
 * answers one line each.
 *
 * It is an accelerator, never a requirement: when `python3` or its `uno` module is missing, when the instance does not
 * start, or when one conversion fails or times out, `convert` throws a {@link WarmConverterUnavailable} and the caller
 * runs the cold `soffice --convert-to` it always had. After a failure the instance is killed and the next conversion
 * starts a fresh one; after {@link WarmConverterOptions.maxConversions} it is recycled, and after
 * {@link WarmConverterOptions.idleMs} without work it is stopped so an idle server keeps no LibreOffice in memory.
 */
export class WarmConverterUnavailable extends Error {}

export interface WarmConverterOptions {
  readonly soffice: string;
  readonly python?: string;
  /** Where the instance's profile and pipe live (default the system's temporary directory). */
  readonly tempRoot?: string;
  /** One conversion that takes longer is abandoned and the instance killed (default 60 s). */
  readonly timeoutMs?: number;
  /** The instance is stopped after this long without a conversion (default 10 minutes). */
  readonly idleMs?: number;
  /** The instance is replaced after this many conversions, so a leak in a long run stays small (default 300). */
  readonly maxConversions?: number;
  /**
   * Never stop for idleness: the instance starts when asked to ({@link WarmConverter.prime}) and stays, so the first print
   * after the application started pays no 3 to 5 s start. A recycle or a failure still replaces it. Default off.
   */
  readonly keepWarm?: boolean;
}

export type WarmFilter = 'writer_pdf_Export' | 'calc_pdf_Export';

/** The bridge. Started with `python3 -u -c`; an `import uno` failure answers `{"fatal":"uno-missing"}` and exits. */
const BRIDGE = String.raw`
import json, sys, time
try:
    import uno
    from com.sun.star.beans import PropertyValue
except Exception:
    print(json.dumps({"fatal": "uno-missing"}), flush=True)
    sys.exit(3)

pipe = sys.argv[1]

# However this program ends (its owner closed our stdin or the pipe broke because the owner was killed, an error, a normal
# end), LibreOffice goes with it: nothing here needs saving, and without this it would stay in memory for good, since the
# idle timer lives in the owner. terminate() is not used; it can block on a busy office.
import atexit, os, signal
def stop_office():
    if len(sys.argv) > 2:
        try:
            os.killpg(int(sys.argv[2]), signal.SIGKILL)
        except Exception:
            pass
atexit.register(stop_office)
local = uno.getComponentContext()
resolver = local.ServiceManager.createInstanceWithContext("com.sun.star.bridge.UnoUrlResolver", local)
desktop = None
deadline = time.time() + 20
while time.time() < deadline:
    try:
        ctx = resolver.resolve("uno:pipe,name=" + pipe + ";urp;StarOffice.ComponentContext")
        desktop = ctx.ServiceManager.createInstanceWithContext("com.sun.star.frame.Desktop", ctx)
        break
    except Exception:
        time.sleep(0.25)
if desktop is None:
    print(json.dumps({"fatal": "no-connection"}), flush=True)
    sys.exit(4)

def prop(name, value):
    p = PropertyValue()
    p.Name = name
    p.Value = value
    return p

print(json.dumps({"ready": True}), flush=True)
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    request = json.loads(line)
    doc = None
    try:
        doc = desktop.loadComponentFromURL(uno.systemPathToFileUrl(request["input"]), "_blank", 0, (prop("Hidden", True), prop("ReadOnly", True)))
        if doc is None:
            raise RuntimeError("the document did not open")
        doc.storeToURL(uno.systemPathToFileUrl(request["output"]), (prop("FilterName", request["filter"]),))
        print(json.dumps({"id": request["id"], "ok": True}), flush=True)
    except Exception as error:
        print(json.dumps({"id": request["id"], "ok": False, "error": str(error)[:300]}), flush=True)
    finally:
        if doc is not None:
            try:
                doc.close(True)
            except Exception:
                pass

`;

interface Pending {
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
  readonly timer: NodeJS.Timeout;
}

interface Instance {
  readonly soffice: ChildProcess;
  readonly bridge: ChildProcess;
  readonly pending: Map<number, Pending>;
  conversions: number;
}

export class WarmConverter {
  private readonly python: string;
  private readonly root: string;
  private readonly timeoutMs: number;
  private readonly idleMs: number;
  private readonly maxConversions: number;
  private instance: Promise<Instance> | undefined;
  /** The started instance itself, so the 'exit' hook can end it without waiting for a promise (microtasks do not run there). */
  private live: Instance | undefined;
  private disabled = false;
  /** When the last start failed for a reason that may pass; conversions run cold for a minute after it. */
  private failedAt = 0;
  private idleTimer: NodeJS.Timeout | undefined;
  private nextId = 1;
  private generation = 0;

  constructor(private readonly options: WarmConverterOptions) {
    this.python = options.python ?? 'python3';
    this.root = options.tempRoot ?? tmpdir();
    this.timeoutMs = options.timeoutMs ?? 60_000;
    this.idleMs = options.idleMs ?? 10 * 60_000;
    this.maxConversions = options.maxConversions ?? 300;
    // A server that stops takes its LibreOffice with it.
    process.once('exit', () => {
      this.killNow();
      this.killLive();
      // The profile and pipe directory of this process (about 0.5 MB each start) would stay in the temporary directory for good.
      try {
        rmSync(path.join(this.root, `erp2-warm-${process.pid}`), { recursive: true, force: true });
      } catch {
        // Nothing to clean, or a file still held: the next reboot clears the temporary directory.
      }
    });
  }

  /** Converts `input` to the PDF at `output` through the running instance (started on first use). */
  async convert(input: string, output: string, filter: WarmFilter): Promise<void> {
    if (this.disabled || Date.now() - this.failedAt < 60_000)
      throw new WarmConverterUnavailable('The warm converter is off.');
    let instance: Instance;
    try {
      instance = await this.start();
    } catch (error) {
      throw error instanceof WarmConverterUnavailable
        ? error
        : new WarmConverterUnavailable(
            error instanceof Error ? error.message : String(error),
          );
    }
    clearTimeout(this.idleTimer);
    try {
      await new Promise<void>((resolve, reject) => {
        const id = this.nextId++;
        const timer = setTimeout(() => {
          instance.pending.delete(id);
          reject(new WarmConverterUnavailable('The warm conversion timed out.'));
        }, this.timeoutMs);
        instance.pending.set(id, { resolve, reject, timer });
        instance.bridge.stdin?.write(`${JSON.stringify({ id, input, output, filter })}\n`);
      });
      instance.conversions += 1;
      if (instance.conversions >= this.maxConversions) {
        this.killNow();
        // A recycle is not idleness: the replacement starts at once, so a kept-warm instance is never missing.
        if (this.options.keepWarm) this.prime();
      }
    } catch (error) {
      // A failed conversion may leave the instance in a bad state: stop it, the next one starts afresh.
      this.killNow();
      throw error instanceof WarmConverterUnavailable
        ? error
        : new WarmConverterUnavailable(
            error instanceof Error ? error.message : String(error),
          );
    } finally {
      this.armIdle();
    }
  }

  /**
   * Starts the instance if none runs and counts this as use, so the idle timer restarts. Fire and forget: the app calls
   * it when a person who may print opens a page, so their first print does not pay the start (3 s).
   */
  prime(): void {
    if (this.disabled || Date.now() - this.failedAt < 60_000) return;
    this.start().then(
      () => this.armIdle(),
      () => undefined,
    );
  }

  /** Stops the instance now (idempotent); pending conversions are rejected, so their callers run cold. */
  stop(): void {
    this.killNow();
  }

  private armIdle(): void {
    clearTimeout(this.idleTimer);
    if (!this.instance || this.options.keepWarm) return;
    this.idleTimer = setTimeout(() => this.killNow(), this.idleMs);
    this.idleTimer.unref();
  }

  private killNow(): void {
    clearTimeout(this.idleTimer);
    const pending = this.instance;
    this.instance = undefined;
    // Ended at once when it is already up, so a stop followed by an exit leaves nothing for a microtask to do.
    this.killLive();
    if (!pending) return;
    this.generation += 1;
    void pending.then(
      (instance) => this.killInstance(instance),
      () => undefined,
    );
  }

  private killLive(): void {
    const live = this.live;
    this.live = undefined;
    if (live) this.killInstance(live);
  }

  private killInstance(instance: Instance): void {
    for (const entry of instance.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new WarmConverterUnavailable('The warm converter stopped.'));
    }
    instance.pending.clear();
    for (const child of [instance.bridge, instance.soffice]) {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }
  }

  private start(): Promise<Instance> {
    this.instance ??= this.launch().catch((error: unknown) => {
      this.instance = undefined;
      // Missing Python or UNO is permanent for this process; anything else may be luck, so only this call falls back.
      if (error instanceof WarmConverterUnavailable && /missing|not installed/u.test(error.message))
        this.disabled = true;
      else this.failedAt = Date.now();
      throw error;
    });
    return this.instance;
  }

  private async launch(): Promise<Instance> {
    const generation = this.generation;
    const name = `erp2-soffice-${process.pid}-${generation}-${Date.now()}`;
    const base = path.join(this.root, `erp2-warm-${process.pid}`);
    mkdirSync(base, { recursive: true });
    const profile = path.join(base, `profile-${generation}`);
    const soffice = spawn(
      this.options.soffice,
      [
        '--headless',
        '--norestore',
        '--nologo',
        '--nodefault',
        '--nolockcheck',
        `-env:UserInstallation=file://${profile}`,
        `--accept=pipe,name=${name};urp;`,
      ],
      { stdio: 'ignore', detached: true, env: { ...process.env, HOME: base } },
    );
    const bridge = spawn(this.python, ['-u', '-c', BRIDGE, name, String(soffice.pid ?? '')], {
      stdio: ['pipe', 'pipe', 'ignore'],
      detached: true,
    });
    // None of these may keep Node alive. They are detached and the bridge holds two pipes; as handles of the event loop they
    // kept `node start.mjs` running after the application stopped, and the 'exit' hook below only runs once the loop is
    // empty, so nobody ever killed them (the orphaned oosplash and python3 of 2026-12-04). The application stops them
    // itself (PrintProvider.shutdown); this makes a missed stop harmless too.
    soffice.unref();
    bridge.unref();
    (bridge.stdin as unknown as { unref?: () => void } | null)?.unref?.();
    (bridge.stdout as unknown as { unref?: () => void } | null)?.unref?.();
    const instance: Instance = { soffice, bridge, pending: new Map(), conversions: 0 };
    const dead = (reason: string): void => {
      if (this.live === instance) this.live = undefined;
      if (this.instance) {
        // This instance died on its own: forget it so the next conversion starts another.
        void this.instance.then((current) => {
          if (current === instance) this.instance = undefined;
        });
      }
      for (const entry of instance.pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new WarmConverterUnavailable(reason));
      }
      instance.pending.clear();
    };
    soffice.once('exit', () => dead('LibreOffice exited.'));
    bridge.once('exit', () => dead('The converter bridge exited.'));
    // The children no longer keep Node alive (above), so the start itself must: a process whose only work is this wait
    // would otherwise end before LibreOffice answers.
    const keepAlive = setInterval(() => undefined, 1000);
    const ready = await new Promise<void>((resolve, reject) => {
      const lines = createInterface({ input: bridge.stdout });
      const failed = (message: string): void => {
        lines.close();
        reject(new WarmConverterUnavailable(message));
      };
      bridge.once('error', (error: NodeJS.ErrnoException) =>
        failed(
          error.code === 'ENOENT'
            ? `${this.python} is not installed.`
            : error.message,
        ),
      );
      soffice.once('error', (error: NodeJS.ErrnoException) =>
        failed(
          error.code === 'ENOENT'
            ? `${this.options.soffice} is not installed.`
            : error.message,
        ),
      );
      bridge.once('exit', () => failed('The converter bridge exited at start.'));
      lines.on('line', (line) => {
        let message: {
          id?: number;
          ok?: boolean;
          error?: string;
          ready?: boolean;
          fatal?: string;
        };
        try {
          message = JSON.parse(line) as typeof message;
        } catch {
          return;
        }
        if (message.fatal) {
          failed(
            message.fatal === 'uno-missing'
              ? 'The Python uno module is missing.'
              : `The converter bridge could not connect (${message.fatal}).`,
          );
          return;
        }
        if (message.ready) {
          resolve();
          return;
        }
        const entry = message.id === undefined ? undefined : instance.pending.get(message.id);
        if (!entry || message.id === undefined) return;
        instance.pending.delete(message.id);
        clearTimeout(entry.timer);
        if (message.ok) entry.resolve();
        else
          entry.reject(
            new WarmConverterUnavailable(message.error ?? 'The conversion failed.'),
          );
      });
    }).then(
      () => true,
      (error: unknown) => {
        for (const child of [bridge, soffice]) {
          try {
            if (child.pid) process.kill(-child.pid, 'SIGKILL');
          } catch {
            child.kill('SIGKILL');
          }
        }
        throw error;
      },
    ).finally(() => clearInterval(keepAlive));
    void ready;
    this.live = instance;
    return instance;
  }
}

const shared = new Map<string, WarmConverter>();

/** One warm LibreOffice per process and program, shared by every renderer (print and Excel's PDF export). */
export function sharedWarmConverter(options: WarmConverterOptions): WarmConverter {
  const key = `${options.soffice}\n${options.python ?? ''}\n${options.tempRoot ?? ''}`;
  let converter = shared.get(key);
  if (!converter) {
    converter = new WarmConverter(options);
    shared.set(key, converter);
  }
  return converter;
}
