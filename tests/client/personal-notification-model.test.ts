import { describe, expect, it } from 'vitest';

import {
  changesFor,
  currentMode,
  noisiest,
  perDayNow,
  type Kind,
  type KindFigure,
} from '../../client/pages/me/notification-model.js';

const kind = (id: string, group: string, channels: Kind['channels']): Kind => ({
  id,
  group,
  category: group,
  name: id,
  trigger: id,
  channels,
});
const on = { required: false, enabled: true };
const off = { required: false, enabled: false };
const fixed = { required: true, enabled: true };
const figure = (id: string, push: [number, number], email = 0): KindFigure => ({
  kind: id,
  inbox: { sent: push[0], opened: push[1] },
  push: { sent: push[0], opened: push[1] },
  email: { sent: email, opened: null },
});

const kinds = [
  kind('work', 'assignment', { inbox: on, push: on, email: on }),
  kind('chatter', 'record', { inbox: on, push: on, email: on }),
  kind('must', 'system', { inbox: fixed, push: fixed, email: off }),
];

describe('the ways of receiving', () => {
  it('turns everything on, only work, or only what must stay, and never touches what cannot be turned off', () => {
    expect(changesFor('everything', kinds)).toEqual([
      { kind: 'must', channel: 'email', enabled: true },
    ]);
    expect(changesFor('mine', kinds)).toEqual([
      { kind: 'chatter', channel: 'push', enabled: false },
      { kind: 'chatter', channel: 'email', enabled: false },
    ]);
    // The channels that cannot be turned off are never in the list of changes.
    expect(
      changesFor('minimal', kinds).filter(
        (change) => change.channel === 'push' && change.kind === 'must',
      ),
    ).toEqual([]);
  });

  it('names the mode the switches amount to, and Custom when they match none', () => {
    const everything = kinds.map((item) =>
      item.id === 'must'
        ? kind('must', 'system', { inbox: fixed, push: fixed, email: on })
        : item,
    );
    expect(currentMode(everything)).toBe('everything');
    expect(currentMode(kinds)).toBe('custom');
    const mine = [
      kind('work', 'assignment', { inbox: on, push: on, email: on }),
      kind('chatter', 'record', { inbox: on, push: off, email: off }),
    ];
    expect(currentMode(mine)).toBe('mine');
  });
});

describe('the one noisy kind', () => {
  it('picks the kind pushed most and opened least, and says how many a day remain after quieting it', () => {
    const figures = [figure('work', [60, 40]), figure('chatter', [186, 9], 30)];
    const noisy = noisiest(kinds, figures);
    expect(noisy?.kind.id).toBe('chatter');
    expect(noisy).toMatchObject({ sent: 186, opened: 9 });
    expect(noisy?.changes).toEqual([
      { kind: 'chatter', channel: 'push', enabled: false },
      { kind: 'chatter', channel: 'email', enabled: false },
    ]);
    // 60 + 186 pushed and 30 emailed in 30 days now; the chatter's 186 + 30 leave.
    expect(perDayNow(kinds, figures)).toBeCloseTo((60 + 186 + 30) / 30);
    expect(noisy?.after).toBeCloseTo(60 / 30);
  });

  it('offers nothing when too few were sent to judge, when most are opened, or without figures', () => {
    expect(noisiest(kinds, [figure('chatter', [20, 0])])).toBeNull();
    expect(noisiest(kinds, [figure('chatter', [100, 60])])).toBeNull();
    expect(noisiest(kinds, [])).toBeNull();
  });
});
