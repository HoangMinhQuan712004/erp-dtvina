/**
 * Technical telemetry (docs/design/logging.md). Loaded with `node --import` before the server, because NocoBase 3 is
 * ESM: instrumentation only patches modules imported after it, and modules loaded with `import` (pino) are patched only
 * through the import-in-the-middle loader registered here.
 *
 * - Production: `node --import ./dist/server/telemetry/instrument.js dist/server/standalone.js` (Dockerfile, PM2).
 * - Development: `NODE_OPTIONS="--import tsx --import ./server/telemetry/instrument.ts" pnpm dev`. `pnpm dev` starts
 *   Vite and a tsx watcher with the same environment, so the SDK starts only in the process running standalone.
 *
 * Off by default. It starts only when `OTEL_COLLECTOR_ENDPOINT` names a collector (or `OTEL_SDK_DISABLED=false` asks
 * for the default `http://127.0.0.1:4318`); with neither, nothing is loaded and no exporter opens a connection, so an
 * image or a development machine with no collector behaves as if this file did not exist. Log files and console
 * output are not part of it and stay as they are. `OTEL_SDK_DISABLED=true` turns it off even when an endpoint is set.
 *
 * Nothing goes to Logfire: `sendToLogfire: false`, no token. Traces and metrics go over OTLP/HTTP to the collector
 * (`OTEL_COLLECTOR_ENDPOINT`); the collector reads the log files itself and adds the installation labels. With the
 * collector down the application runs on: the exporters drop batches after their timeout.
 */
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { telemetryEnabled } from './enabled.js';

const entry = process.argv[1] ?? '';
const disabled = !telemetryEnabled();
// The server process only: `node standalone.js`, tsx running `standalone.ts`, or `nocobase start`, which imports
// standalone.js in its own process. Vite, the dev supervisor and other CLI commands inherit NODE_OPTIONS and skip.
const isServer =
  /[\\/]standalone\.(?:ts|js|mjs)$/u.test(entry) ||
  (/[\\/](?:app-cli[\\/].*|nocobase)$/u.test(entry) &&
    process.argv[2] === 'start');

if (!disabled && isServer) {
  const { createAddHookMessageChannel } = await import('import-in-the-middle');
  const { registerOptions, waitForAllMessagesAcknowledged } =
    createAddHookMessageChannel();
  register('import-in-the-middle/hook.mjs', import.meta.url, registerOptions);

  const [
    logfire,
    { BatchSpanProcessor },
    { OTLPTraceExporter },
    { OTLPMetricExporter },
    { PeriodicExportingMetricReader },
    { callerLogFields },
  ] = await Promise.all([
    import('@pydantic/logfire-node'),
    import('@opentelemetry/sdk-trace-base'),
    import('@opentelemetry/exporter-trace-otlp-proto'),
    import('@opentelemetry/exporter-metrics-otlp-proto'),
    import('@opentelemetry/sdk-metrics'),
    import('./request-store.js'),
  ]);

  const endpoint = (
    process.env.OTEL_COLLECTOR_ENDPOINT?.trim() || 'http://127.0.0.1:4318'
  ).replace(/\/+$/u, '');
  logfire.configure({
    sendToLogfire: false,
    console: false,
    serviceName: process.env.OTEL_SERVICE_NAME ?? 'erp2',
    serviceVersion: readVersion(),
    // Both the SDK's scrubber and the logger's redaction list stay on (logging.md, "Không ghi nội dung nghiệp vụ").
    additionalSpanProcessors: [
      new BatchSpanProcessor(
        new OTLPTraceExporter({
          url: `${endpoint}/v1/traces`,
          timeoutMillis: 5000,
        }),
        { maxQueueSize: 4096, scheduledDelayMillis: 2000 },
      ),
    ],
    metrics: {
      additionalReaders: [
        new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter({
            url: `${endpoint}/v1/metrics`,
            timeoutMillis: 5000,
          }),
          exportIntervalMillis: 15000,
        }),
      ],
    },
    nodeAutoInstrumentations: {
      // pg already reports every query; knex would report each one a second time.
      '@opentelemetry/instrumentation-knex': { enabled: false },
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-dns': { enabled: false },
      '@opentelemetry/instrumentation-net': { enabled: false },
      // Background pollers would otherwise produce a root trace for every idle query.
      '@opentelemetry/instrumentation-pg': { requireParentSpan: true },
      '@opentelemetry/instrumentation-pino': {
        logHook: (_span, record) => Object.assign(record, callerLogFields()),
      },
    },
  });
  await waitForAllMessagesAcknowledged();
}

function readVersion(): string | undefined {
  for (const candidate of ['../../package.json', '../../../package.json']) {
    try {
      const manifest = JSON.parse(
        readFileSync(new URL(candidate, import.meta.url), 'utf8'),
      ) as { version?: string; name?: string };
      if (manifest.version) return manifest.version;
    } catch {
      // Try the next location: source and compiled layouts differ by one directory.
    }
  }
  return undefined;
}
