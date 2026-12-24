import { createContext } from 'react';

/** Set around a picker that on a phone shows no clear button: its list offers this choice to take the value away. */
export const PickerNoneContext = createContext<string | undefined>(undefined);
