import { AuditProvider } from '@nocobase/audit/runtime';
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
import { RuntimeModulesProvider } from '@nocobase/app-server/runtime-modules';
import { SecretsProvider } from '@nocobase/app-server/secrets';
import { JobExecutorServiceProvider } from '@nocobase/app-server/jobs';
import { MessageBrokerServiceProvider } from '@nocobase/app-server/message-broker';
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
import { apiKeyUsageMiddleware } from './security/api-key-usage.js';
import { publicAssetCacheMiddleware } from './spa/public-asset-cache.js';
import { serverErrorCountMiddleware } from './system-status/error-counter.js';
import { requestTelemetryMiddleware } from './telemetry/middleware.js';
import { accountGuardMiddleware } from './users/account-guard.js';
import { initialPasswordMiddleware } from './users/initial-password.js';
import { assistantAccessMiddleware } from './agents/chat-access.js';
import { featuresMiddleware } from './features/http.js';
import { assignmentGuardMiddleware } from './permissions/assignment-guard.js';
import { grantableOptionsMiddleware } from './permissions/grantable-options-forward.js';
import { grantGuardMiddleware } from './permissions/grant-guard.js';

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
  // Template 2.0.0-beta.11. The broker's tables (message_broker_outbox/inbox) and service token are new, and no
  // application module or Redis plugin uses them, so it coexists with `@erp2/app-plugin-*-redis`, which back
  // jobs, queue, realtime and concurrency (.agents/rules/redis-plugins.md).
  app.addServiceProvider(MessageBrokerServiceProvider);
  // Compiles front-end code plugins hold as data, such as approval node pages, against this application's build.
  app.addServiceProvider(RuntimeModulesProvider);
  // Application change (docs/design/tinh-trang-2.md, mục 3): counts every answer with a 5xx code into Redis, by the
  // minute, for the "Lỗi máy chủ" row of Tình trạng hệ thống. First, so it sees what every other middleware answered.
  app.addHttpMiddleware(serverErrorCountMiddleware);
  // Application change (docs/design/logging.md): the trace id becomes the request id before the request logger reads
  // it, so log, trace and audit share one id. The template has no hook for this ahead of its own request logger.
  app.addHttpMiddleware(requestTelemetryMiddleware);
  app.addHttpMiddleware(requestLoggingMiddleware);
  // Application change (docs/design/platform.md, "Bảo mật"): API keys are an administrator's tool, and never a way to
  // obtain a sign-in session. Better Auth's routes belong to the authentication plugin, so the guard sits in front.
  app.addHttpMiddleware(apiKeyGuardMiddleware);
  // Application change (docs/design/vong-3-in-an-ca-nhan.md): one counter per key and day (Redis INCR), for the personal
  // API key pages. It counts after the answer and never writes the database.
  app.addHttpMiddleware(apiKeyUsageMiddleware);
  // Application change (docs/design/audit.md): sign-ins, refusals and the plugins' own administration writes reach
  // the audit trail. It sits inside the telemetry middleware, whose request context gives who, where and which request.
  app.addHttpMiddleware(auditHttpMiddleware);
  // Application change (build-decisions.md, UX review 2026-11-21, F23): nobody disables or deletes their own account,
  // the last system administrator stays, and only a system administrator changes one, also on the Users plugin's own
  // routes. The plugin's extension point (a role scope) would add an empty role field to its user form.
  app.addHttpMiddleware(accountGuardMiddleware);
  // Application change (xac-thuc/brief-dung.md, đợt 1): remembers that an administrator set a password the person has not
  // changed, after the plugin's create and resetPassword routes answered.
  app.addHttpMiddleware(initialPasswordMiddleware);
  // Application change (2026-11-25): a repeated role assignment through the plugin's route is a 409, not a 500.
  app.addHttpMiddleware(assignmentGuardMiddleware);
  // Application change (performance.md): the plugin's slow catalogue of grantable rights is answered by our kept one.
  app.addHttpMiddleware(grantableOptionsMiddleware);
  // Application change (2026-12-23): nobody gives a right they do not hold, on any route that writes rights or roles.
  app.addHttpMiddleware(grantGuardMiddleware);
  // Application change (2026-12-08, .agents/rules/agents.md): chatting with the AI assistant needs "Dùng trợ lý AI".
  app.addHttpMiddleware(assistantAccessMiddleware);
  // Before every route: a path of something switched off answers 404 (.agents/rules/features.md).
  app.addHttpMiddleware(featuresMiddleware);
  app.addHttpMiddleware(sessionHttpMiddleware);
  app.addHttpMiddleware(i18nHttpMiddleware);
  // Application change (perf-client.md S1): the build marks every file under `/assets/` immutable for a year, also the
  // unhashed logos, icons and manifest copied from `public/assets/`; those get one day. `registerSpaRoutes` takes no
  // per-file cache option, so the header is corrected on the way out, for those files only.
  app.addHttpMiddleware(publicAssetCacheMiddleware);
  app.addRoutes(healthCheckApiRoutes);
  app.addRuntimeContributions(runtime);
  app.addRoutes(spaRootRoutes);
  // Request auditing of the template (`@nocobase/audit`, service token '@nocobase/audit'): inert until `audit.transports`
  // names a destination in config.yml. The application's own audit trail (`server/audit`, token 'erp2.audit', tables
  // `audit_*`) is a separate module and keeps recording to the database; the two share nothing. See
  // .agents/rules/audit.md.
  app.addServiceProvider(AuditProvider);

  return app;
}
