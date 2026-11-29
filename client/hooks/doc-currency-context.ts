import { createContext } from 'react';

/**
 * The currency a document's amounts are in (B17). Kept apart from the provider so the provider file exports only a component.
 * Left out, the company's currency is meant.
 */
export const DocCurrency = createContext<string | undefined>(undefined);
