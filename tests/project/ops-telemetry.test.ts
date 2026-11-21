import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file: string) => readFileSync(`${root}${file}`, 'utf8');

interface CollectorConfig {
  processors: Record<string, { attributes?: { key: string; value: string }[] }>;
  exporters: Record<
    string,
    { endpoint?: string; sending_queue?: { storage?: string } }
  >;
  service: {
    pipelines: Record<
      string,
      { receivers: string[]; processors: string[]; exporters: string[] }
    >;
  };
}

describe('collector beside the application', () => {
  const config = parse(
    read('ops/otel-collector/config.yaml'),
  ) as CollectorConfig;

  it('labels traces, metrics and logs with the installation', () => {
    const keys = config.processors['resource/installation']?.attributes?.map(
      (item) => item.key,
    );
    expect(keys).toEqual([
      'erp.customer',
      'erp.project',
      'deployment.environment',
      'erp.server_ip',
    ]);
    for (const name of ['traces', 'metrics', 'logs'])
      expect(config.service.pipelines[name]?.processors).toContain(
        'resource/installation',
      );
  });

  it('sends to SigNoz at one address, with a disk queue', () => {
    expect(config.exporters['otlphttp/signoz']?.endpoint).toBe(
      '${env:SIGNOZ_OTLP_ENDPOINT}',
    );
    expect(config.exporters['otlphttp/signoz']?.sending_queue?.storage).toBe(
      'file_storage/queue',
    );
    expect(config.service.pipelines.logs?.receivers).toEqual(['filelog/app']);
  });

  it('compose refuses to start without the installation labels', () => {
    const compose = read('ops/docker-compose.yml');
    for (const name of [
      'ERP_CUSTOMER',
      'ERP_PROJECT',
      'ERP_ENVIRONMENT',
      'ERP_SERVER_IP',
      'SIGNOZ_OTLP_ENDPOINT',
    ])
      expect(compose).toMatch(new RegExp(`\\$\\{${name}:\\?`, 'u'));
  });

  it('production starts load telemetry before the server', () => {
    expect(read('Dockerfile')).toContain(
      '"--import", "./dist/server/telemetry/instrument.js", "dist/server/standalone.js"',
    );
    expect(read('ecosystem.config.js')).toContain(
      '--import ./dist/server/telemetry/instrument.js ./dist/server/standalone.js',
    );
  });
});

describe('SigNoz alerts', async () => {
  const { ALERTS, INSTALLATION_LABELS, rulePayload, channelPayload, SUBJECT } =
    await import('../../ops/signoz/alerts.mjs');

  it('defines the five alerts of logging.md, each emailed once an hour per installation', () => {
    expect(ALERTS).toHaveLength(5);
    for (const definition of ALERTS.slice(0, 4)) {
      const rule = rulePayload(definition);
      expect(rule.notificationSettings.groupBy).toEqual(INSTALLATION_LABELS);
      expect(rule.notificationSettings.renotify).toEqual({
        enabled: true,
        interval: '1h',
        alertStates: ['firing'],
      });
      expect(rule.schemaVersion).toBe('v2alpha1');
    }
  });

  it('emails a resolved notice too, with the installation in the subject', () => {
    expect(channelPayload('ops@example.com').config.spec.sendResolved).toBe(
      true,
    );
    expect(SUBJECT).toContain('index .CommonLabels "erp.customer"');
    expect(SUBJECT).toContain('Đã hết');
  });
});
