// The trail of a record reads "đã gửi báo giá cho a@x, b@y" for an email sent from it (quotation and request for quotation), not
// "đã đổi Đã gửi cho (trống) sang …".
import { describe, expect, it } from 'vitest';

import { activityLines, type RecordActivity } from '../../client/components/record-page/model.ts';
import viVN from '../../client/locales/vi-VN.ts';

type Tree = { readonly [key: string]: Tree | string };

/** The real Vietnamese words, with the `{{name}}` holes filled the way i18next does. */
function translate(key: string, options: Record<string, unknown> = {}): string {
  let node: Tree | string | undefined = viVN as unknown as Tree;
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined;
  const text = typeof node === 'string' ? node : String(options.defaultValue ?? key);
  return text.replace(/\{\{(\w+)\}\}/gu, (_all, name: string) => String(options[name] ?? ''));
}

function row(what: string, to: string): RecordActivity {
  return {
    action: 'record.emailSent',
    actor: { type: 'user', name: 'Lan' },
    changes: { details: { what, to } },
  } as unknown as RecordActivity;
}

describe('the activity row of a sent email', () => {
  it('reads as one sentence naming the file and the addresses', () => {
    const [line] = activityLines(row('quotation', 'a@x.test, b@y.test'), translate, (name) => name);
    expect(line?.text).toBe('đã gửi báo giá cho a@x.test, b@y.test');
    const [asked] = activityLines(row('requestForQuotation', 'c@z.test'), translate, (name) => name);
    expect(asked?.text).toBe('đã gửi yêu cầu báo giá cho c@z.test');
  });
});
