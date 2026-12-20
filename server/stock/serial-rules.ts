import type { DocumentRules } from '../documents/rules.js';
import { stockError } from './errors.js';

/**
 * The rules of `serialNo` (serial_no.py 86 to 136, `STOCK_MANAGED_FIELDS`): a serial is made and moved by the vouchers, never by hand,
 * and it is not deleted (its moves are the history of a thing that was bought). The list and the page read it; a person writes nothing
 * on it. What the system writes goes straight to the table (stock/serials.ts), so these rules only meet the API.
 */
export function serialNoRules(): DocumentRules {
  const refuse = (): never => {
    throw stockError(
      'ACCOUNTING_STOCK_SERIAL_MANAGED',
      'Serial numbers are made and moved by stock vouchers: enter them on the line of a receipt.',
      'name',
    );
  };
  return {
    beforeCreate: () => Promise.resolve(refuse()),
    beforeUpdate: () => Promise.resolve(refuse()),
    beforeRemove: () => Promise.resolve(refuse()),
  };
}
