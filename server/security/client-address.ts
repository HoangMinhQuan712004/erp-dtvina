import { isIP } from 'node:net';

import { getClientAddress } from '@nocobase/app-server/router';
import type { Context } from 'hono';

/**
 * The real client address of a request (docs/design/audit.md, "IP và thiết bị").
 *
 * The address comes from the connection. `X-Forwarded-For` is read only when the connection itself comes from a
 * trusted reverse proxy, declared in `TRUSTED_PROXIES` as a comma-separated list of addresses or CIDR ranges, for
 * example `127.0.0.1,10.0.0.0/8`. The forwarded chain is then walked from the right, skipping trusted proxies, and the
 * first address that is not one is the client. A user therefore cannot claim an address by sending the header.
 */
export interface TrustedProxies {
  has(address: string): boolean;
}

interface Range {
  readonly bytes: Uint8Array;
  readonly prefix: number;
}

function normalize(address: string): string {
  const trimmed = address.trim().replace(/^\[|\]$/gu, '');
  return trimmed.toLowerCase().startsWith('::ffff:') &&
    isIP(trimmed.slice(7)) === 4
    ? trimmed.slice(7)
    : trimmed;
}

function toBytes(address: string): Uint8Array | undefined {
  const version = isIP(address);
  if (version === 4) return Uint8Array.from(address.split('.').map(Number));
  if (version !== 6) return undefined;
  const [head, tail = ''] = address.split('::');
  const parse = (part: string) => (part ? part.split(':') : []);
  const left = parse(head ?? '');
  const right = parse(tail);
  const groups = address.includes('::')
    ? [
        ...left,
        ...Array<string>(8 - left.length - right.length).fill('0'),
        ...right,
      ]
    : left;
  const bytes = new Uint8Array(16);
  groups.forEach((group, index) => {
    const value = Number.parseInt(group, 16);
    bytes[index * 2] = value >> 8;
    bytes[index * 2 + 1] = value & 0xff;
  });
  return bytes;
}

function matches(range: Range, bytes: Uint8Array): boolean {
  if (range.bytes.length !== bytes.length) return false;
  let bits = range.prefix;
  for (let index = 0; index < bytes.length && bits > 0; index += 1, bits -= 8) {
    const mask = bits >= 8 ? 0xff : (0xff << (8 - bits)) & 0xff;
    if (((range.bytes[index] ?? 0) & mask) !== ((bytes[index] ?? 0) & mask))
      return false;
  }
  return true;
}

export function parseTrustedProxies(value: string | undefined): TrustedProxies {
  const ranges: Range[] = [];
  for (const entry of (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)) {
    const [address = '', prefix] = entry.split('/');
    const bytes = toBytes(normalize(address));
    if (!bytes)
      throw new Error(
        `TRUSTED_PROXIES: "${entry}" is not an address or CIDR range.`,
      );
    const bitsTotal = bytes.length * 8;
    const bits = prefix === undefined ? bitsTotal : Number(prefix);
    if (!Number.isInteger(bits) || bits < 0 || bits > bitsTotal)
      throw new Error(
        `TRUSTED_PROXIES: "${entry}" has an invalid prefix length.`,
      );
    ranges.push({ bytes, prefix: bits });
  }
  return {
    has(address) {
      const bytes = toBytes(normalize(address));
      return Boolean(bytes) && ranges.some((range) => matches(range, bytes!));
    },
  };
}

export function resolveClientAddress(
  connectionAddress: string | undefined,
  forwardedFor: string | undefined,
  trusted: TrustedProxies,
): string | undefined {
  if (!connectionAddress) return undefined;
  const direct = normalize(connectionAddress);
  if (!forwardedFor || !trusted.has(direct)) return direct;
  const chain = forwardedFor
    .split(',')
    .map(normalize)
    .filter((item) => isIP(item) !== 0);
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const hop = chain[index];
    if (hop && !trusted.has(hop)) return hop;
  }
  return chain[0] ?? direct;
}

let configured: TrustedProxies | undefined;

/** The trusted proxies of this process, read once from `TRUSTED_PROXIES`. */
export function trustedProxies(): TrustedProxies {
  configured ??= parseTrustedProxies(process.env.TRUSTED_PROXIES);
  return configured;
}

export function clientAddressOf(context: Context): string | undefined {
  return resolveClientAddress(
    getClientAddress(context),
    context.req.header('x-forwarded-for'),
    trustedProxies(),
  );
}
