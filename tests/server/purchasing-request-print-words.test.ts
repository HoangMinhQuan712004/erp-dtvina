// A finished material request prints the word of its purpose, not the generic "Hoàn thành".
import { describe, expect, it } from 'vitest';

import { documentData } from '../../server/print/dto.js';
import { materialRequestType } from '../../server/purchasing/request-types.js';

const type = materialRequestType();
const labels = {
  status: { completed: 'Hoàn thành', approved: 'Đã duyệt' },
  completed: {
    purchase: 'Đã nhận đủ',
    transfer: 'Đã chuyển đủ',
    issue: 'Đã xuất đủ',
  },
};
const printed = (status: string, purpose: string) =>
  documentData({
    type,
    record: { id: 'r', status, purpose, lines: {} } as never,
    refs: { users: {}, units: {}, catalogs: {} } as never,
    labels,
  }).status;

describe('the status a material request prints', () => {
  it('says what finishing means for the purpose, and only when finished', () => {
    expect(printed('completed', 'transfer')).toMatchObject({
      label: 'Đã chuyển đủ',
    });
    expect(printed('completed', 'issue')).toMatchObject({
      label: 'Đã xuất đủ',
    });
    expect(printed('approved', 'transfer')).toMatchObject({
      label: 'Đã duyệt',
    });
  });
});
