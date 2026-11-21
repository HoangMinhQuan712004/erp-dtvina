/**
 * A separate operating-system process that uses the plugin through the real concurrency service, as one application
 * instance would. MODE=contend runs ROUNDS critical sections on NAME and reports overlaps it saw; MODE=hold takes NAME
 * and then waits to be killed, standing in for a crashed holder.
 */
import { Redis } from 'ioredis';

import {
  REDIS_CLIENT_AUTH,
  REDIS_HOST,
  REDIS_PORT,
  redisEntry,
  startHarness,
} from '../helpers/harness.js';

const mode = process.env.MODE;
const namespace = process.env.NAMESPACE!;
const name = process.env.NAME!;
const ttl = process.env.TTL === undefined ? undefined : Number(process.env.TTL);

const harness = await startHarness({
  default: 'shared',
  backends: {
    shared: redisEntry(namespace, ttl === undefined ? {} : { ttl }),
  },
});
const manager = await harness.service.getManager();

if (mode === 'hold') {
  const lock = await manager.createLock(name);
  await lock.lock();
  process.stdout.write('held\n');
  setInterval(() => undefined, 1000);
} else {
  const rounds = Number(process.env.ROUNDS);
  const inside = process.env.INSIDE_KEY!;
  const counter = process.env.COUNTER_KEY!;
  const data = new Redis({
    host: REDIS_HOST,
    port: REDIS_PORT,
    ...REDIS_CLIENT_AUTH,
  });
  const executor = await manager.createSynchronous(name);
  let overlaps = 0;
  for (let round = 0; round < rounds; round += 1)
    await executor.run(async () => {
      if ((await data.incr(inside)) !== 1) overlaps += 1;
      // A deliberately non-atomic read-modify-write: only mutual exclusion keeps the count exact.
      const value = Number((await data.get(counter)) ?? 0);
      await new Promise((resolve) => setTimeout(resolve, Math.random() * 3));
      await data.set(counter, String(value + 1));
      await data.decr(inside);
    });
  await data.quit();
  await harness.shutdown();
  process.stdout.write(`${JSON.stringify({ overlaps })}\n`);
}
