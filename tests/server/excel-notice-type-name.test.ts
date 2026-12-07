import { describe, expect, it } from 'vitest';

import { ExcelNotifier } from '../../server/excel/notify.js';
import type { ExcelNotice, ExcelTask } from '../../server/excel/service.js';

/**
 * The Inbox message of an import started through the API (no title from a page) names the catalog in the reader's
 * language: "Khách hàng", never the type key "customer".
 */
async function sentTitle(locale: string): Promise<string> {
  const sent: { messages: Record<string, { title: string }> }[] = [];
  const notifier = new ExcelNotifier({
    notifications: () =>
      ({
        send: async (message: (typeof sent)[number]) => {
          sent.push(message);
        },
      }) as never,
    inbox: 'inbox',
    locale,
    // The server's own words do not know the catalog; the client's locale files do.
    translator: async () => (key: string, vars?: Record<string, string>) =>
      key === 'excel.notices.importDone.title'
        ? `Import #${vars?.seq}: ${vars?.type}`
        : key,
  });
  const task = {
    id: 't66',
    userId: 'u1',
    kind: 'import',
    status: 'completed',
    typeKey: 'customer',
    seq: 66,
    counts: {},
  } as unknown as ExcelTask;
  const notice: ExcelNotice = {
    task,
    typeTitle: 'customer',
    typeTitleKey: 'catalogs.types.customer',
  };
  await notifier.send(notice);
  return sent[0]!.messages['inbox']!.title;
}

describe('the type name in an Excel notice', () => {
  it('is the Vietnamese catalog name, not the table key', async () => {
    expect(await sentTitle('vi-VN')).toBe('Import #66: Khách hàng');
  });

  it('follows the reader language', async () => {
    expect(await sentTitle('en-US')).toBe('Import #66: Customer');
  });
});
