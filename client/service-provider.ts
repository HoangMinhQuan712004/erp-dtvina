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
import { createToaster } from './lib/toaster.js';

export class DefaultClientServiceProvider extends ServiceProvider<ClientApplication> {
  public readonly name: string = 'erp2/client';
  private previousDocumentTitle: string | undefined;
  private errorReporter: ErrorReporter | undefined;

  public override register(): void {
    // What plugins and pages report through useToaster() reaches the Toaster in client/react-providers.ts from here.
    this.app.container.instance(toasterToken, createToaster());
  }

  public override boot(): Promise<void> {
    const configuredTitle = this.app.config.get<unknown>('app.title');
    const title =
      typeof configuredTitle === 'string' && configuredTitle.trim()
        ? configuredTitle.trim()
        : 'NocoBase';
    this.previousDocumentTitle = document.title;
    document.title = title;
    // Application change (docs/design/logging.md): browser errors reach the technical log with the page and version.
    const api = this.app.container.resolve(apiClientToken);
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
