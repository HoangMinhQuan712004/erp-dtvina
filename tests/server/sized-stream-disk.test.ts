import { existsSync } from 'node:fs';
import { PassThrough, Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import {
  withSizedStreams,
  type StreamingDisk,
} from '../../server/shared/sized-stream-disk.ts';

function fakeDisk(driver: unknown) {
  const seen: { body?: Buffer; isFile?: boolean; path?: string } = {};
  const disk: StreamingDisk = {
    driver,
    put: async () => undefined,
    getStream: async () => Readable.from([]),
    getBytes: async () => new Uint8Array(),
    delete: async () => undefined,
    exists: async () => true,
    async putStream(_key, contents) {
      const file = contents as { path?: string };
      seen.isFile = typeof file.path === 'string';
      seen.path = file.path;
      const chunks: Buffer[] = [];
      for await (const chunk of contents) chunks.push(Buffer.from(chunk as Uint8Array));
      seen.body = Buffer.concat(chunks);
    },
  };
  return { disk, seen };
}

describe('a stream written to an object store is sized first', () => {
  it('spools a stream of unknown length to a file and removes it afterwards', async () => {
    const { disk, seen } = fakeDisk({ options: { bucket: 'b' } });
    const source = new PassThrough();
    const done = withSizedStreams(disk).putStream('k', source);
    source.write('hello ');
    source.end('world');
    await done;
    expect(seen.isFile).toBe(true);
    expect(seen.body?.toString()).toBe('hello world');
    expect(existsSync(seen.path!)).toBe(false);
  });

  it('passes the stream straight through on a file system disk', async () => {
    const { disk, seen } = fakeDisk({ options: { location: '/data' } });
    await withSizedStreams(disk).putStream('k', Readable.from(['a', 'b']));
    expect(seen.isFile).toBe(false);
    expect(seen.body?.toString()).toBe('ab');
  });

  it('a failing source rejects and leaves no file behind', async () => {
    const { disk, seen } = fakeDisk({ options: { bucket: 'b' } });
    const source = new PassThrough();
    const done = withSizedStreams(disk).putStream('k', source);
    source.destroy(new Error('workbook failed'));
    await expect(done).rejects.toThrow('workbook failed');
    expect(seen.body).toBeUndefined();
  });
});
