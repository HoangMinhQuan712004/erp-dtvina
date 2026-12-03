/**
 * Whether technical telemetry starts (docs/design/logging.md). Off unless a collector is named: `OTEL_COLLECTOR_ENDPOINT`
 * set to an address, or `OTEL_SDK_DISABLED=false` to use the default address. `OTEL_SDK_DISABLED=true` always wins.
 * Kept apart from instrument.ts, which starts the SDK as a side effect of being imported.
 */
export function telemetryEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  if (/^(1|true|yes)$/iu.test(env.OTEL_SDK_DISABLED ?? '')) return false;
  return (
    (env.OTEL_COLLECTOR_ENDPOINT ?? '').trim() !== '' ||
    /^(0|false|no)$/iu.test(env.OTEL_SDK_DISABLED ?? '')
  );
}
