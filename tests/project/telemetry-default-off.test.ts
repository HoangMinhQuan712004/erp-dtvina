import { describe, expect, it } from 'vitest';
import { telemetryEnabled } from '../../server/telemetry/enabled.ts';

describe('technical telemetry is off unless a collector is named', () => {
  it('is off with no variable, with a blank endpoint and with an explicit disable', () => {
    expect(telemetryEnabled({})).toBe(false);
    expect(telemetryEnabled({ OTEL_COLLECTOR_ENDPOINT: '  ' })).toBe(false);
    expect(
      telemetryEnabled({
        OTEL_COLLECTOR_ENDPOINT: 'http://otel:4318',
        OTEL_SDK_DISABLED: 'true',
      }),
    ).toBe(false);
  });

  it('is on when a collector endpoint is set, or OTEL_SDK_DISABLED=false asks for the default one', () => {
    expect(telemetryEnabled({ OTEL_COLLECTOR_ENDPOINT: 'http://otel:4318' })).toBe(true);
    expect(telemetryEnabled({ OTEL_SDK_DISABLED: 'false' })).toBe(true);
  });
});
