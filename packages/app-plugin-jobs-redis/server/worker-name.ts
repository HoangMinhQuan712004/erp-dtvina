import { hostname } from 'node:os';

/** Names this process's BullMQ workers so the inspector can tell which process a worker connection belongs to. */
export function workerName(): string {
  return `${hostname()}:${String(process.pid)}`;
}
