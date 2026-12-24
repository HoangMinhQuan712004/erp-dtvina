/**
 * What the rules below the services ask about "Ô nhập đầy đủ" (`fullEntry`): the settings a short form no longer shows are
 * read as fixed values, whatever the row holds (.agents/rules/features.md). The features provider wires the reader at
 * start-up; without one (a unit test of a rule) nothing is closed.
 */
import type { DatabaseConnection } from '@nocobase/db';

import type { Closed } from './closed.js';

type Reader = (connection: DatabaseConnection) => Promise<Closed>;

let reader: Reader | undefined;

export function useClosedReader(next: Reader): () => void {
  reader = next;
  return () => {
    if (reader === next) reader = undefined;
  };
}

/** Pass the transaction when inside one: SQLite holds one connection. */
export const closedNow = async (
  connection: DatabaseConnection,
): Promise<Closed | undefined> => reader?.(connection);

export const isShortEntry = async (
  connection: DatabaseConnection,
): Promise<boolean> =>
  (await closedNow(connection))?.has('fullEntry') ?? false;
