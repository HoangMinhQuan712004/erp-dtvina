import { createContext, type ReactNode } from 'react';

/** What a drawer puts between a short form's body and its bar ("Gửi đi sẽ qua ai"); the form only draws it. */
export const AboveBarContext = createContext<ReactNode>(null);
