// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { story } from './manufacturing-material-gl-cases.js';
import { worldFor } from './manufacturing-material-world.js';

/**
 * Sản xuất đợt 3 và 5, the books of a company on TT 99/2025 (chart vn_tt99_2025). The basis of each entry is in
 * docs/design/san-xuat-fields/dot-5-nhap-thanh-pham.md ("Căn cứ thông tư của các bút toán"):
 *   issue of material to the workshop     no entry (the workshop's stock is still on 152)
 *   material used (consumption, entry)    Nợ TK 621 / Có TK 152            (TT99 TK 621, khoản 3.a)
 *   finished goods in                     Nợ TK 155 / Có TK 154            (TT99 TK 155, khoản 3.1; TK 154, khoản 6.h)
 *   return of the unused to the store     no entry (it never left 152)
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('TT99: each paper enters Nợ 621 / Có 152 for what is used and Nợ 155 / Có 154 for what is made; the issue and the return enter nothing', async ({
  app,
  testApp,
}) => {
  const steps = await story(app, await worldFor('vn_tt99_2025')(app, testApp));
  const by = Object.fromEntries(steps.map((step) => [step.paper, step.lines]));
  // 1. The transfer of 5 and 7 to the workshop (both on 152): nothing.
  expect(by.transfer).toEqual([]);
  // 2. The consumption paper of 1 of the first material at 1,000.
  expect(by.consumption).toEqual(['Có 152 1000', 'Nợ 621 1000'].sort());
  // 3. The first entry of 10: materials 2 and 3 (2,000 and 3,000) and the 1,000 of the consumption paper make 6,000 of finished goods.
  expect(by['entry 1']).toEqual(
    [
      'Có 152 2000',
      'Nợ 621 2000',
      'Có 152 3000',
      'Nợ 621 3000',
      'Nợ 155 6000',
      'Có 154 6000',
    ].sort(),
  );
  // 4. The second entry of 10: 5,000 of materials, 5,000 of finished goods.
  expect(by['entry 2']).toEqual(
    [
      'Có 152 2000',
      'Nợ 621 2000',
      'Có 152 3000',
      'Nợ 621 3000',
      'Nợ 155 5000',
      'Có 154 5000',
    ].sort(),
  );
  // 5. The return of the 1 left in the workshop (back to 152): nothing.
  expect(by.return).toEqual([]);
  // TK 621 takes 11,000 of materials; TK 154 gives 11,000 to the finished goods (the closing's move of 621 into 154 is the period's, not these papers').
  const all = steps.flatMap((step) => step.lines);
  const sum = (side: string, account: string) =>
    all
      .filter((line) => line.startsWith(`${side} ${account} `))
      .reduce((total, line) => total + Number(line.split(' ')[2]), 0);
  expect(sum('Nợ', '621')).toBe(11000);
  expect(sum('Có', '154')).toBe(11000);
  expect(sum('Nợ', '155')).toBe(11000);
});
