// The trail of a record names a chosen catalog record and reads amounts the way the page does: the owner found
// "đã đổi Mẫu thuế và phí từ (trống) sang 1a8b485b-…" and "Cộng tiền hàng từ 73250000 sang 80575000" (2026-12-21).
import { describe, expect, it } from 'vitest';

import {
  activityLines,
  type RecordActivity,
} from '../../client/components/record-page/model.ts';
import viVN from '../../client/locales/vi-VN.ts';

type Tree = { readonly [key: string]: Tree | string };

function translate(key: string, options: Record<string, unknown> = {}): string {
  let node: Tree | string | undefined = viVN as unknown as Tree;
  for (const part of key.split('.'))
    node = typeof node === 'object' ? node[part] : undefined;
  const text =
    typeof node === 'string' ? node : String(options.defaultValue ?? key);
  return text.replace(/\{\{(\w+)\}\}/gu, (_all, name: string) =>
    String(options[name] ?? ''),
  );
}

const template = '1a8b485b-57b9-4561-885b-4dc3b9bb51aa';

function update(
  fields: Record<string, { from: unknown; to: unknown }>,
): RecordActivity {
  return {
    action: 'record.update',
    actor: { type: 'user', name: 'Lan' },
    changes: { fields },
    names: { [template]: 'Thuế GTGT 10%' },
  } as unknown as RecordActivity;
}

describe('the values of a change in the trail', () => {
  it('names a catalog record by its name, not its id', () => {
    const [line] = activityLines(
      update({ taxesAndCharges: { from: null, to: template } }),
      translate,
      () => 'Mẫu thuế và phí',
      undefined,
      'vi-VN',
    );
    expect(line?.text).toContain('Thuế GTGT 10%');
    expect(line?.text).not.toContain(template);
  });

  it('groups the thousands of an amount, numbers and decimal texts alike', () => {
    const [line] = activityLines(
      update({ grandTotal: { from: '73250000.00', to: 80575000 } }),
      translate,
      () => 'Tổng cộng',
      undefined,
      'vi-VN',
    );
    expect(line?.text).toContain('73.250.000');
    expect(line?.text).toContain('80.575.000');
  });

  it('reads an amount kept as text as a number when the other side is one, and leaves a tax id alone', () => {
    const [, taxes] = activityLines(
      update({
        grandTotal: { from: '73250000.00', to: 80575000 },
        totalTaxes: { from: '7325000', to: 5860000 },
        taxId: { from: '3600123456', to: '3600123457' },
      }),
      translate,
      (name) => name,
      undefined,
      'vi-VN',
    ).slice(0, 2);
    expect(taxes?.text).toContain('7.325.000');
    const [, , taxId] = activityLines(
      update({
        grandTotal: { from: 1, to: 2 },
        totalTaxes: { from: 1, to: 2 },
        taxId: { from: '3600123456', to: '3600123457' },
      }),
      translate,
      (name) => name,
      undefined,
      'vi-VN',
    );
    expect(taxId?.text).toContain('3600123456');
  });

  it('reads a print as "đã in theo mẫu …", not "đã làm: In"', () => {
    const [line] = activityLines(
      {
        action: 'print.render',
        actor: { type: 'user', name: 'Lan' },
        changes: { details: { template: 'Báo giá' } },
      } as unknown as RecordActivity,
      translate,
      (name) => name,
    );
    expect(line?.text).toBe('đã in theo mẫu Báo giá');
  });
});
