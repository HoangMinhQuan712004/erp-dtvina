import {
  apiClientToken,
  ClientApplication,
  toasterToken,
} from '@nocobase/app-client';
import type { ClientServiceProviderConstructor } from '@nocobase/app-client/plugins';
import { ServiceProvider } from '@nocobase/service-provider';

import {
  installErrorReporter,
  type ErrorReporter,
} from './lib/error-reporter.js';
import { installReadAhead } from './lib/read-ahead.js';
import { underTest } from '../server/features/project.js';
import dayPicture from './pages/home/factory/nha-may.webp';
import nightPicture from './pages/home/factory/nha-may-dem.webp';
import { installRefusalMetadata } from './lib/refusal-metadata.js';
import { rightRefusal, rightRefusalWords } from './lib/right-refusal.js';
import { clockMessage } from './lib/server-clock.js';
import { createToaster } from './lib/toaster.js';

type ApiRequest = (options: never) => Promise<unknown>;

installRefusalMetadata();

// Application change (perf-client3, docs/design/perf-client.md): app-plugin-users' locale provider writes
// `PUT i18n/locale` twice on every page load (its effect runs once when the identity is known and again when the
// language settles), with the same language in the same session; the server only stores the language in the
// session, so the second write is a pure repeat. `request-order.mjs` shows both answered 200 within 200 ms of each
// other. Rather than patch the plugin, the api client answers a repeat of the last successful write with that
// write's response. The memory is dropped by any non-GET request under `auth/` (sign in, out, up: another session)
// and by a different language, so a changed language or a new session is always written.
export function skipRepeatedLocaleWrite(api: { request: unknown }): void {
  const original = api.request as ApiRequest;
  let last: { locale: string; response: Promise<unknown> } | undefined;
  api.request = (options: {
    path?: string;
    method?: string;
    json?: { locale?: unknown };
  }): Promise<unknown> => {
    const method = (options.method ?? 'GET').toUpperCase();
    const path = options.path ?? '';
    if (method !== 'GET' && /^\/?auth(\/|$)/.test(path)) last = undefined;
    if (method === 'PUT' && /^\/?i18n\/locale$/.test(path)) {
      const locale = options.json?.locale;
      if (typeof locale !== 'string') return original(options as never);
      if (last?.locale === locale) return last.response;
      const response = original(options as never);
      const mine = { locale, response };
      last = mine;
      // A failed write is not remembered: the next one asks again.
      response.catch(() => {
        if (last === mine) last = undefined;
      });
      return response;
    }
    return original(options as never);
  };
}

/**
 * Application change (performance.md): the home page's picture is asked for as the application starts, not when the
 * page's code has loaded and drawn (about 900 ms into a reload). The address ends at the deployment's own segment
 * on the home page; a theme not yet applied only costs the other picture.
 */
function preloadHomePicture(): void {
  if (!/^\/[^/]*\/?$/u.test(window.location.pathname)) return;
  const picture = new Image();
  picture.fetchPriority = 'high';
  picture.src = document.documentElement.classList.contains('dark')
    ? nightPicture
    : dayPicture;
}

export class DefaultClientServiceProvider extends ServiceProvider<ClientApplication> {
  public readonly name: string = 'erp2/client';
  private previousDocumentTitle: string | undefined;
  private errorReporter: ErrorReporter | undefined;

  public override register(): void {
    // What plugins and pages report through useToaster() reaches the Toaster in client/react-providers.ts from here.
    const toaster = createToaster();
    this.app.container.instance(toasterToken, toaster);
    // A save refused twice for the device's clock says what to do, whatever the screen itself shows (lib/server-clock.ts).
    clockMessage.show = () => {
      const message = String(
        this.app.runtime.i18n.i18n.t('operationClock.skewed'),
      );
      toaster.show({ id: 'operation-clock', type: 'error', title: message });
      return message;
    };
    rightRefusal.show = (missing) => {
      const message = rightRefusalWords(
        (key, options) =>
          String(this.app.runtime.i18n.i18n.t(key, { ...options })),
        missing,
      );
      toaster.show({ id: 'right-refusal', type: 'error', title: message });
      return message;
    };
  }

  public override boot(): Promise<void> {
    const configuredTitle = this.app.config.get<unknown>('app.title');
    const title =
      typeof configuredTitle === 'string' && configuredTitle.trim()
        ? configuredTitle.trim()
        : 'DT Vina ERP'; // fallback title, the product name (owner order 2026-12-28)
    this.previousDocumentTitle = document.title;
    document.title = title;
    // Application change (docs/design/logging.md): browser errors reach the technical log with the page and version.
    const api = this.app.container.resolve(apiClientToken);
    skipRepeatedLocaleWrite(api);
    installReadAhead(api);
    // Project edition: dtvina. The first page here draws no picture.
    if (underTest) preloadHomePicture();
    const appVersion = this.app.config.public.get('app.version', '');
    this.errorReporter = installErrorReporter({
      appVersion: appVersion || undefined,
      send: (report) =>
        api.request({ path: 'clientErrors', method: 'POST', json: report }),
    });
    return Promise.resolve();
  }

  public override shutdown(): Promise<void> {
    this.errorReporter?.uninstall();
    this.errorReporter = undefined;
    if (this.previousDocumentTitle !== undefined) {
      document.title = this.previousDocumentTitle;
    }
    return Promise.resolve();
  }
}

const serviceProviders: readonly ClientServiceProviderConstructor[] = [
  DefaultClientServiceProvider,
];

export default serviceProviders;
