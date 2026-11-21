#!/usr/bin/env node
/* global console, fetch, process, URL -- a Node script; ops/ is outside the lint configuration's Node folders. */
/**
 * The five alerts of docs/design/logging.md ("Cảnh báo") and the email channel they go to, kept in the repository and
 * loaded into SigNoz through its API, so an installation's alerting is reproducible instead of clicked together.
 *
 *   SIGNOZ_URL=http://signoz:8080 SIGNOZ_API_KEY=… ALERT_EMAIL=ops@example.com node ops/signoz/alerts.mjs
 *   node ops/signoz/alerts.mjs --dry-run      # prints the payloads, sends nothing
 *
 * Re-running updates the rules and the channel in place (matched by name). SMTP is SigNoz's own configuration
 * (SIGNOZ_ALERTMANAGER_SIGNOZ_GLOBAL_SMTP__*); this file only names the recipients.
 *
 * Written against SigNoz v0.151.0 sources (rules API v2alpha1, channels API v2). Not yet loaded into a running SigNoz:
 * the owner asked not to run SigNoz on the development machine (2026-11-21).
 */
import { readFileSync } from 'node:fs';

/** Every alert is evaluated and emailed per installation (logging.md: one customer's failure never mixes with another). */
export const INSTALLATION_LABELS = [
  'erp.customer',
  'erp.project',
  'deployment.environment',
  'host.name',
];
const BY = INSTALLATION_LABELS.map((label) => `"${label}"`).join(', ');
const SERVICE = '"service.name"="erp2"';
export const CHANNEL = {
  name: 'erp2-operators',
  displayName: 'ERP2 operators',
};

export const ALERTS = [
  {
    alert: 'ERP2: lỗi mức error',
    severity: 'warning',
    summary: 'Có lỗi mức error trong 5 phút',
    query: `sum by (${BY}) (increase({"erp.log.errors", ${SERVICE}}[5m]))`,
    op: 'above',
    target: 0,
    unit: '',
    window: '5m',
  },
  {
    alert: 'ERP2: tỉ lệ lỗi 5xx',
    severity: 'critical',
    summary: 'Hơn 5% yêu cầu bị lỗi máy chủ (5xx) trong 5 phút',
    query: `100 * sum by (${BY}) (rate({"http.server.request.duration_count", ${SERVICE}, "http.response.status_code"=~"5.."}[5m])) / sum by (${BY}) (rate({"http.server.request.duration_count", ${SERVICE}}[5m]))`,
    op: 'above',
    target: 5,
    unit: 'percent',
    window: '5m',
  },
  {
    alert: 'ERP2: yêu cầu chậm',
    severity: 'warning',
    summary: 'p95 thời gian xử lý quá 1 giây trong 10 phút',
    // Long-running requests (export, import, files, realtime) carry erp.long_running and are left out.
    query: `histogram_quantile(0.95, sum by (le, ${BY}) (rate({"http.server.request.duration_bucket", ${SERVICE}, "erp.long_running"!="true"}[10m])))`,
    op: 'above',
    target: 1,
    unit: 's',
    window: '10m',
    matchType: 'all_the_times',
  },
  {
    alert: 'ERP2: mất dữ liệu từ app',
    severity: 'critical',
    summary: 'SigNoz không nhận được dữ liệu từ app trong 10 phút',
    // The event loop metric is reported every 15 seconds whether or not anyone uses the application.
    query: `count by (${BY}) ({"nodejs.eventloop.utilization", ${SERVICE}})`,
    op: 'below',
    target: 1,
    unit: '',
    window: '10m',
    absentFor: 10,
  },
  {
    alert: 'ERP2: đĩa máy SigNoz',
    severity: 'warning',
    summary: 'Đĩa của máy chạy SigNoz đầy quá 80%',
    // Reported by the host metrics receiver of the collector on the SigNoz server, not by the application.
    query: `100 * max by ("host.name", "mountpoint") ({"system.filesystem.utilization"})`,
    op: 'above',
    target: 80,
    unit: 'percent',
    window: '10m',
    groupBy: ['host.name', 'mountpoint'],
  },
];

const here = new URL('.', import.meta.url);
export const SUBJECT = readFileSync(
  new URL('email-subject.tmpl', here),
  'utf8',
).trim();
export const BODY = readFileSync(new URL('email-body.html.tmpl', here), 'utf8');

