import { createAppViteConfig } from '@nocobase/dev-config/vite/app';
import { loadAppVitePlugins } from '@nocobase/dev-config/vite/plugins';
import path from 'path';
import { createRequire } from 'module';
import type { Plugin } from 'vite';
import {
  createDevClientConfigPlugin,
  createDevProxy,
} from '@nocobase/app-cli/dev/proxy';

const numberFromEnv = (value: string | undefined): number | undefined => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
};

// Application change (2026-11-26): `server.hmr.clientPort` is one fixed port, but this dev site is opened two ways —
// through the HTTPS proxy (reload channel must use 443) and at the local address http://127.0.0.1:<APP_SERVER_PORT>
// (browser checks, where 443 is the proxy's TLS port and every page load logged a failed `ws://127.0.0.1:443`
// WebSocket). The app server does not pass WebSockets on to Vite, so a local tab must reach Vite's own port. This
// rewrites the port line of Vite's browser client to choose by the page's protocol. User plugins transform the
// client before Vite fills in `__HMR_PORT__`; if a Vite upgrade renames that line, nothing matches and the fixed
// clientPort applies again. See .agents/rules/shell.md.
const hmrPortByProtocol = (proxyPort: number, vitePort: number): Plugin => ({
  name: 'erp2:hmr-port-by-protocol',
  apply: 'serve',
  transform(code, id) {
    if (!id.endsWith('/vite/dist/client/client.mjs')) return null;
    const line = 'const hmrPort = __HMR_PORT__;';
    if (!code.includes(line)) return null;
    return code.replace(
      line,
      `const hmrPort = new URL(import.meta.url).protocol === "https:" ? ${proxyPort} : ${vitePort};`,
    );
  },
});

// Application change (perf-client4b, 2026-12-02), dev only: where the folders that hold no browser code are, so saving a
// design doc, a script, a test or a server file does not make Vite reload every open tab (it did: the owner's tab reloaded
// each time an agent wrote docs/ or scripts/perf/). The client imports nothing from these (grep `client` for them).
// Client code, `packages/` (plugins have client code) and `public/` stay watched. See .agents/rules/shell.md.
const NO_BROWSER_CODE = [
  'docs',
  'scripts',
  'tests',
  'test-results',
  'server',
  'database',
  'cli',
  'ops',
  'patches',
  '.agents',
  '.claude',
  'graphify-out',
];

// Application change (perf-client4b), dev only, on unless APP_DEV_FAST_JSX=0: React's development JSX runtime captures a stack
// (`Error('react-stack-top-frame')` and `console.createTask`) for every element it creates, 25 to 30% of a heavy
// interaction's CPU on Vite dev (jsxDEV 2.4 s of 8 s in the Nhật ký page-change profile). This swaps in the production
// JSX runtime for dev (client/lib/dev-fast-jsx-runtime.js); react-dom stays the development build, so its own warnings
// (keys, hooks, hydration) stay. What is lost: the element-creation checks of the JSX runtime (invalid element type
// messages with a component stack). Set APP_DEV_FAST_JSX=0 to get them back while debugging.
const fastJsxAlias = (): Record<string, string> => {
  const require = createRequire(import.meta.url);
  const dir = path.join(
    path.dirname(require.resolve('react/package.json')),
    'cjs',
  );
  const runtime = path.join(dir, 'react-jsx-runtime.production.js');
  return {
    'react/jsx-dev-runtime': path.join(
      __dirname,
      'client/lib/dev-fast-jsx-runtime.js',
    ),
    '__react-jsx-prod': runtime,
    // Also the plain runtime (pre-bundled dependencies import it): the wrapper marks static children as the development factory does.
    'react/jsx-runtime': path.join(
      __dirname,
      'client/lib/dev-fast-jsx-runtime.js',
    ),
  };
};

