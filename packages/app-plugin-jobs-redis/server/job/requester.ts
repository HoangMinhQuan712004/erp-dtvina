/**
 * Who asked for a job, recorded when it is queued so the failed-jobs list can say whose work it was (never the
 * payload). The application registers one resolver at boot (`setJobRequester`); it answers the id of the person on
 * whose request the code is running, and undefined for work nobody asked for (a schedule, a sweep).
 */
export type JobRequesterResolver = () => string | undefined;

let resolver: JobRequesterResolver | undefined;

export function setJobRequester(next: JobRequesterResolver | undefined): void {
  resolver = next;
}

/** The requester of the code running now; a failing resolver never stops a job from being queued. */
export function currentJobRequester(): string | undefined {
  try {
    const id = resolver?.();
    return id ? id.slice(0, 64) : undefined;
  } catch {
    return undefined;
  }
}
