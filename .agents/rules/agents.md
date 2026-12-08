# AI assistant (agents plugin)

Read this before touching `@nocobase/app-plugin-agents` registration, its permissions, its Vietnamese copy or the ✦ button. Enabled 2026-12-08 (owner order, "bật và thiết lập giúp tôi"); plugin version 2.0.0-beta.26.

## What is on

- Registered in the three roots: `client/plugins.ts` (`agents()`), `server/plugins.ts` (`agents`), `cli/plugins.ts` (`agents`, adds `pnpm nocobase agents runner-token`). The plugin brings its own migrations (`pnpm nocobase db apply`), its settings pages (System settings › AI: Agent, Dịch vụ mô hình, Runner, Skill, Mức sử dụng), Personal settings › Agent, the panel beside the content and `/chat/:conversationId`. Do not copy the `agent-chat` block, and do not write Agent pages in the application.
- Registering is enough for the pages under System settings › AI. `settings-navigation.md` mentions `agents({ settingsRoutes: true })`, but that option does not exist in beta.26 (tsc rejects it).
- The layout renders `AppLayoutProviders` and, since this change, `AppAsideOutlet` beside `<main>` (a flex row around `<main>` in `client/layouts/app-layout.tsx`, marked "Application change"). Without the outlet the panel never shows.
- `server/config/agents.ts` is the template's (app id, served CLI). No `agents.*` block is needed in `config.yml`; model service keys are sealed with `secrets.keys`, which dev and staging both set.
- This delivery is chat only. No business actions, no subjects, no runner, no CLI tarball.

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

`client/locales/agents-vi.ts` is the plugin's `vi-VN` with the owner's kept words applied (agent, runner, Skill, no plural; "mẫu" for model and "Phím API" corrected), registered as `overrides['@nocobase/app-plugin-agents']` in `vi-VN.ts`. It was generated by replacing words in the plugin's own file. After a plugin upgrade, regenerate the same way and compare keys. Hand-written entries in the generator (column "Thế mạnh", Runner page descriptions, price rule hint) replace the plugin's machine translation; `connect.windows*` (WSL steps) are still the plugin's.

## Adding business work later

Contribute through `agentsToken` from a provider in `server/agents/` (subjects, scopes, `actions.provide`, `agents.setDefaults`), keep browser parts in `client/agents/`, and name every action the plugin offers an agent in the role matrix. Do not build a second chat.

## Deferred

Runners (registration tokens, install script), the CLI and runner tarballs (`pnpm nocobase cli build`), business actions and the application's own agents (`ensureSystem`; they are not offered in chat, only runner agents and `online` are), usage prices for the native models.
