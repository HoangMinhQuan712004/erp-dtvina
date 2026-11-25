import { createContext, useContext } from 'react';

export const TablePlaceContext = createContext(0);

/** The width of the place the table draws in, in px (0 before it is measured); for cells with a compact form. */
export function useTablePlace(): number {
  return useContext(TablePlaceContext);
}
