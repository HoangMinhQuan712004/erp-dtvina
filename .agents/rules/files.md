# Uploading and downloading files

Read this before adding an endpoint that receives or sends a stored file, changing the routes of comment files, item
pictures or Excel files, changing upload limits, or putting the application behind a proxy that should send files
itself. Why it is built this way, with the numbers before and after, is in
[build-decisions.md](../../docs/design/build-decisions.md), "Tải lên và tải xuống tệp".

## The shared module

`server/shared/file-transfer.ts` holds both directions; the comment files (`server/routes/comment-files.ts`), the item
picture (`server/routes/item-image.ts`) and the Excel routes (`server/routes/excel.ts`) use it. A new file endpoint uses
it too: never `context.req.parseBody()` or `formData()` for a file (they hold the whole body, several times over, before
anything can refuse it), never Hono's `bodyLimit` on an upload (it buffers a body sent without `Content-Length`), and
never `Readable.toWeb(stream)` as a download body.

- `receiveUpload(context, { maxFileBytes, tooLarge, bodyTooLarge?, maxFields?, maxFieldBytes?, fileField? })` parses
  the multipart body as it arrives (`busboy`, a server dependency) and writes the one file part to a temporary file in
  `os.tmpdir()` (`TMPDIR`). It returns a disk-backed `File` (`fs.openAsBlob`), the text fields and `dispose()`; call
  `dispose()` in a `finally`. 415 `UNSUPPORTED_MEDIA_TYPE` when not multipart; 413 from the declared `Content-Length`
  before a byte is read (`bodyTooLarge`, default `BODY_TOO_LARGE`, domain `file`); 413 `tooLarge()` as soon as the
  file passes the limit while streaming; 400 `INVALID_MULTIPART` for a broken body. The envelope may add 64 KiB
  (`MULTIPART_OVERHEAD`). File names are read as UTF-8.
- Authorize before calling it: the route's own check runs first, so an unauthorized caller gets 401/403 whatever it
  declares, and nothing is written to disk for it. The comment file upload checks that the caller views the record (404
  otherwise) in a middleware before the handler; the Excel import checks the type's `import` in the handler before
  reading.
- `sendStoredFile(context, file, disk)` answers a file the route has already authorized: `ETag` (strong, from
  `file.version`), `Last-Modified`, `Cache-Control: private, no-cache`, `Accept-Ranges: bytes`, `nosniff`,
  `Content-Disposition: attachment` with an ASCII fallback and the UTF-8 name (`attachmentDisposition`), plus
  `file.headers`. A matching `If-None-Match` (or `If-Modified-Since` without it) is 304; one `Range` is 206 through the
  Drive's ranged read (`getStream(key, { range })`), past the end 416, a stale `If-Range` or several ranges the whole
  file. The body is pulled chunk by chunk as the socket drains.
- `version` must change whenever the bytes do. A comment file or item picture uses its id (stored files are never
  rewritten; a new upload is a new row), a small picture the id with a suffix; an Excel task file uses a hash of key,
  length and modification time.
- Check the stored object exists before calling it (`CommentFileService.open` does): once headers are sent a
  missing file can no longer become a 404.

## Limits

- Comment files, item pictures and Excel imports use the destination disk's `drive.disks.<name>.maxFileSizeMb` (default
  20 MiB); a video of a comment (mp4, mov, webm, only there) may be 100 MB (`MAX_VIDEO_BYTES`), checked by its first
  bytes. A comment takes ten files. Comment files answer 413 `FILE_TOO_LARGE` (domain `file`, `metadata.maxFileSizeMb`);
  an Excel import answers 413 `FILE_TOO_LARGE` (domain `excel`, `metadata.maxMb`), for the declared length and for the
  streamed file alike.
- Raising the limit costs disk, not memory: an upload holds about one chunk in memory whatever its size. An Excel
  import still reads its workbook whole for the reader, so its memory grows with the file.
- The proxy in front must allow the same body size plus the envelope (Caddy has no limit unless `request_body` sets
  one), and the Node server's request timeout is 10 minutes: at 1 Mbit/s that is about 70 MiB. If `api.bodyLimit` is
  ever set in `config.yml`, keep it above the largest upload: it applies to every `/api` request and is Hono's
  buffering `bodyLimit`.

## Production: let the proxy send the files

With nothing configured, Node streams every download (Range and 304 included). A proxy can take the sending over, for
files on a local (`fs`) disk only: it tells the application it can (`X-Sendfile-Type: X-Accel-Redirect` on the proxied
request) and the application allows it (`FILE_ACCEL_REDIRECT=1` in its environment). Both are needed, so a proxy
configured alone or an application configured alone keeps Node streaming. The application then checks access as always
and answers an empty 200 with `X-Accel-Redirect: /<disk>/<key>` and the headers above; the proxy serves
`<disk root>/<key>` with its own Range, ETag and 304 handling. A refused request (401/403/404) never carries the header.

For Caddy (the proxy on this machine; checked with a throwaway Caddy 2.11 instance), the site block becomes:

