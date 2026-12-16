import { featuresServiceToken, type FeaturesService } from './service.js';

interface Container {
  has(token: typeof featuresServiceToken): boolean;
  resolve(token: typeof featuresServiceToken): FeaturesService;
}

/**
 * The work of a scheduled job, skipped while its part is switched off. Asked at each run, so a toggle counts without a
 * restart, in every process.
 */
export function unlessOff<A extends unknown[]>(
  container: object,
  job: string,
  execute: (...args: A) => Promise<void>,
): (...args: A) => Promise<void> {
  const services = container as Container;
  return async (...args: A) => {
    if (
      services.has(featuresServiceToken) &&
      (await services.resolve(featuresServiceToken).isOff(job))
    )
      return;
    await execute(...args);
  };
}
