/**
 * Application change (.agents/rules/performance.md, "Opening a record in one round"): `collections.get(name)` of
 * `@nocobase/db` answered with a `structuredClone` of the whole definition on every call, which was more than a third of
 * the server's time when a record was opened (CPU profile, 26/12/2026; SQLite runs on the one thread, so it held
 * everybody). While a `GET` is answered, a definition is now copied once, frozen, and that copy is returned until the
 * definition is read again. A write, a job, a command and a seed get their own copy as before, so none of them can fail
 * on a frozen value. `getResolution`, `getPhysical` and `scan` always answer copies.
 */
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { requestTelemetryStore } from '../telemetry/request-store.js';

interface Registry {
  get(name: string): Promise<unknown>;
  getResolutionInternal(
    name: string,
  ): Promise<{ readonly collection: object } | undefined>;
}

const copies = new WeakMap<object, object>();
const patched = new WeakSet<object>();

function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const part of Object.values(value)) freeze(part);
  }
  return value;
}

export function shareCollectionReads(registry: object): void {
  const prototype = Object.getPrototypeOf(registry) as Registry;
  // A later `@nocobase/db` without this shape keeps its own behaviour.
  if (
    patched.has(prototype) ||
    typeof prototype.getResolutionInternal !== 'function'
  )
    return;
  patched.add(prototype);
  prototype.get = async function get(this: Registry, name: string) {
    const found = await this.getResolutionInternal(name);
    if (!found) return undefined;
    if (!requestTelemetryStore.getStore()?.reading)
      return structuredClone(found.collection);
    let copy = copies.get(found.collection);
    if (!copy)
      copies.set(
        found.collection,
        (copy = freeze(structuredClone(found.collection))),
      );
    return copy;
  };
}

export default class CollectionReadCacheProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/collection-read-cache';

  override boot(): Promise<void> {
    shareCollectionReads(
      this.app.container.resolve(databaseManagerToken).connection().collections,
    );
    return Promise.resolve();
  }
}