// Application change (perf-load, 2026-12-14): react-router ships only its development build, and its `matchRoutes` compiles
// the pattern of every registered route (about 600) with `compilePath` on every call: 25 to 40 ms at start-up and again on
// each address change (the Roles page's delayed address write cost 35 ms in the middle of the next click). `compilePath` is
// pure in its three arguments, so its answers are kept. Callers only read the returned `[matcher, params]`. If an upgrade
// changes the function's first line nothing matches and react-router behaves as before (`tests/project/router-memo.test.ts`
// fails, so the change is noticed). See .agents/rules/performance.md, "Tải lại trang".
const memoizeRouterPaths = (): Plugin => ({
  name: 'erp2:memoize-router-paths',
  transform(code, id) {
    if (!/\/react-router\/dist\/development\/chunk-[^/]+\.mjs$/u.test(id))
      return null;
    const head =
      'function compilePath(path, caseSensitive = false, end = true) {';
    if (!code.includes(head)) return null;
    return code.replace(
      head,
      `const __compiledPaths = new Map();
function compilePath(path, caseSensitive = false, end = true) {
  const key = (caseSensitive ? "s" : "i") + (end ? "e" : "p") + path;
  let found = __compiledPaths.get(key);
  if (!found) {
    found = __compilePath(path, caseSensitive, end);
    __compiledPaths.set(key, found);
  }
  return found;
}
function __compilePath(path, caseSensitive = false, end = true) {`,
    );
  },
});

// Application change (perf-server round 4, 2026-12-04), build only: the client starts by loading the language files of
// its plugins (about 26 small files for vi-VN and en-US, reached by `import()` from the entry), so on every page load they
// were asked for only after the entry had been downloaded and run, one round trip behind it. This lists them in
// `index.html` as `modulepreload`, so the browser asks for them beside the entry and the later `import()` takes what it
// has. Only the two languages the client loads at start; the others (zh-CN) stay on demand, which is where the language
// switcher asks for them. Nothing in the client changes. See .agents/rules/performance.md, item 8.
const preloadStartupLocales = (): Plugin => {
  let base = './';
  return {
    name: 'erp2:preload-startup-locales',
    apply: 'build',
    configResolved(config) {
      base = config.base.endsWith('/') ? config.base : `${config.base}/`;
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, context) {
        const bundle = context.bundle ?? {};
        const entry = context.chunk?.fileName;
        const wanted = new Set<string>();
        const add = (file: string): void => {
          if (wanted.has(file) || file === entry) return;
          const chunk = bundle[file];
          if (!chunk || chunk.type !== 'chunk') return;
          wanted.add(file);
          for (const imported of chunk.imports) add(imported);
        };
        for (const file of Object.keys(bundle)) {
          if (
            /^assets\/locales\/.+\.(vi-VN|en-US)-[\w-]+\.js$/u.test(file) ||
            /^assets\/(unlisted-entries|locale-dictionary)-[\w-]+\.js$/u.test(
              file,
            )
          )
            add(file);
        }
        return [...wanted].map((file) => ({
          tag: 'link',
          attrs: {
            rel: 'modulepreload',
            crossorigin: '',
            href: `${base}${file}`,
          },
          injectTo: 'head' as const,
        }));
      },
    },
  };
};

// Application change (2026-12-22), dev only: files the dev server must never send. Vite serves any file of the project that
// is not on this list, so `pnpm dev` behind a public address let anyone download config.yml (the secret key), the SQLite
// database and stored passwords. Setting `deny` replaces Vite's own list, so the first line repeats it. The source code is
// still served: a public address always gets a build. See .agents/rules/build-and-deploy.md.
const rootGlob = __dirname.replace(/[\\*?{}()[\]!+@]/g, '\\$&');
const NEVER_SERVED = [
  ...['.env', '.env.*', '*.{crt,pem}', '**/.git/**'],
  '*.env',
  '*.{key,p12,pfx}',
  '*.{sqlite,sqlite3,db}',
  '*.{sqlite,sqlite3,db}-*',
  'config.{yml,yaml,toml}',
  `${rootGlob}/config.json`,
  `${rootGlob}/storage/**`,
];

