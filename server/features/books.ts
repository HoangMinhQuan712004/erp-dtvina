/**
 * What the accounting rules ask about a switched-off Kế toán: whether it is off, and the fiscal year a voucher of its day
 * then opens by itself (the posting path does the same, providers/accounting.ts).
 */
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection } from '@nocobase/db';

import { ensureFiscalYearFor } from '../accounting/fiscal-year.js';
import { documentRegistryToken } from '../documents/registry.js';
import { featuresServiceToken } from './service.js';

export interface BooksSwitch {
  readonly booksOff: (tx?: DatabaseConnection) => Promise<boolean>;
  /** Whether entry uses the short forms (`fullEntry` closed). */
  readonly shortForms: (tx?: DatabaseConnection) => Promise<boolean>;
  readonly openYear: (tx: DatabaseConnection, day: string) => Promise<void>;
}

export function booksSwitch(container: Application['container']): BooksSwitch {
  return {
    booksOff: async (tx) =>
      container.has(featuresServiceToken) &&
      (await container.resolve(featuresServiceToken).closed(tx)).has(
        'accounting',
      ),
    shortForms: async (tx) =>
      container.has(featuresServiceToken) &&
      (await container.resolve(featuresServiceToken).closed(tx)).has(
        'fullEntry',
      ),
    openYear: async (tx, day) => {
      const type = container.resolve(documentRegistryToken).get('fiscalYear');
      if (type) await ensureFiscalYearFor(tx, type, day);
    },
  };
}
