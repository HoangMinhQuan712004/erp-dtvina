import type { SystemCheck } from '#hooks/use-system-status';

/** What `GET /api/file/storage` answers, only the fields this screen reads (the plugin's `FileStorage`). */
export interface CheckStep {
  readonly step: string;
  readonly status: string;
  readonly detail?: string | null;
  readonly reason?: string | null;
  readonly errorName?: string | null;
}

export interface CheckResult {
  readonly ok: boolean;
  readonly checkedAt: string;
  readonly steps: readonly CheckStep[];
}

export interface Disk {
  readonly name: string;
  readonly driver: string;
  readonly location: {
    readonly path: string | null;
    readonly outsideApp: boolean;
    readonly bucket: string | null;
    readonly region: string | null;
    readonly endpointHost: string | null;
  };
  readonly visibility: string;
  readonly maxFileSizeMb: number;
  readonly urls: string;
  readonly isDefault: boolean;
  readonly complete: boolean;
  readonly problems: readonly string[];
  readonly lastCheck: CheckResult | null;
}

export interface Usage {
  readonly id: string;
  readonly title: {
    readonly key: string;
    readonly ns?: string;
    readonly defaultValue?: string;
  };
  readonly collection: string;
  readonly disk: string;
  readonly followsDefault: boolean;
  readonly stats: { readonly files: number; readonly bytes: number } | null;
}

export interface FileStorage {
  readonly defaultDisk: string;
  readonly canCheck: boolean;
  readonly disks: readonly Disk[];
  readonly usages: readonly Usage[];
}

export const STORAGE_PATH = '/file/storage';
export const checkPath = (disk: string): string =>
  `/file/disks/${encodeURIComponent(disk)}/check`;

/** How a disk is called to a person: where the files are kept, not the name of a driver. */
export type DiskKind = 'server' | 'private' | 'other';

export function kindOf(disk: Pick<Disk, 'driver'>): DiskKind {
  if (disk.driver === 'fs') return 'server';
  if (disk.driver === 's3' || disk.driver === 'oss') return 'private';
  return 'other';
}

export type DiskState = 'inUse' | 'broken' | 'ready' | 'unset';

/** In use (the default, or a feature points at it), broken (in use but not fully set up), ready, or not set up. */
export function stateOf(disk: Disk, usages: readonly Usage[]): DiskState {
  const inUse = disk.isDefault || usages.some((u) => u.disk === disk.name);
  if (inUse) return disk.complete ? 'inUse' : 'broken';
  return disk.complete ? 'ready' : 'unset';
}

export function usagesOf(
  disk: Disk,
  usages: readonly Usage[],
): readonly Usage[] {
  return usages.filter((u) => u.disk === disk.name);
}

export function totals(usages: readonly Usage[]): {
  files: number;
  bytes: number;
} {
  return usages.reduce(
    (sum, u) => ({
      files: sum.files + (u.stats?.files ?? 0),
      bytes: sum.bytes + (u.stats?.bytes ?? 0),
    }),
    { files: 0, bytes: 0 },
  );
}

export interface StorageVerdict {
  readonly level: 'ok' | 'warn' | 'down';
  readonly code:
    'unfinished' | 'checkFailed' | 'probeDown' | 'low' | 'notChecked' | 'ok';
  readonly params?: Readonly<Record<string, string | number>>;
}

/**
 * The sentence at the top. It prefers what the system already measures (the status page's storage probe and its disk
 * check, which run every ten minutes) over the screen's own manual check, and says "not checked yet" only when neither
 * has anything to say.
 */
export function verdictOf(
  storage: FileStorage,
  checks: readonly SystemCheck[] | undefined,
): StorageVerdict {
  const main = storage.disks.find((d) => d.name === storage.defaultDisk);
  if (main && !main.complete) return { level: 'down', code: 'unfinished' };
  if (main?.lastCheck && !main.lastCheck.ok)
    return { level: 'down', code: 'checkFailed' };
  const probe = checks?.find((c) => c.key === 'storage');
  if (probe && probe.level !== 'ok')
    return { level: probe.level, code: 'probeDown' };
  const disk = checks?.find((c) => c.key === 'disk');
  if (main?.driver === 'fs' && disk && disk.level !== 'ok')
    return {
      level: disk.level,
      code: 'low',
      params: {
        percent: Number(disk.params?.percent ?? 0),
        gigabytes: Number(disk.params?.gigabytes ?? 0),
      },
    };
  if (!probe && !main?.lastCheck) return { level: 'warn', code: 'notChecked' };
  return { level: 'ok', code: 'ok' };
}