export function rulePayload(definition) {
  return {
    alert: definition.alert,
    alertType: 'METRIC_BASED_ALERT',
    ruleType: 'promql_rule',
    schemaVersion: 'v2alpha1',
    description: definition.summary,
    labels: { team: 'erp2-operators' },
    annotations: {
      summary: definition.summary,
      description: definition.summary,
      // The email reads these two; SigNoz does not fill them by itself (v0.151.0).
      value: '{{$value}}',
      'threshold.value': '{{$threshold}}',
    },
    condition: {
      compositeQuery: {
        queries: [
          { type: 'promql', spec: { name: 'A', query: definition.query } },
        ],
        panelType: 'graph',
        queryType: 'promql',
        ...(definition.unit ? { unit: definition.unit } : {}),
      },
      selectedQueryName: 'A',
      ...(definition.absentFor
        ? { alertOnAbsent: true, absentFor: definition.absentFor }
        : {}),
      thresholds: {
        kind: 'basic',
        spec: [
          {
            name: definition.severity,
            target: definition.target,
            ...(definition.unit ? { targetUnit: definition.unit } : {}),
            matchType: definition.matchType ?? 'at_least_once',
            op: definition.op,
            channels: [CHANNEL.displayName],
          },
        ],
      },
    },
    evaluation: {
      kind: 'rolling',
      spec: { evalWindow: definition.window, frequency: '1m' },
    },
    notificationSettings: {
      usePolicy: false,
      groupBy: definition.groupBy ?? INSTALLATION_LABELS,
      // At most one email an hour while an alert stays unresolved, and one more when it resolves (sendResolved).
      renotify: { enabled: true, interval: '1h', alertStates: ['firing'] },
    },
  };
}

export function channelPayload(to) {
  return {
    name: CHANNEL.name,
    displayName: CHANNEL.displayName,
    config: {
      kind: 'email',
      spec: {
        to,
        sendResolved: true,
        html: BODY,
        headers: { Subject: SUBJECT },
      },
    },
  };
}

async function api(path, init = {}) {
  const base = process.env.SIGNOZ_URL?.replace(/\/+$/u, '');
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'SIGNOZ-API-KEY': process.env.SIGNOZ_API_KEY ?? '',
      ...init.headers,
    },
  });
  const text = await response.text();
  if (!response.ok)
    throw new Error(
      `${init.method ?? 'GET'} ${path}: ${response.status} ${text.slice(0, 500)}`,
    );
  return text ? JSON.parse(text) : undefined;
}

async function provision() {
  for (const name of ['SIGNOZ_URL', 'SIGNOZ_API_KEY', 'ALERT_EMAIL'])
    if (!process.env[name]) throw new Error(`Missing ${name}.`);
  const channel = channelPayload(process.env.ALERT_EMAIL);
  const channels = (
    await api(
      `/api/v2/notification_channels?query=${encodeURIComponent(CHANNEL.displayName)}`,
    )
  )?.data;
  const existingChannel = (channels?.items ?? channels ?? []).find(
    (item) => item.name === CHANNEL.name,
  );
  if (existingChannel)
    await api(`/api/v2/notification_channels/${existingChannel.id}`, {
      method: 'PUT',
      body: JSON.stringify(channel),
    });
  else
    await api('/api/v2/notification_channels', {
      method: 'POST',
      body: JSON.stringify(channel),
    });

  const rules = (await api('/api/v3/rules'))?.data;
  const existing = new Map(
    (rules?.rules ?? rules ?? []).map((rule) => [rule.alert, rule.id]),
  );
  for (const definition of ALERTS) {
    const body = JSON.stringify(rulePayload(definition));
    const id = existing.get(definition.alert);
    if (id) await api(`/api/v2/rules/${id}`, { method: 'PUT', body });
    else await api('/api/v2/rules', { method: 'POST', body });
    console.log(`${id ? 'updated' : 'created'} ${definition.alert}`);
  }
}

if (import.meta.main) {
  if (process.argv.includes('--dry-run'))
    console.log(
      JSON.stringify(
        {
          channel: channelPayload('ops@example.com'),
          rules: ALERTS.map(rulePayload),
        },
        null,
        2,
      ),
    );
  else
    await provision().catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
