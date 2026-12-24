/**
 * A refusal's `{{…}}` values travel in the standard error body (`error.metadata`), while the client's error carries
 * only `reason`; every form reads `error.metadata` to fill its message. Given here once, on the error class, so no
 * message is left with its placeholders.
 */
import { ApiClientError } from '@nocobase/app-client';

export function installRefusalMetadata(): void {
  if (Object.hasOwn(ApiClientError.prototype, 'metadata')) return;
  Object.defineProperty(ApiClientError.prototype, 'metadata', {
    configurable: true,
    get(this: ApiClientError): Record<string, unknown> | undefined {
      return (
        this.payload as
          { error?: { metadata?: Record<string, unknown> } } | undefined
      )?.error?.metadata;
    },
  });
}

/**
 * The values a refusal's sentence names (`Đã có hoá đơn {{list}}.`): the `metadata` of the server's standard error body.
 * Every `t('docs.errors.<reason>')` of a caught error spreads this, or the person reads the raw `{{list}}`.
 */
export function refusalData(error: unknown): Record<string, unknown> {
  const metadata = (
    error as {
      payload?: { error?: { metadata?: Record<string, unknown> } };
    } | null
  )?.payload?.error?.metadata;
  return Object.fromEntries(
    Object.entries(metadata ?? {}).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.join(', ') : value,
    ]),
  );
}
