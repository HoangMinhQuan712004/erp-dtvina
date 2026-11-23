// @vitest-environment node
import { fork } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { startNodeAppServer } from '@nocobase/app-server/node';

import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * Upload and download of record attachments and Excel files through a real HTTP listener (the Node adapter
 * `pnpm start` uses), so a request body arrives as a socket stream the way it does in production. The client runs in
 * a child process (`file-transfer-client.mjs`), streams from files on disk and hashes what it receives, so this
 * process's memory is the server's. Each case runs twice: timed alone, then with memory sampled every 100 ms after a
 * forced collection (what the server holds, not garbage V8 has not collected yet). The disk limit is raised to 100 MiB to measure the largest file an
 * administrator may allow; the default is 20 MiB.
 *
 * Slow: run it alone, under the heavy lock, with `--maxWorkers=1`. `FILE_PERF_OUT=<file>` writes the numbers;
 * `FILE_PERF_BUDGETS=off` records them without asserting the budgets (the run before a change).
 */
const MAX_MB = 100;
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    drive: { disks: { local: { maxFileSizeMb: MAX_MB } } },
  },
});
const MB = 1024 * 1024;
setFlagsFromString('--expose_gc');
const gc = runInNewContext('gc') as () => void;
const budgets = process.env.FILE_PERF_BUDGETS !== 'off';
const numbers: Record<string, unknown> = {
  dialect: process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite',
  node: process.version,
};

interface Sample {
  ms: number;
  mbPerSecond: number;
  /** Highest V8 heap plus off-heap buffers held over the case (sampled after a collection), minus its start. */
  peakHeldMb: number;
  /** Highest resident set over the case, minus the resident set at its start (the allocator keeps pages). */
  peakRssMb: number;
  /** Heap plus buffers still held after the case and a forced collection. */
  retainedMb: number;
  /** Longest event-loop stall during the case. */
  loopMaxMs: number;
}

const round = (value: number) => Math.round(value * 10) / 10;
const heldOf = (usage: NodeJS.MemoryUsage) =>
  usage.heapUsed + usage.external + usage.arrayBuffers;

/**
 * Runs `work` twice: once timed with nothing else running (time, throughput, event-loop stalls), then once with the
 * memory sampler, whose forced collections would stall the loop and slow the transfer if they ran during the timing.
 */
async function measure<T>(
  name: string,
  bytes: number,
  work: () => Promise<T>,
): Promise<{ result: T; sample: Sample }> {
  gc();
  const loop = monitorEventLoopDelay({ resolution: 5 });
  loop.enable();
  const began = performance.now();
  await work();
  const ms = performance.now() - began;
  loop.disable();

  gc();
  const start = process.memoryUsage();
  let peakRss = start.rss;
  let peakHeld = heldOf(start);
  const sampler = setInterval(() => {
    gc();
    const usage = process.memoryUsage();
    peakRss = Math.max(peakRss, usage.rss);
    peakHeld = Math.max(peakHeld, heldOf(usage));
  }, 100);
  try {
    const result = await work();
    clearInterval(sampler);
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
    gc();
    const after = process.memoryUsage();
    const sample: Sample = {
      ms: Math.round(ms),
      mbPerSecond: round(bytes / MB / (ms / 1000)),
      peakHeldMb: round((peakHeld - heldOf(start)) / MB),
      peakRssMb: round((peakRss - start.rss) / MB),
      retainedMb: round((heldOf(after) - heldOf(start)) / MB),
      loopMaxMs: round(loop.max / 1e6),
    };
    numbers[name] = sample;
    return { result, sample };
  } finally {
    clearInterval(sampler);
  }
}

interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  bytes: number;
  sha256: string;
  text: string;
}

interface FileFixture {
  path: string;
  name: string;
  type: string;
  size: number;
  sha256: string;
}

/** The client process: `upload` streams a file from disk as multipart, `get` reads and hashes a response. */
function startClient(port: number, cookie: string, base: string) {
  const child = fork(
    path.join(import.meta.dirname, 'file-transfer-client.mjs'),
    {
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    },
  );
  const pending = new Map<
    string,
    { resolve: (reply: Reply) => void; reject: (error: Error) => void }
  >();
  child.on(
    'message',
    (message: { id: string; reply?: Reply; error?: string }) => {
      const waiting = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiting?.reject(new Error(message.error));
      else waiting?.resolve(message.reply!);
    },
  );
  const call = (message: Record<string, unknown>) =>
    new Promise<Reply>((resolve, reject) => {
      const id = randomUUID();
      pending.set(id, { resolve, reject });
      child.send({ id, port, ...message });
    });
  const headers = { host: 'localhost', origin: 'http://localhost', cookie };
  const apiPath = (target: string) =>
    target.includes('/api/') ? target : `${base}/api${target}`;
  return {
    upload: (target: string, file: Omit<FileFixture, 'sha256'>) =>
      call({
        op: 'upload',
        path: apiPath(target),
        // Each upload is its own operation, as each click is.
        headers: {
          ...headers,
          'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
        },
        file,
      }),
    get: (target: string, extra: Record<string, string> = {}) =>
      call({
        op: 'get',
        path: apiPath(target),
        headers: { ...headers, ...extra },
      }),
    close: () => child.kill(),
  };
}

