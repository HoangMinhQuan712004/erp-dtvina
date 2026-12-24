import { createContext } from 'react';

/**
 * Who a document waiting for approval waits for, said by name ("Chờ bạn duyệt", "Chờ Nguyễn Văn An duyệt"). The head of
 * a record's page provides it, and whichever badge there says `review` says that instead.
 */
export const WaitingForContext = createContext('');
