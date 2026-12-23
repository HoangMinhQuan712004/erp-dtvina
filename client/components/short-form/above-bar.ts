import { createContext, type ReactNode } from 'react';

/** What a drawer puts between a short form's body and its bar ("Gửi đi sẽ qua ai"); the form only draws it. */
export const AboveBarContext = createContext<ReactNode>(null);

/** What a drawer puts at the left end of the bar ("Trả lại việc", mockup dv-q17). */
export const FootStartContext = createContext<ReactNode>(null);
