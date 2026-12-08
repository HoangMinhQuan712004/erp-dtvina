# AI assistant (agents plugin)

Read this before touching `@nocobase/app-plugin-agents` registration, its permissions, its Vietnamese copy or the ✦ button. Enabled 2026-12-08 (owner order, "bật và thiết lập giúp tôi"); plugin version 2.0.0-beta.26.

## What is on

- Registered in the three roots: `client/plugins.ts` (`agents()`), `server/plugins.ts` (`agents`), `cli/plugins.ts` (`agents`, adds `pnpm nocobase agents runner-token`). The plugin brings its own migrations (`pnpm nocobase db apply`), its settings pages (System settings › AI: Agent, Dịch vụ mô hình, Runner, Skill, Mức sử dụng), Personal settings › Agent, the panel beside the content and `/chat/:conversationId`. Do not copy the `agent-chat` block, and do not write Agent pages in the application.
- Registering is enough for the pages under System settings › AI. `settings-navigation.md` mentions `agents({ settingsRoutes: true })`, but that option does not exist in beta.26 (tsc rejects it).
- The layout renders `AppLayoutProviders` and, since this change, `AppAsideOutlet` beside `<main>` (a flex row around `<main>` in `client/layouts/app-layout.tsx`, marked "Application change"). Without the outlet the panel never shows.
- `server/config/agents.ts` is the template's (app id, served CLI). No `agents.*` block is needed in `config.yml`; model service keys are sealed with `secrets.keys`, which dev and staging both set.
- Business actions and subjects: none. The chat answers through the application's own model agent or through a runner agent (section "Runner" below).

## Who may do what

- The five settings items `agents.agents`, `agents.services`, `agents.runners`, `agents.skills`, `agents.prices` (each `read` or `manage`) and the business action `agents.agents/edit` appear in the role matrix automatically (the matrix lists every resource the authorization plugin offers). Only an unrestricted administrator holds them by default. Grant them to a named role on Vai trò › Quyền, never to `authenticated:*`, the `member` role or "Thành viên".
- `server/agents/access-provider.ts` binds `agentsAccessToken` with every level `none`. To let a role edit its own Skills later, change that binding to read the role's own permission; do not widen a shared role.
- The conversation panel, `/chat/...` and Personal › Agent need only a signed-in person; the API checks the owner or a share on every read.
- Who can chat: the permission **Dùng trợ lý AI** (`erp.assistant`, action `use`, section "Trợ lý AI" in Vai trò › Quyền, declared in `server/agents/access-provider.ts`). Runner agents are also limited by the agent's `chatRoles`, but the application's own model agent (`online`) has no per-role limit in the plugin, so the application puts the permission in front of it. To let a role chat: Vai trò › the role › Quyền › Trợ lý AI › Dùng trợ lý AI, then give the role to named people. Never to `authenticated:*`.
- The gate (`server/agents/chat-access.ts`, registered with `app.addHttpMiddleware` in `server/app.ts`): an HTTP middleware, not an API route, because the plugin mounts its router first and only middleware runs ahead of it. It matches only the plugin's writes that start or feed a chat (`POST /agents/conversations`, `POST …/:id/(messages|queue|resend|approval|switchAgent)`, `PATCH …/:id/config`, `PATCH /agents/chatPreferences`, `POST /agents/chatAttachments`): 401 signed out, 403 without the permission, root and holders pass. Reading, stopping or deleting one's own conversations is not gated. After a plugin upgrade, compare the plugin's chat routes with that list.
- ✦ (`client/agents/agent-header-action.tsx`, a `headerActionOverrides` entry on `agent`): shown when the person holds `erp.assistant` `use` or manages `agents.agents`, else hidden. The plugin itself shows ✦ to every signed-in person.
- The people directory (`conversation-sharing.ts`) is registered for sharing and names.

## Making the chat answer

An administrator opens System settings › AI › Dịch vụ mô hình, adds a service (provider, base URL, API key typed into a write-only field), fetches its models, and sets the default chat model. Until then the panel says what to do. Then give the role the permission "Dùng trợ lý AI". Keys are never kept in `config.yml` or in this repository.

## Tools of the native chat

`access-provider.ts` `boot()` registers `registerOnlineAgentGlobalScope({ tool: [] })`, so the application's own agent has no bash and no skill. Reason (docs/native-sandbox.md): bash is a virtual interpreter over an in-memory file system (no host files, programs or network), but the first bash call creates a short-lived credential and exposes the application's CLI to the model, acting as the signed-in person. Plain chat does not need it, and it would let a prompt drive the application as that person. Re-enable per agent only for a named business purpose, with the permissions that agent needs written down here.

## Bundle

Registering the plugin grew the main entry from 2,117,178 to 2,419,817 bytes (+~300 KB raw). Cause: the plugin's layout provider (`chat/provider.js`) imports the chat controller and `use-chat` (AI SDK, zod, react-query) statically, and the provider must mount for the header button and panel state. The panel itself is already a lazy chunk. Making the provider lazy needs a change inside the plugin (not allowed in `node_modules`), so it stays; re-measure after a plugin upgrade (`bundle-before/after` method: sum `dist/client/assets/index-*.js`).

## Vietnamese