test('upload and download speed and memory of record attachments and Excel files', async ({
  app,
  testApp,
  database,
}) => {
  await registerFakeTypes(app, database);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const listener = await startNodeAppServer(testApp.server, {
    hostname: '127.0.0.1',
    port: 0,
    registerProcessSignals: false,
  });
  const client = startClient(
    (listener.address() as AddressInfo).port,
    admin.cookie,
    testApp.publicBasePath.replace(/\/$/u, ''),
  );
  const scratch = mkdtempSync(path.join(tmpdir(), 'erp2-file-perf-'));
  try {
    /** A PDF-signed file of random bytes on disk, and its hash. */
    const fixture = (mb: number, name: string): FileFixture => {
      const file = path.join(scratch, name);
      const hash = createHash('sha256');
      const header = Buffer.from('%PDF-1.7\n');
      writeFileSync(file, header);
      hash.update(header);
      let left = mb * MB - header.length;
      while (left > 0) {
        const chunk = randomBytes(Math.min(left, 4 * MB));
        writeFileSync(file, chunk, { flag: 'a' });
        hash.update(chunk);
        left -= chunk.length;
      }
      return {
        path: file,
        name,
        type: 'application/pdf',
        size: mb * MB,
        sha256: hash.digest('hex'),
      };
    };
    const record = async (title: string) => {
      const response = await admin.fetch('/documents/A/records', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost',
          'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
        },
        body: JSON.stringify({ values: { title } }),
      });
      expect(response.status).toBe(201);
      return ((await response.json()) as { data: { id: string } }).data.id;
    };
    const files = {
      one: fixture(1, 'one-mb.pdf'),
      twenty: fixture(20, 'twenty-mb.pdf'),
      max: fixture(MAX_MB, 'largest-allowed.pdf'),
      over: fixture(MAX_MB + 1, 'over-limit.pdf'),
    };
    const id = await record('Perf files');
    const target = `/documents/A/records/${id}/attachments`;
    const uploaded: Record<string, string> = {};
    const contentUrlOf = (reply: Reply) =>
      (JSON.parse(reply.text) as { data: { contentUrl: string } }).data
        .contentUrl;

    // Warm the routes (first-request compilation, connection pool) so the first measured case is not the slowest.
    const warm = await client.upload(target, files.one);
    expect(warm.status).toBe(201);
    await client.get(contentUrlOf(warm));

    for (const [key, file] of [
      ['upload1Mb', files.one],
      ['upload20Mb', files.twenty],
      [`upload${MAX_MB}Mb`, files.max],
    ] as const) {
      const { result } = await measure(key, file.size, () =>
        client.upload(target, file),
      );
      expect(result.status).toBe(201);
      uploaded[key] = contentUrlOf(result);
    }

    const over = await measure('uploadOverLimit', files.over.size, () =>
      client.upload(target, files.over),
    );
    expect(over.result.status).toBe(413);

    const batchRecord = await record('Perf batch');
    const concurrent = await measure(
      'upload20MbX10',
      10 * files.twenty.size,
      () =>
        Promise.all(
          Array.from({ length: 10 }, () =>
            client.upload(
              `/documents/A/records/${batchRecord}/attachments`,
              files.twenty,
            ),
          ),
        ),
    );
    expect(concurrent.result.map((reply) => reply.status)).toEqual(
      Array.from({ length: 10 }, () => 201),
    );

    // Downloads, verified byte for byte.
    for (const [key, file, url] of [
      ['download1Mb', files.one, uploaded.upload1Mb!],
      ['download20Mb', files.twenty, uploaded.upload20Mb!],
      [`download${MAX_MB}Mb`, files.max, uploaded[`upload${MAX_MB}Mb`]!],
    ] as const) {
      const { result } = await measure(key, file.size, () => client.get(url));
      expect(result.status).toBe(200);
      expect(result.sha256).toBe(file.sha256);
    }
    const downloads = await measure(
      'download20MbX10',
      10 * files.twenty.size,
      () =>
        Promise.all(
          Array.from({ length: 10 }, () => client.get(uploaded.upload20Mb!)),
        ),
    );
    for (const reply of downloads.result) {
      expect(reply.status).toBe(200);
      expect(reply.sha256).toBe(files.twenty.sha256);
    }

    // Range: the last MiB of the largest file, and a download resumed from its middle.
    const largest = uploaded[`upload${MAX_MB}Mb`]!;
    const lastMb = await measure('rangeLastMb', MB, () =>
      client.get(largest, { range: `bytes=${(MAX_MB - 1) * MB}-` }),
    );
    const resumed = await measure('rangeSecondHalf', (MAX_MB / 2) * MB, () =>
      client.get(largest, { range: `bytes=${(MAX_MB / 2) * MB}-` }),
    );
    numbers.rangeStatus = {
      lastMb: lastMb.result.status,
      lastMbBytes: lastMb.result.bytes,
      resumed: resumed.result.status,
      resumedBytes: resumed.result.bytes,
    };
    // Revalidation: a second request with the validator the first one gave.
    const first = await client.get(uploaded.upload20Mb!);
    const etag = first.headers.etag;
    const revalidated = await measure('revalidate20Mb', 0, () =>
      client.get(
        uploaded.upload20Mb!,
        typeof etag === 'string' ? { 'if-none-match': etag } : {},
      ),
    );
    numbers.revalidateStatus = revalidated.result.status;

    // Excel import upload: a body over the limit, which the route must refuse without holding it.
    const xlsx =
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const excelOver = await measure(
      'excelImportOverLimit',
      files.over.size,
      () =>
        client.upload('/excel/types/X/imports', {
          ...files.over,
          name: 'over.xlsx',
          type: xlsx,
        }),
    );
    numbers.excelImportOverLimitStatus = excelOver.result.status;
    // A 20 MiB body that is not a workbook: the cost of receiving it before the reader refuses it.
    const excel20 = await measure('excelImport20Mb', files.twenty.size, () =>
      client.upload('/excel/types/X/imports', {
        ...files.twenty,
        name: 'twenty.xlsx',
        type: xlsx,
      }),
    );
    numbers.excelImport20MbStatus = excel20.result.status;

    if (process.env.FILE_PERF_OUT)
      writeFileSync(
        process.env.FILE_PERF_OUT,
        JSON.stringify(numbers, null, 2),
      );

    if (budgets) {
      const sample = (key: string) => numbers[key] as Sample;
      // One large transfer holds sockets' worth of chunks, not the file (before streaming: 800 MB for 100 MiB).
      for (const key of [
        `upload${MAX_MB}Mb`,
        `download${MAX_MB}Mb`,
        'rangeSecondHalf',
      ])
        expect(sample(key).peakHeldMb).toBeLessThan(64);
      // Ten concurrent 20 MiB transfers (before: 1 GB for the uploads).
      expect(sample('upload20MbX10').peakHeldMb).toBeLessThan(96);
      expect(sample('download20MbX10').peakHeldMb).toBeLessThan(96);
      // An oversized body is refused from its declared length, before it is read.
      expect(over.result.status).toBe(413);
      expect(sample('uploadOverLimit').peakHeldMb).toBeLessThan(16);
      expect(excelOver.result.status).toBe(413);
      expect(sample('excelImportOverLimit').peakHeldMb).toBeLessThan(16);
      // Throughput on the dev machine (local disk, loopback, shared with other sessions).
      expect(sample(`upload${MAX_MB}Mb`).mbPerSecond).toBeGreaterThan(40);
      expect(sample(`download${MAX_MB}Mb`).mbPerSecond).toBeGreaterThan(60);
      // Range and revalidation send only what was asked.
      expect(lastMb.result.status).toBe(206);
      expect(lastMb.result.bytes).toBe(MB);
      expect(resumed.result.status).toBe(206);
      expect(resumed.result.bytes).toBe((MAX_MB / 2) * MB);
      expect(revalidated.result.status).toBe(304);
      expect(revalidated.result.bytes).toBe(0);
      // The event loop keeps serving other requests during large uploads (before: stalls of 0.7 and 1.4 s).
      expect(sample(`upload${MAX_MB}Mb`).loopMaxMs).toBeLessThan(100);
      expect(sample('upload20MbX10').loopMaxMs).toBeLessThan(150);
    }
  } finally {
    client.close();
    await new Promise<void>((resolve) => listener.close(() => resolve()));
    rmSync(scratch, { recursive: true, force: true });
  }
}, 900_000);
