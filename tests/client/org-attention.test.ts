import { describe, expect, it } from 'vitest';

import { attentionOf } from '../../client/pages/settings/organization/overview/children-model.js';
import { stuckHintOf } from '../../client/pages/settings/organization/overview/stuck-model.js';
import type { OrgUnitRow } from '../../client/pages/settings/organization/model.js';

const unit = (patch: Partial<OrgUnitRow>): OrgUnitRow =>
  ({
    id: 'u',
    title: 'U',
    active: true,
    effective: true,
    head: { id: 'h', name: 'Head' },
    memberCount: 3,
    subtreeMemberCount: 3,
    ...patch,
  }) as OrgUnitRow;

describe('attentionOf (Cần xem column of Đơn vị con)', () => {
  it('lists what to look at, most pressing first, from local marks and server flags', () => {
    const flags = new Map([['u', ['noDisp', 'noRecv'] as const]]);
    expect(
      attentionOf(unit({ head: null, subtreeMemberCount: 0 }), flags),
    ).toEqual(['noHead', 'noRecv', 'noDisp', 'empty']);
  });

  it('asks nothing of a healthy unit, an archived one or one out of effect', () => {
    expect(attentionOf(unit({}), undefined)).toEqual([]);
    expect(attentionOf(unit({ active: false, head: null }), undefined)).toEqual(
      [],
    );
    expect(
      attentionOf(unit({ effective: false, head: null }), undefined),
    ).toEqual([]);
  });
});

describe('stuckHintOf (M1 on a unit overview)', () => {
  const answer = {
    documents: 6,
    units: 3,
    items: [
      { unitId: 'a', title: 'A', documents: 1, reasons: ['noReceiver'] },
      {
        unitId: 'b',
        title: 'B',
        documents: 3,
        reasons: ['approverDisabled', 'noHead'],
      },
      { unitId: 'x', title: 'X', documents: 9, reasons: ['noHead'] },
      {
        unitId: null,
        title: null,
        documents: 4,
        reasons: ['approverDisabled'],
      },
    ],
  } as const;

  it('takes the unit of the branch with most documents, a missing head first among its reasons', () => {
    expect(stuckHintOf(answer, new Set(['a', 'b']))).toEqual({
      unitId: 'b',
      title: 'B',
      documents: 3,
      reason: 'noHead',
      others: 1,
    });
  });

  it('leaves out units outside the branch and documents that name no unit', () => {
    expect(stuckHintOf(answer, new Set(['zzz']))).toBeUndefined();
  });
});
