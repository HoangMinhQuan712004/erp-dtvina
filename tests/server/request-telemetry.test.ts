// @vitest-environment node
import { context, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { afterAll, beforeAll, expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  callerLogFields,
  requestTelemetryStore,
} from '../../server/telemetry/request-store.js';

const exporter = new InMemorySpanExporter();
const provider = new BasicTracerProvider({
  spanProcessors: [new SimpleSpanProcessor(exporter)],
});
const contextManager = new AsyncLocalStorageContextManager();
beforeAll(() => {
  contextManager.enable();
  context.setGlobalContextManager(contextManager);
  trace.setGlobalTracerProvider(provider);
});
afterAll(() => {
  trace.disable();
  context.disable();
});

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

/** Runs a request inside a server span, as the HTTP instrumentation does in production. */
async function inSpan<T>(run: () => Promise<T>) {
  const span = trace.getTracer('test').startSpan('GET');
  try {
    return {
      span,
      result: await context.with(trace.setSpan(context.active(), span), run),
    };
  } finally {
    span.end();
  }
}

test('the trace id is the request id, and the span is named after the route template', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { span, result } = await inSpan(() =>
    admin.fetch('/users/does-not-exist'),
  );
  const traceId = span.spanContext().traceId;
  expect(result.headers.get('x-request-id')).toBe(traceId);
  const body = await result.json();
  if (body.error) expect(body.error.requestId).toBe(traceId);
  const finished = exporter
    .getFinishedSpans()
    .find((item) => item.spanContext().spanId === span.spanContext().spanId);
  expect(finished?.attributes['http.route']).toMatch(/^\/api\/users\/:/u);
  expect(finished?.name).toMatch(/^GET \/api\/users\/:/u);
  expect(finished?.attributes['enduser.id']).toBeTruthy();
  expect(finished?.attributes['session.id']).toBeTruthy();
});

test('without a trace the request id is still generated', async ({
  testApp,
}) => {
  const response = await testApp.request('/healthz');
  expect(response.headers.get('x-request-id')).toMatch(/^[\w-]{8,}$/u);
});

test('log fields carry ids only, and nothing outside a request', () => {
  expect(callerLogFields()).toEqual({});
  const fields = requestTelemetryStore.run(
    { caller: () => ({ userId: 'u1', sessionId: 's1', apiKey: true }) },
    callerLogFields,
  );
  expect(fields).toEqual({ user_id: 'u1', session_id: 's1', api_key: true });
});
