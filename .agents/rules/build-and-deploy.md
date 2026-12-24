# Building and deploying this application

Read this before changing the build, packing a deployment archive, building or editing the Docker image, setting `CDN_BASE_URL`, or building for another platform. The deployment process itself is in the [deployment Skill](../skills/nocobase-deployment/SKILL.md), and dependency placement and the build failure table are in [where to declare a dependency](../skills/nocobase-app-development/references/dependencies.md).

## Client typechecking

Keep `types: ["node"]` in the client `tsconfig.json`. Shared contracts from database and lifecycle packages resolve to their TypeScript sources in a workspace and require Node.js declarations during typechecking. Declare that requirement explicitly instead of relying on unrelated plugin imports to load the declarations; type-only imports still disappear from the browser bundle.

## CDN assets at build time

`CDN_BASE_URL` sets Vite's `base` only during a production build: `CDN_BASE_URL=https://cdn.example.com/my-app/v1/ pnpm build`. Use a full HTTPS URL ending in `/`; unset, empty or whitespace-only values keep the default `./`. `pnpm build` reads it from the process environment, then `.env.local`, then `.env`; development ignores it and continues using `APP_BASE_PATH`. It is a build parameter, absent from `config variables` and `dist/variables.json`, with no `config.yml` setting. Changing it requires rebuilding.

Upload the static files from `dist/client/` to that CDN prefix with their directory structure preserved, and enable CORS for the application's origin. Keep `index.html` and the complete client tree on the application server so it can inject runtime configuration into HTML and serve files still addressed there. Use `resolveAssetUrl('/assets/logo.png')` from `@nocobase/app-client` for a file shipped as `dist/client/assets/logo.png`; template logos use this helper. It reads Vite's build-time `BASE_URL`, uses an absolute HTTP(S) CDN base when configured, and otherwise falls back to the runtime mount path. Keep API paths, page links and runtime-generated files on `resolveAppUrl`. Vite does not rewrite arbitrary URL strings. The README's CDN section describes deployment and Docker usage.

For a Docker source build, pass `--build-arg CDN_BASE_URL=https://cdn.example.com/my-app/v1/`. With `DIST=prebuilt`, set `CDN_BASE_URL` when building `dist/` beforehand. Neither a prebuilt image's build argument nor `docker run -e CDN_BASE_URL=...` can change compiled asset URLs.

## Cache of the unhashed public assets

A build serves `dist/client/assets/` through `registerSpaRoutes`, which marks every file there `immutable` for a year.
The files copied from `public/assets/` keep their names (favicons, logos, the web push icons, `manifest.json`), so
`server/spa/public-asset-cache.ts`, registered in `server/app.ts`, turns that header into one day for exactly those
files (perf-client.md S1); hashed chunks keep their year. Add a file to `public/assets/` and add its name to
`PUBLIC_ASSET_FILES` there: `tests/server/public-asset-cache.test.ts` fails until both match. With `CDN_BASE_URL` the
CDN serves these files and its own cache rules apply instead.

## Packing the build for a deployment

`pnpm build --tar` writes `storage/exports/dist.tar.gz` after the build. The archive holds `dist/` as a directory next to `config.example.yml`, with the `Dockerfile` and `Dockerfile.dockerignore`, so extracting it produces exactly those paths rather than scattering `server/` and `node_modules/` into whatever directory you unpacked in, and a server can build the image from it alone with `docker build --build-arg DIST=prebuilt .`.

`config.example.yml` travels with it because a deployment has to write a `config.yml` before it can start — `pnpm nocobase config init`, run inside `dist/`, does that from the example, in place, and `pnpm nocobase config check` there verifies it, database connection included, before the first start — and the example is the only statement of what may go in it. Directories of executable shims are left out: a `.bin` entry points at a path on the machine that installed it, and a dangling one makes `pnpm install` in the extracted tree report a corrupt store rather than repair it.

Without `--tar` no archive is produced, which is what you want when the build is only going to be run locally.

## Building a Docker image

`Dockerfile` and `Dockerfile.dockerignore` build this application from its sources: a build stage runs `pnpm install --frozen-lockfile` and `pnpm build`, and a `node:24-bookworm-slim` runtime stage receives `dist/` and `config.example.yml` only. The runtime has no pnpm, so it runs the two `dist/package.json` scripts directly: `start` is `node ./server/standalone.js`, which the image starts as `node dist/server/standalone.js`, and `nocobase` is `node ./cli/index.js`, run as `node dist/cli/index.js <topic> <command>`. The deployment root is `/app`, so configuration is `/app/config.yml` and storage is `/app/storage`, both mounted at runtime.