`client/locales/agents-vi.ts` is the plugin's `vi-VN` with the owner's kept words applied (agent, runner, Skill, no plural; "mẫu" for model and "Phím API" corrected), registered as `overrides['@nocobase/app-plugin-agents']` in `vi-VN.ts`. It was generated by replacing words in the plugin's own file. After a plugin upgrade, regenerate the same way and compare keys. Hand-written entries in the generator (column "Thế mạnh", Runner page descriptions, price rule hint) replace the plugin's machine translation; `connect.*` and the Runner page words are rewritten there (2026-12-08).

## Adding business work later

Contribute through `agentsToken` from a provider in `server/agents/` (subjects, scopes, `actions.provide`, `agents.setDefaults`), keep browser parts in `client/agents/`, and name every action the plugin offers an agent in the role matrix. Do not build a second chat.

## Runner (since 2026-12-08, owner order "thế làm đi")

A runner is `nocobase-runner` on a machine of its own, signed in to Claude Code or Codex with the owner's account (no API key); the application sends it the chat turn and it drives the tool. Guide for the owner: `docs/guides/runner-vi.md`.

- **The application's command line is `erp2`** (`nocobase.cli` in `package.json`: `bin` `erp2`, `displayName` "ERP", `envPrefix` `ERP2`, `auth.clientId` `erp2-cli`). The skill forbids `nocobase` and `nocobase-runner`; the old `nocobase-app` was the template's. `server/config/agents.ts` takes `agents.cli.name` from that field, so run credentials land in `.erp2/run.json`. `erp2-cli` is also in `CLI_CLIENT_IDS` (`server/config/auth.ts`), or `erp2 login` would be refused.
- **Tarballs are built into the image.** `cli/plugins.ts` registers a local `defineCliPlugin` whose `afterServerBuild` hooks run `pnpm nocobase cli build --universal --skip-build --out dist/runners` for the CLI and the same with `--runner`. Universal means no Node.js bundled: the runner machine's Node.js 24 runs them (the install script checks it). `agents.dist.dir` is `dist/runners` (relative to the deployment root, `/app` in the image, so `/app/dist/runners`). Measured 2026-12-08: CLI 3.8 MB, runner 11.9 MB, 15.7 MB together. Never commit them (`dist/` is git-ignored). The hook needs the npm registry (`npm install` of each product's production dependencies), so a build with no network fails there. `agents.dist.npm` is not set: it is only used when `dir` has no version of a product.
- **Updating runners**: the runner a machine runs is the one the image carries, at the version `@nocobase/agent-runner` had at build time. Upgrading `@nocobase/app-plugin-agents` or `@nocobase/agent-runner` needs a new image; installed runners then update themselves between runs.
- **Where to add one**: System settings › AI › Runner › "Thêm runner" (scope personal by default; shared needs `agents.runners` manage; tools Claude Code and Codex by default; one-line install per macOS, Linux, Windows (WSL)). Registration tokens last 10 minutes and work once.
- **Who may chat with a runner agent**: the same gate as the native agent. Runner agents use the plugin's chat routes (`POST /agents/conversations`, `…/messages`, `switchAgent`…), all in `GATED` of `server/agents/chat-access.ts`. The plugin has no extension point that sets a default for an agent's `chatRoles` (it is null, every member, for every new agent; `agents.setDefaults` only gives instructions and business actions), so the gate "Dùng trợ lý AI" is the control: a person without it cannot start or feed any chat, whatever `chatRoles` says. Limit an agent to some roles on the Agent page if holders of the permission should not all reach it.
- **Routes outside the chat that queue a run** (audited 2026-12-08, beta.26): `POST /agents/runs/:runId/retry` (retries one's own old run) and `POST /agents/runRequests/:id/(confirm|runAsMe)` (work given to an agent by a subject the application registers; none today) are gated too. Not gated on purpose: `finalize` (retries saving a reply, never executes again), `switchRunner` (unbinds, starts nothing), `cancel`, `withdraw`, reads. A new subject kind, assignment or delegation the application adds later must be checked against this list.
- **Personal runners** take only their owner's turns. A person who picks an agent that only someone else's personal runner has gets a waiting run (`othersPersonal`), not an answer. Say so in the owner's guide.
- **Security**: a runner is not a sandbox; the agent holds the full rights of the user that runs it, including keys and files on that machine. Run it on a machine or VM used for nothing else, never on the application server or a work machine. A Claude/ChatGPT subscription is a personal account: sharing it across people may breach its terms and hits usage limits.
- **Test without an AI account** (2026-12-08): install with the line the dialog shows, plus `--no-service --prefix <dir> --runner-prefix <dir>`; the runner comes online and its tools read "not installed / not signed in". Revoke on the page, kill the PID, delete the directories. What that cannot show: a real sign-in, an agent answering in ✦, quota, macOS and Windows.
- Tests: `tests/server/agents-runner-dist.test.ts` (CLI name, the manifest and the universal resolve), `tests/server/agents-access.test.ts` (the gate on chat routes, retry and run requests).
- Vietnamese of the "Thêm runner" dialog and the Runner page is rewritten in `client/locales/agents-vi.ts` (`connect.*`, `runtimes.*`): clear sentences with runner, agent and Skill kept in English, never the plugin's machine translation ("Trình chạy", "Môi trường chạy").

## Deferred

Business actions and the application's own agents (`ensureSystem`; they are not offered in chat, only runner agents and `online` are), usage prices for the native models.
