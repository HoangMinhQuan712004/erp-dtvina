// The HTTP client of tests/server/file-transfer-performance.test.ts, in its own process so that what it sends and
// receives is not counted in the server's memory. It answers each IPC message { id, op, ... } with { id, reply }.
import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { Agent, request } from 'node:http';
import process from 'node:process';

const agent = new Agent({ keepAlive: true, maxSockets: 64 });

function collect(response) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    let bytes = 0;
    let head = '';
    response.on('data', (chunk) => {
      bytes += chunk.length;
      hash.update(chunk);
      if (head.length < 4096) head += chunk.toString('utf8', 0, 4096);
    });
    response.on('end', () =>
      resolve({
        status: response.statusCode ?? 0,
        headers: response.headers,
        bytes,
        sha256: hash.digest('hex'),
        text: head,
      }),
    );
    response.on('error', reject);
  });
}

function upload({ port, path, headers, file }) {
  const boundary = `----erp2${randomUUID().replaceAll('-', '')}`;
  const preamble = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`,
  );
  const epilogue = Buffer.from(`\r\n--${boundary}--\r\n`);
  return new Promise((resolve, reject) => {
    const outgoing = request(
      {
        host: '127.0.0.1',
        port,
        method: 'POST',
        path,
        agent,
        headers: {
          ...headers,
          'content-type': `multipart/form-data; boundary=${boundary}`,
          'content-length': String(
            preamble.length + file.size + epilogue.length,
          ),
        },
      },
      (response) => collect(response).then(resolve, reject),
    );
    // A server that answers 413 at once may close the socket while the body is still being sent.
    outgoing.on('error', (error) =>
      error.code === 'EPIPE' || error.code === 'ECONNRESET'
        ? undefined
        : reject(error),
    );
    outgoing.write(preamble);
    const source = createReadStream(file.path);
    source.on('error', reject);
    source.on('end', () => outgoing.end(epilogue));
    source.pipe(outgoing, { end: false });
  });
}

function get({ port, path, headers }) {
  return new Promise((resolve, reject) => {
    const outgoing = request(
      { host: '127.0.0.1', port, method: 'GET', path, agent, headers },
      (response) => collect(response).then(resolve, reject),
    );
    outgoing.on('error', reject);
    outgoing.end();
  });
}

process.on('message', (message) => {
  const work = message.op === 'upload' ? upload(message) : get(message);
  work.then(
    (reply) => process.send({ id: message.id, reply }),
    (error) => process.send({ id: message.id, error: String(error) }),
  );
});
