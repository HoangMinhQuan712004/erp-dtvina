// Copies the object-store bucket to a directory and back, and lists it. Used by backup.sh and restore.sh, which run it
// inside the application image (the AWS SDK is already there; nothing is installed on the machine):
//
//   docker run --rm --network <net> -e S3_ENDPOINT -e S3_BUCKET -e S3_ACCESS_KEY_ID -e S3_SECRET_ACCESS_KEY \
//     -v bucket-copy.mjs:/bucket-copy.mjs:ro -v <dir>:/data <image> node /bucket-copy.mjs pull|push|list [/data/files]
//
// pull <dir>   downloads every object to <dir>/<key>
// push <dir>   creates the bucket when it is missing and uploads every file under <dir> with the key = relative path
// list         downloads nothing; reads each object and prints its manifest line
// Every mode prints one manifest line per object on stdout, sorted: `<sha256> <bytes> <key>`; progress goes to stderr.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [mode, directory] = process.argv.slice(2);
const need = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'].filter((name) => !process.env[name]);
if (need.length || !['pull', 'push', 'list'].includes(mode) || (mode !== 'list' && !directory)) {
  console.error(`usage: bucket-copy.mjs pull|push <dir> | list   (env missing: ${need.join(', ') || 'none'})`);
  process.exit(2);
}
const requireFrom = createRequire('/app/dist/package.json');
const { S3Client, ListObjectsV2Command, GetObjectCommand, PutObjectCommand, CreateBucketCommand, HeadBucketCommand } = requireFrom('@aws-sdk/client-s3');
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION ?? 'us-east-1',
  forcePathStyle: true,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY },
});
const Bucket = process.env.S3_BUCKET;
const lines = [];
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');

if (mode === 'push') {
  try {
    await s3.send(new HeadBucketCommand({ Bucket }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket }));
  }
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const file of walk(directory)) {
    const body = readFileSync(file);
    const Key = path.relative(directory, file).split(path.sep).join('/');
    await s3.send(new PutObjectCommand({ Bucket, Key, Body: body, ContentLength: body.length }));
    lines.push(`${sha(body)} ${body.length} ${Key}`);
  }
} else {
  let token;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket, ContinuationToken: token }));
    for (const item of page.Contents ?? []) {
      const response = await s3.send(new GetObjectCommand({ Bucket, Key: item.Key }));
      const body = Buffer.from(await response.Body.transformToByteArray());
      if (mode === 'pull') {
        const target = path.join(directory, item.Key);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, body);
      }
      lines.push(`${sha(body)} ${body.length} ${item.Key}`);
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
}
console.error(`${mode}: ${lines.length} objects`);
// Sorted by key (the third field) in plain code-point order so two runs compare byte for byte.
lines.sort((a, b) => {
  const [ka, kb] = [a.split(' ').slice(2).join(' '), b.split(' ').slice(2).join(' ')];
  return ka < kb ? -1 : ka > kb ? 1 : 0;
});
process.stdout.write(lines.map((line) => `${line}\n`).join(''));
