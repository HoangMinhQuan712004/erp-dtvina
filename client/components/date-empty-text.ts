import { createContext } from 'react';

/** What an empty date box says on a screen that wants words ("Chọn ngày") in place of the date pattern. */
export const DateEmptyText = createContext<string | undefined>(undefined);