The client is not tied to a mount path, so `APP_BASE_PATH` is a runtime variable, `/main` in the image unless the container is started with `-e APP_BASE_PATH=<path>`; the health check probes the same path. The build stage runs on `$BUILDPLATFORM` and passes `--target linux-$TARGETARCH`, so a multi-platform build does not compile under emulation; do not move the build stage to the target platform or switch the runtime to Alpine, which would need the musl target. Keep `Dockerfile.dockerignore` beside the Dockerfile: BuildKit reads it only there, and without it `config.yml`, `.env`, and `storage/` enter the build context.

`--build-arg DIST=prebuilt` skips the build stage and packages the `dist/` in the context instead, selected through `FROM dist-${DIST}` so BuildKit never runs the stage it does not use. That stage refuses a `dist/` whose `nocobase.buildTarget` is not linux, glibc, the target architecture and the image's Node major, and one from an `@nocobase/app-cli` that does not record `nocobase.relocatable`, whose client is tied to the path it was built for. The ignore file re-includes `dist/` last and whole, so dependency directories inside it named like excluded paths (`langchain/storage`) survive, and then excludes `dist/.env`, which can carry `DB_PASSWORD` from local `.env` files. Keep those rules in that order.

## Building for another platform

`pnpm build --help` (or `-h`) lists build options and exits without loading build dependencies, running hooks, or modifying `dist/`. Every successful build records `nocobase.buildTarget` in `dist/package.json`, including builds with no native modules: `platform`, `arch`, `libc`, `nodeMajor`, and `nodeAbi`. Use `libc` only for Linux; its value on other platforms is a compatibility placeholder. Deployment checks should compare these fields with the host runtime and also respect `engines.node`. With `--target current` (the default), the Node version and ABI come from the running process; an explicit platform target defaults to Node 24 unless `--node-version` is supplied.

`pnpm build` targets the machine it runs on, so `pnpm build && pnpm start` works. A deployment build says where it is going: `--target linux-x64`, `--target linux-arm64`, `--target linux-x64-musl`, plus `--node-version` when the server's Node major differs. Every build prints the platform it produced and records it in `dist/package.json` under `nocobase.buildTarget`.

A `.node` binary must match the target platform, architecture, and C library; addons using the Node ABI must also match its version. `better-sqlite3` 13 uses N-API and bundles its platform binaries, so cross-platform builds retain the target's binary, including the separate `linuxmusl` build for Alpine. `pg`, `mysql2`, and `tedious` are plain JavaScript, so an application using only those is portable as built.

## Runtime modules

The client build writes `dist/client/runtime-modules/` (shims of the shared modules, the theme and declarations), and `server/app.ts` registers `RuntimeModulesProvider`, which compiles front-end code plugins hold as data, such as approval node pages, against that build with esbuild and Tailwind. Keep both: without them such a plugin reports that the application was built without runtime modules. The compiler's native packages (`esbuild`, `@tailwindcss/oxide`) are retargeted like any other, and its cache lives in the system temporary directory, so a deployment needs no extra writable directory.

## Compiled migration and seed manifests

The application build generates `.manifest.json` in each compiled migrations and seeds directory after server compilation, path rewriting, and `afterServerBuild` hooks. Keep the manifest generator in the build when customizing it. Plugins generate their own manifests when built; an application must not regenerate manifests for installed dependencies.

TypeScript and compiled JavaScript use the same source checksum for migration history, while the loader separately verifies emitted JavaScript. Marked JavaScript requires its manifest. For a database with old raw JavaScript checksums, first run the compiled representation with matching original output; verified legacy hashes are converted under the task lock. Unreproducible old output remains an error. Never edit historical migrations, and never edit the history table by hand, to resolve an upgrade failure; `pnpm nocobase db repair` is the supported way to realign a checksum you can account for, and `pnpm nocobase db redo` the way to re-run a migration whose branch is still unmerged.

## Files behind the proxy

Downloads stream from Node unless the proxy takes them over (`FILE_ACCEL_REDIRECT=1` plus the proxy's
`X-Sendfile-Type: X-Accel-Redirect`); the Caddy block, the storage permissions and the body limits are in
[files.md](files.md).

