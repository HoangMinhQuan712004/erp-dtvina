import { createHash } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

/**
 * What the sign-in page, the loading screen and the rail may know about the company without a session: its name, whether
 * it has a logo, its brand colour and a version for caching. Nothing else of the company leaves through here; the view is
 * built field by field so a column added to `companies` later cannot leak by accident.
 */
export interface PublicBrand {
  companyName: string;
  hasLogo: boolean;
  brandColor: string | null;
  /** Changes whenever the name, the colour or the logo does; the client uses it as the cache key of the logo. */
  version: string;
}

interface BrandRow {
  companyName: string | null;
  companyLogo: string | null;
  brandColor: string | null;
}

const LOGO_DATA_URL =
  /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/;

const hash = (...parts: readonly string[]): string =>
  createHash('sha256').update(parts.join('\u0000')).digest('hex');

async function readRow(connection: DatabaseConnection): Promise<BrandRow> {
  const row = await connection.query
    .selectFrom('companies')
    .select(['companyName', 'companyLogo', 'brandColor'])
    .where('id', '=', 'main')
    .executeTakeFirst<BrandRow>();
  return row ?? { companyName: null, companyLogo: null, brandColor: null };
}

export async function readPublicBrand(
  connection: DatabaseConnection,
): Promise<PublicBrand> {
  const row = await readRow(connection);
  const logo = row.companyLogo ?? '';
  return {
    companyName: row.companyName ?? '',
    hasLogo: LOGO_DATA_URL.test(logo),
    brandColor: row.brandColor,
    version: hash(row.companyName ?? '', row.brandColor ?? '', logo).slice(
      0,
      16,
    ),
  };
}

export interface BrandLogo {
  contentType: string;
  bytes: Buffer;
  /** A strong validator: it changes exactly when the bytes do. */
  etag: string;
}

/** The logo decoded from its data URL; `null` when the company has none. */
export async function readBrandLogo(
  connection: DatabaseConnection,
): Promise<BrandLogo | null> {
  const { companyLogo } = await readRow(connection);
  const match = companyLogo ? LOGO_DATA_URL.exec(companyLogo) : null;
  if (!match) return null;
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length) return null;
  return {
    contentType: match[1],
    bytes,
    etag: `"${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}"`,
  };
}

/** Whether an `If-None-Match` header names this validator (a list, `*` and weak forms included). */
export function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  if (header.trim() === '*') return true;
  return header
    .split(',')
    .map((part) => part.trim().replace(/^W\//, ''))
    .includes(etag);
}
