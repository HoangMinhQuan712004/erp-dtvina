import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Where a type's step rule says its refusal belongs (`ProcessRuleVerdict.field`, in the notation of
 * `fieldLocation` in `server/documents/values.ts`).
 *
 * The lifecycle turns a refusal into a blocker of `source`, `kind`, `code` and `message` only, so the field would be lost on
 * its way to the API. A step fired through `ProcessService.fire` runs inside `collectRuleLocations`; the engine notes the field
 * of each refusal there, by its `code`, and the service reads it back when it turns the lifecycle's error into the
 * document error the API answers with. Outside a run (the "can this step be taken" read behind a disabled button) nothing is
 * collected, and the button shows the message as before.
 */
const store = new AsyncLocalStorage<Map<string, string>>();

/** Runs `work`, collecting the field of every refusal its rules give. */
export function collectRuleLocations<T>(
  locations: Map<string, string>,
  work: () => Promise<T>,
): Promise<T> {
  return store.run(locations, work);
}

/** Called by the engine for each refusal that names a field. */
export function noteRuleLocation(code: string, field: string): void {
  store.getStore()?.set(code, field);
}