```caddyfile
erpc.example.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:13100 {
		# Overrides whatever a client sent in this header.
		header_up X-Sendfile-Type X-Accel-Redirect
		@accel header X-Accel-Redirect /local/*
		handle_response @accel {
			# The `local` disk's location (the application's storage directory), readable by the caddy user.
			root * /srv/erp2/storage
			rewrite * {rp.header.X-Accel-Redirect}
			uri strip_prefix /local
			header {
				Content-Disposition {rp.header.Content-Disposition}
				Content-Security-Policy {rp.header.Content-Security-Policy}
				Content-Type {rp.header.Content-Type}
				Cache-Control {rp.header.Cache-Control}
				X-Content-Type-Options nosniff
			}
			file_server
		}
	}
}
```

The root must be readable by the proxy's user; a storage directory under `/root` is not. The internal path is reachable
only inside `handle_response`, never from a client URL. `encode` compresses text files but not ranged answers. For an
S3 disk there is no hand-off; Node streams it.

**This machine (since 2026-11-22):** the hand-off is on. `config.yml` sets `drive.disks.local.location: /srv/erp2/files`
(only stored files; the database, logs and jobs stay in `storage/` under `/root`, which the `caddy` user cannot read),
`.env.local` sets `FILE_ACCEL_REDIRECT=1`, and `/etc/caddy/sites/erpc.superbai.io.caddy` has the block above with
`root * /srv/erp2/files`. The previous site file is kept in `storage/backups/erpc.superbai.io.caddy.before-accel`.
Never point the `local` disk back at the whole storage directory while Caddy reads it.

## Submission keys

`POST /documents/:type/records/:id/commentFiles` requires an `Idempotency-Key`; the route checks the key's form and
retry window before it reads the body, and the stored row commits with the receipt. The file waits without a comment
until the one that sends it takes it (`fileIds`); one never sent is removed after 24 hours by the hourly
`erp2.comment-files-clear` job. The item picture's upload takes a key too. The request digest is the file's name, size,
type and the SHA-256 of its bytes, which `receiveUpload` computes while it writes the temporary file
(`ReceivedUpload.sha256`): the same name and size with other bytes under the key is 409 `OPERATION_CONFLICT`. `DELETE`
of a waiting file is left out (a second delete finds nothing). A client keeps one controller per file (`useSubmissions`,
`client/hooks/use-submissions.ts`), so dropping the same file again after a lost answer retries under its key and
another file is not held back. The receipt helper and its rules are in `server/shared/operation-receipt.ts` and
[architecture.md](architecture.md), section 5. Tests: `tests/server/submission-receipts.test.ts`.

## Upload time on a host that is not on UTC (2026-12-01)

The File Repository wrote `createdAt`/`updatedAt` of a `datetime` column as the UTC clock (`now.slice(0, -1)`), but the database layer reads, writes and renders a `datetime` as the host's local clock (`renderTemporal` in `@nocobase/db`), so a fresh upload read back 7 hours old on UTC+7 while a copy made through the query builder was right. `patches/@nocobase__app-plugin-file@1.0.0-beta.37.patch` (re-made 2026-12-08 for beta.37, which still writes `now.slice(0, -1)`) (marked `ERP patch`) writes the local clock. Rows uploaded before the patch stay 7 hours early. `tests/server/record-attachments.test.ts` checks the time of an upload against the clock. Only the item picture goes through the File Repository's `uploadOne`; comment files write their own rows.

## The `s3` disk and RustFS (2026-12-03)

The Docker setup stores every file in an S3-compatible object store, RustFS (service `storage`, bucket `erp-files`), not on the container's disk. `server/config/drive.ts` declares two disks: `local` (development, `fs`) and `s3`. `DRIVE_DEFAULT=s3` makes `s3` the default; the `s3` disk is configured by `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` and `S3_SUPPORTS_ACL`; for RustFS that is `http://storage:9000`, `us-east-1`, path style `true`, ACL `false`. With `S3_BUCKET` empty the disk is inactive and development stays on `local`.

- Every file path in the application goes through the Drive (`driveManagerToken`): comment files (`server/record-page/comment-files.ts`), item pictures (`server/documents/attachments.ts`), Excel tasks (`server/excel/service.ts`), print runs and templates (`server/print`), the auto-email reports (`server/accounting`). None reads a path on the disk; `sendStoredFile` streams from `getStream`, with `Range` and `304` served by the application. `FILE_ACCEL_REDIRECT` applies to `fs` disks only; with `s3` Node always sends the file (this section's Caddy hand-off does not apply).
- A file written to one disk is read from that disk: `recordAttachments` rows (comment files and item pictures) keep the disk name, while Excel tasks and print runs resolve the **default** disk. New ones are written to the default disk too (`diskName` of both services, set from `drive.default`). Switching `DRIVE_DEFAULT` on an environment that already has Excel or print files strands those files; migrate the objects first.
- A temporary copy of an upload and of a print is written under `/app/storage` (the `app-storage` volume) and removed afterwards.
- Tests: `tests/server/drive-s3-env.test.ts` (the variables fill the disk); the file flows on a real RustFS are in `scripts/deploy/smoke.mjs`.
