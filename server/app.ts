import type { Application } from '@nocobase/app-server/application';
import { DatabaseProvider } from '@nocobase/app-server/database';
import { I18nProvider, i18nHttpMiddleware } from '@nocobase/app-server/i18n';
import { CachingProvider } from '@nocobase/app-server/caching';
import { DriveProvider } from '@nocobase/app-server/drive';
import { IdGeneratorProvider } from '@nocobase/app-server/id-generator';
import {
  LoggingProvider,
  requestLoggingMiddleware,
} from '@nocobase/app-server/logging';
import { QueueServiceProvider } from '@nocobase/app-server/queue';
import { SecretsProvider } from '@nocobase/app-server/secrets';
import { JobExecutorServiceProvider } from '@nocobase/app-server/jobs';
import {
  SessionProvider,
  sessionHttpMiddleware,
} from '@nocobase/app-server/session';
import { healthCheckApiRoutes } from '@nocobase/app-server/router';
import {
  createAppFromRuntime,
  type AppRuntimeContext,
} from '@nocobase/app-server/runtime';
import { spaRootRoutes } from '@nocobase/app-server/spa';

import { auditHttpMiddleware } from './audit/http-middleware.js';
import { apiKeyGuardMiddleware } from './security/api-key-guard.js';
import { publicAssetCacheMiddleware } from './spa/public-asset-cache.js';
import { requestTelemetryMiddleware } from './telemetry/middleware.js';
import { accountGuardMiddleware } from './users/account-guard.js';
import { assignmentGuardMiddleware } from './permissions/assignment-guard.js';

export function createApp(runtime: AppRuntimeContext): Application {
  const app = createAppFromRuntime(runtime);

  app.addServiceProvider(DatabaseProvider);
  app.addServiceProvider(I18nProvider);
  app.addServiceProvider(LoggingProvider);
  app.addServiceProvider(CachingProvider);
  app.addServiceProvider(IdGeneratorProvider);
  app.addServiceProvider(SecretsProvider);
  app.addServiceProvider(SessionProvider);
  app.addServiceProvider(DriveProvider);
  app.addServiceProvider(QueueServiceProvider, {
    nodeEnv: runtime.env.NODE_ENV,
  });
  app.addServiceProvider(JobExecutorServiceProvider, {
    nodeEnv: runtime.env.NODE_ENV,
  });
  // Application change (docs/design/logging.md): the trace id becomes the request id before the request logger reads
  // it, so log, trace and audit share one id. The template has no hook for this ahead of its own request logger.
  app.addHttpMiddleware(requestTelemetryMiddleware);
  app.addHttpMiddleware(requestLoggingMiddleware);
  // Application change (docs/design/platform.md, "Bảo mật"): API keys are an administrator's tool, and never a way to
  // obtain a sign-in session. Better Auth's routes belong to the authentication plugin, so the guard sits in front.
  app.addHttpMiddleware(apiKeyGuardMiddleware);
  // Application change (docs/design/audit.md): sign-ins, refusals and the plugins' own administration writes reach
  // the audit trail. It sits inside the telemetry middleware, whose request context gives who, where and which request.
  app.addHttpMiddleware(auditHttpMiddleware);
  // Application change (build-decisions.md, UX review 2026-11-21, F23): nobody disables or deletes their own account,
  // the last system administrator stays, and only a system administrator changes one, also on the Users plugin's own
  // routes. The plugin's extension point (a role scope) would add an empty role field to its user form.
  app.addHttpMiddleware(accountGuardMiddleware);
  // Application change (2026-11-25): a repeated role assignment through the plugin's route is a 409, not a 500.
  app.addHttpMiddleware(assignmentGuardMiddleware);
  app.addHttpMiddleware(sessionHttpMiddleware);
  app.addHttpMiddleware(i18nHttpMiddleware);
  // Application change (perf-client.md S1): the build marks every file under `/assets/` immutable for a year, also the
  // unhashed logos, icons and manifest copied from `public/assets/`; those get one day. `registerSpaRoutes` takes no
  // per-file cache option, so the header is corrected on the way out, for those files only.
  app.addHttpMiddleware(publicAssetCacheMiddleware);
  app.addRoutes(healthCheckApiRoutes);
  app.addRuntimeContributions(runtime);
  app.addRoutes(spaRootRoutes);

  return app;
}
