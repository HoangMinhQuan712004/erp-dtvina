/** Set by a short form's toolbar: the scan box in it reads and looks as on the short mocks. */
import { createContext, useContext } from 'react';

export const ShortScanContext = createContext(false);
export const useShortScan = (): boolean => useContext(ShortScanContext);
