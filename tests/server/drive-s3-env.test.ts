import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveStandaloneAppRuntime } from '@nocobase/app-server/node';
import appRuntime from '../../server/runtime.ts';

async function driveWith(env: Record<string, string>) {
  const resolved = await resolveStandaloneAppRuntime(appRuntime, {
    rootDir: fileURLToPath(new URL('../..', import.meta.url)),
    configPath: fileURLToPath(
      new URL('./fixtures/empty-config.yml', import.meta.url),
    ),
    env: { AUTH_SECRET: 'test-auth-secret-at-least-32-characters', ...env },
  });
  return resolved.config.get('drive') as {
    default: string;
    disks: Record<string, Record<string, unknown>>;
  };
}

describe('the s3 disk and the default disk come from the environment', () => {
  it('keeps the local disk as the default and the s3 disk empty without variables', async () => {
    const drive = await driveWith({});
    expect(drive.default).toBe('local');
    expect(drive.disks.s3?.bucket).toBe('');
  });

  it('configures s3 for an S3-compatible store from S3_* and DRIVE_DEFAULT', async () => {
    const drive = await driveWith({
      DRIVE_DEFAULT: 's3',
      S3_ENDPOINT: 'http://storage:9000',
      S3_BUCKET: 'erp-files',
      S3_REGION: 'us-east-1',
      S3_ACCESS_KEY_ID: 'key-id',
      S3_SECRET_ACCESS_KEY: 'key-secret',
      S3_FORCE_PATH_STYLE: 'true',
      S3_SUPPORTS_ACL: 'false',
    });
    expect(drive.default).toBe('s3');
    expect(drive.disks.s3).toMatchObject({
      driver: 's3',
      endpoint: 'http://storage:9000',
      bucket: 'erp-files',
      region: 'us-east-1',
      forcePathStyle: true,
      supportsACL: false,
      visibility: 'private',
      credentials: { accessKeyId: 'key-id', secretAccessKey: 'key-secret' },
    });
    expect(drive.disks.local?.driver).toBe('fs');
  });
});