// https://vite.dev/config/
export default createAppViteConfig(async (environment) => {
  const command = environment.command;
  // Configuration is loaded by the application runtime. Vite should only
  // consume the environment explicitly supplied by the invoking process;
  // reading .env here would make the client and server use different paths.
  const env = process.env;
  // `pnpm dev` passes the mount path it resolved; the preset serves from it, and a build does not depend on one.
  const appBase = env.APP_BASE_PATH ?? '';
  const devClientConfig =
    command === 'serve'
      ? createDevClientConfigPlugin(appBase, env.PROXY_TARGET_URL)
      : undefined;
  const viteHmrHost = env.APP_VITE_HMR_HOST;
  const viteDevPort = numberFromEnv(env.APP_VITE_DEV_PORT) ?? 5173;
  const hmrClientPort = numberFromEnv(env.APP_VITE_HMR_CLIENT_PORT);

  return {
    root: __dirname,
    ...(command === 'build' ? { base: env.CDN_BASE_URL?.trim() || './' } : {}),
    // Application change (perf-load, 2026-12-14): `APP_BUILD_SOURCEMAP=1` writes source maps beside the chunks so
    // `scripts/perf/bundle-contents.mjs` and `profile-load.mjs` can name what is in a chunk and what runs at start-up. Off
    // in every normal build (the image carries no maps).
    // `APP_BUILD_MINIFY=0` keeps the names and lines, so a CPU profile can say which statement of a module ran at start-up.
    ...(command === 'build' && env.APP_BUILD_SOURCEMAP === '1'
      ? {
          build: {
            sourcemap: true,
            ...(env.APP_BUILD_MINIFY === '0' ? { minify: false } : {}),
          },
        }
      : {}),
    plugins: [
      ...(await loadAppVitePlugins({ appRoot: __dirname, environment })),
      ...(devClientConfig ? [devClientConfig] : []),
      preloadStartupLocales(),
      memoizeRouterPaths(),
      ...(command === 'serve' && hmrClientPort !== undefined
        ? [hmrPortByProtocol(hmrClientPort, viteDevPort)]
        : []),
    ],
    server: {
      fs: { deny: NEVER_SERVED },
      // Application change (perf-client4b), dev only: transform the entry and its static imports when the server starts,
      // so the first page load after a restart does not wait for ~450 modules to be transformed on demand.
      ...(command === 'serve'
        ? {
            warmup: {
              clientFiles: [
                './client/index.tsx',
                './client/routes.ts',
                './client/startup.tsx',
              ],
            },
          }
        : {}),
      proxy:
        command === 'serve'
          ? createDevProxy(appBase, env.PROXY_TARGET_URL)
          : undefined,
      watch: {
        ignored: [
          '**/storage/**',
          // Vite only excludes dist/client automatically. The server build and
          // vendored packages also live in dist and can exhaust file watchers.
          // Scope this to the app so linked dependencies still receive HMR.
          (filePath: string) => {
            const relativePath = path.relative(__dirname, filePath);
            return (
              relativePath === 'dist' ||
              relativePath.startsWith(`dist${path.sep}`) ||
              (command === 'serve' &&
                NO_BROWSER_CODE.some(
                  (folder) =>
                    relativePath === folder ||
                    relativePath.startsWith(`${folder}${path.sep}`),
                ))
            );
          },
        ],
      },
      ...(command === 'serve'
        ? {
            hmr: {
              ...(viteHmrHost ? { host: viteHmrHost } : {}),
              // Application change (2026-11-22): behind the HTTPS proxy the browser cannot reach Vite's own port, so
              // APP_VITE_HMR_CLIENT_PORT (443 on this machine) sends the reload channel through the proxy, which
              // routes `vite-hmr` WebSockets to Vite. Unset, it stays Vite's port. See .agents/rules/shell.md.
              clientPort: hmrClientPort ?? viteDevPort,
            },
          }
        : {}),
    },
    resolve: {
      dedupe: ['react', 'react-dom', 'react-router'],
      ...(command === 'serve' && env.APP_DEV_FAST_JSX !== '0'
        ? { alias: fastJsxAlias() }
        : {}),
    },
  };
});
