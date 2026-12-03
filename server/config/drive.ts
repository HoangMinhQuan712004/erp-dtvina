import {
  defineAppConfig,
  envBoolean,
  envString,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import type { AppDriveConfig } from '@nocobase/drive';

/**
 * Two disks: `local` (the storage directory, development) and `s3` (any S3-compatible object store, RustFS in the
 * Docker setup; .agents/rules/files.md). Which one stores new files is `drive.default`, set by DRIVE_DEFAULT; the `s3`
 * disk is configured by the S3_* variables, so one image serves every environment and only the address and the keys
 * change. The `s3` disk stays inert while S3_BUCKET is empty (the host drops its placeholder), so a development
 * checkout without these variables runs on `local` exactly as before.
 */
const drive: AppConfigFactory<AppDriveConfig> = defineAppConfig({
  defaults: ({ paths }) => {
    const disks: AppDriveConfig['disks'] = {
      local: {
        driver: 'fs',
        location: paths.storage(),
        visibility: 'private',
      },
      s3: {
        driver: 's3',
        bucket: '',
        region: 'us-east-1',
        forcePathStyle: false,
        supportsACL: true,
        credentials: {},
        visibility: 'private',
      },
    };
    return {
      default: 'local',
      disks,
    };
  },
  env: {
    DRIVE_DEFAULT: envString('default', {
      description:
        'The disk new files are stored on: local (the storage directory) or s3 (the S3_* object store).',
      required: false,
    }),
    S3_ENDPOINT: envString('disks.s3.endpoint', {
      description:
        'S3 API address of the object store, such as http://storage:9000 for RustFS in the Docker setup; leave out for Amazon S3.',
      required: false,
    }),
    S3_BUCKET: envString('disks.s3.bucket', {
      description:
        'Bucket that holds the stored files; the s3 disk is inactive while it is empty.',
      required: false,
    }),
    S3_REGION: envString('disks.s3.region', {
      description: 'Signing region of the bucket (us-east-1 for RustFS).',
      required: false,
    }),
    S3_ACCESS_KEY_ID: envString('disks.s3.credentials.accessKeyId', {
      description: 'Access key id of the object store.',
      required: false,
    }),
    S3_SECRET_ACCESS_KEY: envString('disks.s3.credentials.secretAccessKey', {
      description: 'Secret access key of the object store.',
      secret: true,
      required: false,
    }),
    S3_FORCE_PATH_STYLE: envBoolean('disks.s3.forcePathStyle', {
      description:
        'Address the bucket in the path (http://host/bucket) instead of the host name; true for RustFS and MinIO.',
      required: false,
    }),
    S3_SUPPORTS_ACL: envBoolean('disks.s3.supportsACL', {
      description:
        'Whether object ACLs are used; false for RustFS and most compatible stores.',
      required: false,
    }),
  },
});

export default drive;
