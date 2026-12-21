import type { DatabaseConnection } from '@nocobase/db';

import type { FeatureKey } from './manifest.js';

/**
 * Whether a part is off, asked from code that holds a transaction and no container (the writers of company settings and of the valuation
 * method). The features provider says how it is read; with no provider (a unit test) nothing is off. Same shape as `onRepostQueued`.
 */
type Off = (tx: DatabaseConnection, key: FeatureKey) => Promise<boolean>;
let gate: Off | undefined;

export const setFeatureGate = (next: Off | undefined): void => {
  gate = next;
};

export const featureIsOff = async (
  tx: DatabaseConnection,
  key: FeatureKey,
): Promise<boolean> => (gate ? gate(tx, key) : false);
