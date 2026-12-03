import { createReadStream, createWriteStream, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

/**
 * An S3 `PutObject` needs the body's length before it sends a byte. `putStream` of a stream that is still being
 * produced (the Excel export writes its workbook into a `PassThrough`) has none, so an S3-compatible store answers
 * `MissingContentLength` (RustFS) or the AWS SDK fails before sending (`x-amz-decoded-content-length`). A disk of
 * another driver than the file system therefore gets the stream through a temporary file: it is spooled to
 * `os.tmpdir()`, then uploaded as a file stream, whose size the SDK reads from the file. A file system disk is written
 * directly, as before. See `.agents/rules/files.md`, "The `s3` disk".
 */
export interface StreamingDisk {
  put(key: string, contents: string | Uint8Array): Promise<void>;
  putStream(key: string, contents: NodeJS.ReadableStream): Promise<void>;
  getStream(key: string): Promise<NodeJS.ReadableStream>;
  getBytes(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  readonly driver?: unknown;
}

/** Whether the disk's driver writes to the local file system (`fs`), which takes a stream of unknown length. */
function isLocal(disk: StreamingDisk): boolean {
  const location = (disk.driver as { options?: { location?: unknown } } | undefined)
    ?.options?.location;
  return typeof location === 'string' || location instanceof URL;
}

export function withSizedStreams<T extends StreamingDisk>(disk: T): StreamingDisk {
  return {
    put: (key, contents) => disk.put(key, contents),
    getStream: (key) => disk.getStream(key),
    getBytes: (key) => disk.getBytes(key),
    delete: (key) => disk.delete(key),
    exists: (key) => disk.exists(key),
    driver: disk.driver,
    async putStream(key, contents) {
      if (isLocal(disk)) return disk.putStream(key, contents);
      // Synchronous, so the source is piped in the same tick: a source that errors before a handler is attached
      // would be an unhandled 'error' event and end the process.
      const directory = mkdtempSync(path.join(tmpdir(), 'erp-put-'));
      const file = path.join(directory, 'body');
      try {
        await pipeline(contents, createWriteStream(file));
        await disk.putStream(key, createReadStream(file));
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  };
}
