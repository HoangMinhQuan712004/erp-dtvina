// Spike only: load the Logfire Node SDK before the server, send to a local OTLP collector, never to Logfire.
import { register } from 'node:module';
import { createAddHookMessageChannel } from 'import-in-the-middle';
import * as logfire from '@pydantic/logfire-node';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';

if (process.env.SPIKE_NO_SDK !== '1') {
  // NocoBase 3 is ESM: without the import-in-the-middle loader, modules imported with `import` (pino) are never patched.
  const { registerOptions, waitForAllMessagesAcknowledged } = createAddHookMessageChannel();
  register('import-in-the-middle/hook.mjs', import.meta.url, registerOptions);
  const endpoint = process.env.OTEL_COLLECTOR_URL ?? 'http://127.0.0.1:4318';
  logfire.configure({
    sendToLogfire: false,
    serviceName: 'erp2',
    serviceVersion: '1.0.0-beta.99',
    console: false,
    additionalSpanProcessors: [
      new BatchSpanProcessor(new OTLPTraceExporter({ url: `${endpoint}/v1/traces` })),
    ],
    metrics: {
      additionalReaders: [
        new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter({ url: `${endpoint}/v1/metrics` }),
          exportIntervalMillis: 5000,
        }),
      ],
    },
    nodeAutoInstrumentations: {
      '@opentelemetry/instrumentation-knex': { enabled: false },
      '@opentelemetry/instrumentation-fs': { enabled: false },
      '@opentelemetry/instrumentation-dns': { enabled: false },
      '@opentelemetry/instrumentation-net': { enabled: false },
      '@opentelemetry/instrumentation-pg': { requireParentSpan: true },
    },
  });
  await waitForAllMessagesAcknowledged();
}