## Notifications to many people

Without `notification.jobs`, every Inbox item, email and web push of a process goes out one at a time. A deployment
that notifies large groups declares a `notifications` jobs backend with `concurrency: 8` on its default adapter and
selects it with `notification.jobs: notifications` (`config.example.yml` shows both); the server must reach the push
services (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com`, `*.notify.windows.com`) over
HTTPS. See [notifications.md](notifications.md).

## LibreOffice and fonts for printing

"In theo mẫu" ([print.md](print.md)) needs three things on every server that prints, in the image and on a bare host:
LibreOffice Writer (`.docx` to PDF; the dev machine has 7.3.7), LibreOffice Calc (`.xlsx` to PDF; the dev machine has it since 2026-11-30), `poppler-utils` (`pdfunite` joins several PDFs) and fonts
with Vietnamese diacritics (`fonts-liberation` stands in for Times New Roman and Arial). The `Dockerfile` installs them in
the runtime stage with `--no-install-recommends`, about 300 MB. Without them a PDF print fails with `CONVERTER_MISSING`
and the person can still download Word or Excel. Check with `soffice --version`, `pdfunite -v` and
`fc-list | grep -i liberation`. The convert timeout is `PRINT_CONVERT_TIMEOUT_MS` (default 60000).

## The runner and command-line tarballs (2026-12-08)

The build packs two universal tarballs into `dist/runners` (`cli/plugins.ts`, `afterServerBuild`): the `erp2` command line and `nocobase-runner`. They carry no Node.js, so they add 15.7 MB (CLI 3.8, runner 11.9) to `dist/` and therefore to the image, and the app serves them at `/api/agents/dist/...` from `agents.dist.dir` (`server/config/agents.ts`). The pack step runs `npm install` for each product, so `pnpm build` and `scripts/deploy/build-image.sh` need the npm registry. `Dockerfile.dockerignore` keeps `dist/` whole, so nothing else changes in the image. Image size before 1.56 GB; after: see `.agents/rules/agents.md`, "Runner". Details: [agents.md](agents.md).

## Server start log

`pnpm dev` owns the ready banner and public URL; `APP_SERVER_START_LOG=false` suppresses the underlying listener announcement through the `env` of `server/config/server.ts`. Keep that mapping when editing deployment environment settings. Request starts, request headers and config diagnostics use DEBUG; the normal INFO output contains completion summaries. See the shared application development Skill for hosted logging and upgrade limits.

## One image, many environments (Docker, since 2026-12-03)

Every environment (staging, production, later others) and every role (the application now, a `worker` later) runs the **same image**, `superbai/erp:<git-sha>`, and differs only in the configuration loaded when it starts. PostgreSQL 17, Redis 7 and RustFS (S3-compatible object storage, pinned `rustfs/rustfs:1.0.7`, Docker Hub, 2026-11-26) are the official images, also told apart only by configuration. The application reaches each service by an address in its configuration (`DB_HOST`, `REDIS_URL`, `S3_ENDPOINT`), so moving a service to another VPS changes an address, never the image. Never bake a value into the image: `CDN_BASE_URL` is read at build time and therefore is not used. Names follow product, environment and role, not the repository folder: image `superbai/erp`, Compose projects `erp-staging` and `erp-production`, services `app`, `db`, `redis`, `storage`, database and user `erp`, Redis namespace `erp-<env>`, bucket `erp-files`.

Files: `deploy/compose.yml` (all environments), `deploy/env.example` and `deploy/config.example.yml` (what an environment's `.env` and `config.yml` hold), `scripts/deploy/` (`build-image.sh`, `new-env.sh`, `smoke.mjs`). The real `.env` (every secret and address), `config.yml` and `admin.txt` of an environment live in `/srv/erp/<env>/`, mode 600, outside git; nothing under `/srv/erp/` is ever committed. The image contains no `config.yml`, `.env`, `storage/` or database (`build-image.sh` checks).

### Environment variables by service

Listed by `pnpm nocobase config env`; the ones the Docker setup sets:

| Service | Variable | Meaning |
| --- | --- | --- |
| app | `APP_BASE_PATH`, `APP_PUBLIC_ORIGIN`, `APP_SERVER_HOST/PORT` | Path served under (`/main`), public origin, listen address (the image sets 0.0.0.0:13000) |
| app | `SECRETS_KEYS` (secret) | Master keys, `1:<hex>`; losing them loses stored credentials |
| app | `WEB_PUSH_PRIVATE_KEY` (secret), `WEB_PUSH_CONTACT` | VAPID key and contact |
| app | `INITIAL_ADMIN_USERNAME/EMAIL/PASSWORD` | First administrator, read on the first start only |
| app | `MAILERS_SYSTEM_*` | The mail sender (SMTP host, port, secure, user, password, from) |
| app | `OTEL_COLLECTOR_ENDPOINT` | Traces and metrics to SigNoz; telemetry is **off** while unset |
| db (PostgreSQL) | `DB_DIALECT=postgres`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` (secret) | The main connection; the service takes `POSTGRES_DB/USER/PASSWORD` |
| redis | `REDIS_URL` (secret) | `redis://:password@host:port/db`, used by every jobs, queue, realtime and concurrency backend that declares no `connection` ([redis-plugins.md](redis-plugins.md)); the service takes `REDIS_PASSWORD` |
| storage (RustFS) | `DRIVE_DEFAULT=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (secret), `S3_FORCE_PATH_STYLE`, `S3_SUPPORTS_ACL` | The `s3` disk ([files.md](files.md)); the service takes the key pair as `RUSTFS_ACCESS_KEY/SECRET_KEY` |

Sizing knobs (`APP_MEM_LIMIT`, `APP_HEAP_MB`, `DB_MEM_LIMIT`, `PG_*`, `REDIS_MAXMEMORY`, `STORAGE_MEM_LIMIT`) are in `deploy/env.example`.

### Runbook on this machine

All commands from `/root/jobs/erp2`; `ENV=staging` (or `production`).

- **Build an image** from committed code, never from the working directory (other sessions leave unfinished edits there): `flock /tmp/erp2-heavy.lock scripts/deploy/build-image.sh [commit]`. It adds a worktree at `/root/jobs/erp-build` (detached at the commit), runs `pnpm install --frozen-lockfile` and `pnpm build --target linux-x64 --node-version 24` there, then `docker build --platform linux/amd64 --build-arg DIST=prebuilt -t superbai/erp:<sha> .` and checks the image carries no configuration. `DIST=prebuilt` is used because the machine has 8 GB of RAM and a source build inside Docker would build twice.
- **New environment:** `scripts/deploy/new-env.sh <env> <port>` writes `/srv/erp/<env>/` with fresh passwords and keys (the mail sender is copied from the development checkout). The first administrator's password is in `/srv/erp/<env>/admin.txt`. Ports: staging `13400`, production `13300`, both bound to `127.0.0.1`.
- **Start or update:** set `ERP_TAG=<sha>` in `/srv/erp/$ENV/.env`, then `docker compose -p erp-$ENV -f deploy/compose.yml --env-file /srv/erp/$ENV/.env up -d`. Migrations and seeds run when the application starts; with one replica the site is down for about 30 to 60 seconds while the old container stops and the new one starts. The first start on an empty database takes the longest (see "Measured" below).
- **Roll back:** set `ERP_TAG` to the previous sha and `up -d` again. A migration that already ran is not undone: roll back only to an image whose code understands the current schema, or restore the data.
- **Logs:** `docker compose -p erp-$ENV -f deploy/compose.yml --env-file /srv/erp/$ENV/.env logs -f app` (JSON lines; `request` log files are in the `app-storage` volume at `/app/storage/logs`).
- **Bucket:** the one-shot service `storage-init` creates `erp-files` on every `up`; by hand: `curl -X PUT --aws-sigv4 "aws:amz:us-east-1:s3" --user "$S3_ACCESS_KEY_ID:$S3_SECRET_ACCESS_KEY" http://storage:9000/erp-files` from inside the network.
- **Stop without losing data:** `docker compose -p erp-$ENV ... stop` (volumes stay). `down -v` deletes the data; never run it on production.
- **No backups yet** (owner's decision, 2026-12-03): the `db-data`, `redis-data` and `storage-data` volumes are the only copy.

### Client address behind the proxy (2026-12-03)

Browser, then Caddy on the host, then the published port `127.0.0.1:<APP_PORT>`, then the container. Through that port the
application's socket peer is always the compose network's gateway (first address of `NET_SUBNET`), the same for every
person. Three places count "per client":

- **Better Auth's limiter** (sign-in 3 per 10 s, everything else 100 per 10 s, per address and path; on in production
  only) reads the address from `X-Forwarded-For` (`getIP`, not the socket). Caddy sets it to the real address, so
  this limit already counts each person alone. A request with **no** header (a script on the host calling the port
  directly, as Playwright did) or a chain of several addresses with no trusted proxy falls into one shared
  `no-trusted-ip` bucket per path: that was the 429 wave of the first staging Playwright run.
- **The password-reset limit** (3 per minute) of `@nocobase/app-plugin-authentication` uses the socket peer and believes
  a forwarded header only through `auth.advanced.ipAddress.trustedProxies`. Without it the whole company shared one
  reset bucket.
- **`api.rateLimit`** (off unless `config.yml` sets it) counts `getClientAddress` = the socket peer, with no trusted
  proxy setting. Behind Caddy it would count everyone as the gateway. Leave it off until the framework can read a
  forwarded address; Better Auth's limiter protects sign-in.

`AUTH_TRUSTED_PROXIES` (`.env`, comma-separated addresses or CIDR ranges, mapped to `auth.advanced.ipAddress.trustedProxies`
in `server/config/auth.ts`) lists the proxies whose `X-Forwarded-For` is believed; empty trusts nobody. Set it to
`NET_SUBNET`, which compose pins (`deploy/compose.yml`) so the range cannot change under it. A new environment gets a
free `10.77.N.0/24` from `new-env.sh`, and measured on staging 2026-12-03: a connection through `127.0.0.1:13400` shows in the container as `172.21.0.1`; for an existing one add both lines to its `.env` (staging: `172.21.0.0/16`, the
range it already used) and recreate the app. Never list a range a client can send from. Test:
`tests/server/auth-client-address.test.ts`.

### Measured (staging on this VPS, 2026-12-03, image 1.4 GB)

- First start on an empty PostgreSQL 17: about 83 s to healthy (248 tables, 140 migrations, 6 seeds). An upgrade start with one new migration: about 15 s. The only PostgreSQL-specific failure found was `accounts.code` as `varchar(100)` (the chart load failed); migration `202612030200_accounts_code_length` widens it to 400. Other PostgreSQL-only limits (varchar lengths) may exist in rarely used paths.
- Memory at idle: app about 270 to 310 MiB, db 62 to 98 MiB, redis 8 MiB, storage (RustFS) 40 to 58 MiB. During PDF printing plus an Excel export the app peaked at about 460 MiB (limit 1200 MiB).
- `docker compose restart` of the whole stack and of `app` alone: Redis keys (schedules, pending jobs), invoices, numbering and stored objects all survived; the smoke test passed 9/9 afterwards.
- The image carries `python3-uno` (since `c9363b65`), so the print warm converter runs: after an app restart the first PDF print of an invoice takes about 2.5 s (it starts LibreOffice), the next ones 0.17 to 0.25 s. Without the package every print starts LibreOffice cold; printing still works through the command line.
- **Print warm start (production)**: when `NODE_ENV=production` the print provider starts LibreOffice as the application starts and the converter never stops it for idleness (about 100 MB per application process; a recycle after 300 conversions or a failure starts a new one at once or on the next print). `PRINT_WARM_ALWAYS=0` (`.env`) goes back to starting on the first need and stopping after `PRINT_WARM_IDLE_MINUTES` (default 10); `PRINT_WARM_CONVERTER=0` disables the warm converter altogether; `PRINT_WARM_ALWAYS=1` keeps it warm outside production. Each process has its own pipe and profile (named by pid), so two processes never share a LibreOffice; the Python bridge ends LibreOffice when its stdin closes, so it dies with the application (tests: `tests/server/print-warm-converter.test.ts`). **Stopping (fixed 2026-12-04):** the detached children and the bridge's pipes once held Node's event loop open, so after the application stopped `node start.mjs` never exited, its own `exit` hook (which kills the children) never ran, and `stop`/`restart` waited for SIGKILL while `oosplash` and `python3` stayed behind. `PrintProvider.shutdown` now stops the renderer, the children are `unref`'d (the start keeps its own timer), and the exit hook ends the live instance synchronously (microtasks do not run in an `exit` hook). `docker compose stop app` takes about 1 s. Test: `tests/server/print-warm-shutdown.test.ts`.
- Production under PM2 (`ecosystem.config.js`) no longer exports telemetry unless `OTEL_COLLECTOR_ENDPOINT` is set in its environment.

### The daily environment is `erp-staging` (since 2026-12-04)

The owner uses the application every day from `https://erpc.superbai.io/main`, which Caddy now sends to the Docker environment `erp-staging` (`127.0.0.1:13400`); it stands in for production until the first customer, which will get `erp-production` (`new-env.sh production 13300`, same steps). Data in it may be added, changed and deleted freely. The development server (`pnpm dev`, SQLite, port 13100) still runs for development only; nothing reads it for daily work.

- **Put a change on it** (measured 2026-12-04): commit, then `flock /tmp/erp2-heavy.lock scripts/deploy/build-image.sh [commit]` (7 to 12 minutes: `pnpm install`, `pnpm build`, `docker build`; the longer figure included waiting for the heavy lock), set `ERP_TAG=<sha>` in `/srv/erp/staging/.env`, then `docker compose -p erp-staging -f deploy/compose.yml --env-file /srv/erp/staging/.env up -d`. Migrations and seeds run as the application starts; the site is down about 15 s for an upgrade start (14 s to healthy measured). The running tag is the `ERP_TAG` line of that `.env` (`docker ps` shows it too). Roll back by setting the previous tag.
- **Copy the development data in** (`scripts/deploy/copy-dev-data.sh staging`, 2026-12-04): stop `app` first (`compose ... stop app`); the first time run `copy-dev-data.sh staging --adopt-keys` (the environment takes the development server's master key and web-push key, so encrypted values open and browsers already subscribed keep receiving pushes). The script reads `storage/database.sqlite` read-only in one snapshot, EMPTIES each target table and refills it (types converted: boolean, json, time; dimension columns the rows need are added as `addDimensionColumns` does; sequences reset), uploads `/srv/erp2/files` to the bucket under the same keys, and then checks row counts of every table, the ledger (debit, credit, row count per account), the password hashes and that every file key a row names is in the bucket. A value longer than its `varchar(n)` aborts before anything is written (SQLite does not enforce lengths; migration `202612040200_audit_object_id_length` came from that). `--summary <file>` writes the result as JSON. Measured: 49 s for 248 tables, 133 MB of SQLite and 412 files. Sign in to the copied data with the development accounts (`scripts/deploy/smoke.mjs` reads `SMOKE_USERNAME` and `SMOKE_PASSWORD` for that, because `admin.txt`'s administrator no longer exists).
- **Left out of the copy, and why:** `__nocobase_*` (the target keeps the history of the migrations its image ran), `session`, `verification`, `device_code` (sessions and one-time codes of the old server; everyone signs in again), `mutation_receipts`, `submission_queues`, `schedule_sync_locks`, `erp_cache_stamps`, `foundation_snapshots`, `mail_sync_runs`, `mail_push_pending` (transient state of the old process), and the Mail plugin's tables when they are empty (the plugin is not registered in the Docker build). Redis (jobs, schedules, realtime) is not copied: the schedules are registered again as the application starts.
- **Switch Caddy / switch back:** the site file is `/etc/caddy/sites/erpc.superbai.io.caddy` (`reverse_proxy 127.0.0.1:13400` with `transport http { keepalive 4s }`, and `encode`. Keep the keepalive below Node's 5 s `keepAliveTimeout`: with Caddy's default of 2 min it reused sockets Node had just closed and answered sporadic 502s (`EOF`, seen 12-12). Every customer proxy needs the same. No Vite WebSocket, no X-Accel-Redirect: files are in the object store and Node streams them). The development site file is kept at `/etc/caddy/erpc.superbai.io.caddy.dev-backup`. To go back to the development server: `cp /etc/caddy/erpc.superbai.io.caddy.dev-backup /etc/caddy/sites/erpc.superbai.io.caddy && caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy` (never restart Caddy: it serves other sites). The dev site needs `pnpm dev` running. **Do not do this on an address the internet can reach:** `pnpm dev` hands out the source code of the project to anyone (`/main/server/...`, `?raw`), and until 2026-12-22 it also handed out `config.yml`, the SQLite database and files with passwords. `NEVER_SERVED` in `vite.config.ts` now refuses those (`tests/project/dev-served-files.test.ts`); the source stays readable, so a public address always gets a build (`pnpm build`, then `pnpm start`). One exception by the owner's order (2026-12-24): while the project application at qt.superbai.io is still being developed it runs `pnpm dev` behind Caddy, so a fix goes live with a merge and a pull. `/root/.local/erp2-ops/qt-che-do` holds `dev` or `dung` (the build); go back to `dung` before a customer works on it.
- **Playwright against it:** `APP_URL=https://erpc.superbai.io/main` works, but every test of one run signs in from this machine's one address, so the sign-in limit (3 per 10 s per address, on in production) answers 429 within seconds. Run `node scripts/deploy/spread-addresses-proxy.mjs 13500 13400` and point `APP_URL` at `http://127.0.0.1:13500/main`: it gives each sign-in request an address of its own, as the separate people the tests stand for would have, and sends the public origin; the application's limiter stays on. Run the batches under the heavy lock, one browser at a time (`tests/playwright/` is 64 files; 6 files take 5 to 18 minutes). **Fixture pages (2026-12-04):** `tests/fixtures/*.html` (control-shape, dialog-footer, touch-focus, permission-alignment, org-chart) are Vite pages that mount the real client code; a build does not carry them. Serve them from a Vite dev server pointed at the environment and give the tests its address in `FIXTURE_URL` (`APP_URL` stays the environment, for sign-in): `APP_BASE_PATH=/main PROXY_TARGET_URL=http://127.0.0.1:13500/main APP_VITE_DEV_PORT=5191 pnpm exec vite --port 5191 --strictPort --host 127.0.0.1`, then `APP_URL=http://127.0.0.1:13500/main FIXTURE_URL=http://127.0.0.1:5191/main pnpm exec playwright test <the five files>`. Without `FIXTURE_URL` they use `APP_URL`, as before (the development server). Stop that Vite when done. A test that measures a box right after a menu or dialog opens waits for `document.getAnimations()` first: `zoom-in-95` scales the box (44px read as 42.3 and 43.1 on a slower machine, which was the "touch targets" red). Lesson from the first run: a test that reads right after the UI hid its save button (`accounting-a1-filters`, the order number) raced the save (194 ms on PostgreSQL); it now polls.
- **Before a switch, look for writes made on the other side** since the copy: `storage/logs/request.*.log` lines with a method other than GET/HEAD/OPTIONS and a status below 400 (a real person's writes, not test runs), and copy again if there are any.
- **Backups of `erp-staging`** (since 2026-12-04). `scripts/deploy/backup.sh staging` runs from root's cron at 02:30 every day (line labelled `# ERP-STAGING-BACKUP`, log `/srv/erp/staging/backups/backup.log`); it does not stop the application. Each run writes `/srv/erp/staging/backups/<YYYY-MM-DD_HHMMSS>/` (mode 700): `db.dump` (`pg_dump -Fc` taken with an exported snapshot, so the dump and the row counts in `summary.txt` describe the same instant while the app keeps writing), `files.tar` (every object of the bucket, read by `bucket-copy.mjs` in a throwaway container of the running app image: the AWS SDK is already there), `config/` (`.env`, `config.yml`, `admin.txt`: without `SECRETS_KEYS` encrypted values cannot be opened, so this folder is as secret as the database), `summary.txt` (rows of every table, ledger debit/credit/rows, bucket objects and bytes), `objects.txt` (sha256, bytes, key per object), `SHA256SUMS`. Kept: the 7 newest backups plus the newest of each of the 4 most recent weeks; older ones are deleted after a good run. Under 2 GB free it stops before writing; a failed run leaves nothing half written (work happens in `.partial-*`). Measured on the staging data (248 tables, 522 objects, 68 MB): one backup 72 MB (db.dump 6.6 MB, files.tar 66 MB), 8 to 13 s; the full set is at most about 11 x 72 MB. Rule of thumb for the disk: check `df` again when the bucket grows.
- **Restore**: `scripts/deploy/restore.sh staging <backup dir> --into <name>` is the test: a throwaway PostgreSQL and RustFS (`erp-restoretest-<name>-db`, `-storage`, own network, removed with their volumes at the end) receive the backup and are compared with `summary.txt` and `objects.txt` (every table's rows, the ledger, every object's sha256); it does not touch staging. Measured 2026-12-04: 27 to 29 s, all 248 tables, ledger (debit = credit = 17444526879, 14657 rows) and 522 objects equal. The real thing is `restore.sh staging <dir> --confirm-overwrite staging` and is refused while the `app` container runs: stop `app` first, restore, start `app`, then `node scripts/deploy/smoke.mjs staging`. It replaces the database content (`pg_restore --clean`) and puts the objects back (objects created after the backup stay); it does not copy `config/` back, put those files in `/srv/erp/staging/` by hand when the machine itself was lost. A new environment gets the same with `backup.sh <env>` and its own cron line.
- **Clean the test data** (`scripts/deploy/clean-test-data.mjs`, 2026-12-05). Run it on staging after every Playwright run or smoke run: `set -a; . /root/.config/erp2-e2e.env; set +a; unset APP_URL; node scripts/deploy/clean-test-data.mjs staging` is a dry run that lists what it would do, `--apply` does it (`--json <file>` writes the result, `--keep-ledger` below). Test data is a record with a text field starting `[e2e]` or `[smoke]`, or a document naming such a catalog record; nothing else is touched. It signs in with `E2E_EMAIL`/`E2E_PASSWORD` (or `SMOKE_USERNAME`/`SMOKE_PASSWORD`) and works through the HTTP API like a person: submitted documents are cancelled, then draft, returned and **cancelled** documents and catalog records are deleted (their attachments go with them), in passes until one removes nothing (a catalog record goes after the documents that name it). No SQL. A cancelled document is deleted like ERPNext does (`.agents/rules/accounting.md`, "Xoá chứng từ đã huỷ"). **Accounts Settings `deleteLinkedLedgerEntries`**: `--apply` turns it ON for the run so the test ledger rows leave with their documents, and puts the value it found back when the run ends (also on failure or Ctrl-C; the line `deleteLinkedLedgerEntries put back to …` confirms); `--keep-ledger` leaves it alone. It refuses to run while the ledger is immutable. Take `scripts/deploy/backup.sh staging` before the first big `--apply`. The smoke test recreates what it needs and still passes afterwards.
- **Not done yet: a copy off this machine.** All backups sit on the same disk as the volumes, so a lost disk or machine loses both. `backup.sh` has the hook: an optional `/srv/erp/staging/backup.conf` with `OFFSITE_COMMAND='...'` runs after a good backup with the backup directory as `$1` (a failure exits 3 and is logged; the local backup stays). Nothing is configured: it needs a target the owner chooses (a second VPS over `rsync`/`rclone`, or object storage elsewhere) and its credentials. Also: the Redis volume is not backed up (schedules register again when the app starts), and the disk is at 95 %.

### Not safe with more than one replica yet

One `app` container is the supported shape. Before a second replica or a separate `worker`, the items of [perf-multiprocess.md](../../docs/design/perf-multiprocess.md) are still to do, and none is done: D1 the caching, session and verification-code stores are in process memory (a session revoked on one replica still works on another; `caching.default: redis` needs the unwritten `@erp2/app-plugin-caching-redis`); D2 no test of two applications on one database; D3 `snowflake.workerId` is fixed at 0 in `config.yml`, so two replicas would mint equal ids; D4 no load balancing in front (Caddy still points at one port); D5 no process that only runs background jobs (every replica would also take jobs); D6 database pool sizes; D7 PgBouncer, not needed at this scale; D8 cache-invalidation messages between processes (denominators, notification settings, API key names); D9 two in-process rate counters (test notifications, browser errors) count per replica; D10 migrations run in every starting process (the migration lock covers the race, but the plan is one `db apply` first). Do not start a second `app` container for the same environment until D1, D3, D5 and D10 at least are done.

## Patched packages are pinned by `overrides` (2026-12-15)

The deployable `dist/` installs its dependencies without the application's lockfile; the build copies only `overrides` and `patchedDependencies` from `pnpm-workspace.yaml`. A patched package that the application does not depend on directly (such as `@nocobase/mailer`, pulled by the notification providers plugin) therefore floats to the newest release in the image, its patch no longer matches and is skipped (`allowUnusedPatches`), and the server fails at start. On 2026-12-15 `@nocobase/mailer` 1.0.0-beta.4 did exactly this (`MAIL_ATTACHMENTS_MAX_BYTES` missing). Every entry of `patchedDependencies` has a pin of the same version in `overrides`; add or bump both together, then `pnpm install --lockfile-only`.
