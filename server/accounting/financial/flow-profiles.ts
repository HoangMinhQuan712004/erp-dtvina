import type { AccountNode } from '../reports/shared.js';
import { z } from 'zod';

/**
 * What the direct cash-flow reading (`cashDirect`), the investing payables and the disposal gain or loss need to know about a regime: the
 * category codes that name the cash, the investing assets, the supplier payables and the disposals, and the rule table that puts a
 * counter account of a cash voucher into an indicator of the B03 statement. Circular 99 (`tt99`) is what the application always did and is
 * kept word for word (it is the default of every source, so a template saved before the second regime is read as before); Circular 133
 * (`tt133`) names its own categories (`TT133-<code>`, scripts/circulars/tt133_categories.py) and its own indicators of B03-DNN.
 */
export interface FlowRule {
  readonly indicator: string;
  readonly direction: 'in' | 'out';
  readonly categories?: readonly string[];
  readonly accounts?: readonly string[];
}
const r = (
  indicator: string,
  direction: 'in' | 'out',
  categories: string[] = [],
  accounts: string[] = [],
): FlowRule => ({ indicator, direction, categories, accounts });

export interface FlowProfile {
  readonly key: 'tt99' | 'tt133';
  /** The categories of the cash and bank accounts (by code). */
  readonly cash: readonly string[];
  readonly rules: readonly FlowRule[];
  /** A voucher that has one of these on the counter side, money in: the whole voucher is a disposal. */
  readonly disposalCategories: readonly string[];
  /** Tax and discount lines follow the goods line of their voucher. */
  readonly followerCategories: readonly string[];
  /** A counter account that follows the goods line though its category is not a follower category. */
  readonly isTaxFollower: (
    code: string | null,
    account: AccountNode,
  ) => boolean;
  /** The category of the supplier payables, and of the assets a payable may buy as an investment. */
  readonly supplierPayable: string;
  readonly investingAssets: readonly string[];
  /**
   * Financial investments (B03 guidance of 25/26 of Circular 99, 23/24 of Circular 133): paying the supplier, or collecting from the
   * customer, of a purchase or sale of such an investment is that investing line, not an operating one. `customerReceivable` is the
   * category of the customers' receivables, `financialOut` and `financialIn` the indicators.
   */
  readonly financialInvestments: readonly string[];
  readonly customerReceivable: string;
  readonly financialOut: string;
  readonly financialIn: string;
  /** The indicator an account marked with each cash flow role pays into (B03: lãi vay, đầu tư, tài chính). */
  readonly roleIndicator: Readonly<
    Record<'interest' | 'investing' | 'financing', string>
  >;
  /** Number prefixes of the loan accounts: a loan paid straight to a supplier is code 33 in and 21 (or 02) out. */
  readonly loanAccounts: readonly string[];
  /** Counter categories of the disposal gain or loss. */
  readonly disposalCounter: readonly string[];
  /** Trading securities and the financial income categories: money in with income on the same voucher as a sale of securities is code 01 (guidance of 01: "bán chứng khoán kinh doanh"). */
  readonly tradingSecurities: readonly string[];
  readonly financialIncome: readonly string[];
  /** The name of the B02 template whose `ms_50` is the profit before tax. */
  readonly b02Template: string;
  /** The accounts a statutory statement may leave without a category. */
  readonly unassignedExempt: (number: string | null) => boolean;
  /**
   * What the indirect method already counts before its lines for other operating receipts and payments: the working-capital lines and
   * the provisions (the categories, less the accounts those lines leave out). Money against these, or against an income or expense
   * account (in the profit of line 01), is not "other" money there, or it would be counted twice.
   */
  readonly indirectCovered: {
    readonly categories: readonly string[];
    readonly except: readonly string[];
  };
}

const TT99_FLOW_RULES: readonly FlowRule[] = [
  r('01', 'in', [
    'TT99-131',
    'TT99-B02-01',
    'TT99-121',
    'TT99-319',
    'TT99-318',
  ]),
  r('02', 'out', [
    'TT99-311',
    'TT99-141',
    'TT99-162',
    'TT99-B02-11',
    'TT99-B02-25',
    'TT99-B02-26',
    'TT99-121',
    'TT99-316',
  ]),
  r('03', 'out', ['TT99-315']),
  r('04', 'out', ['TT99-B02-23', 'TT99-B02-24', 'TT99-B03LV']),
  r('05', 'out', [], ['3334']),
  r('06', 'in', [
    'TT99-B02-31',
    'TT99-162',
    'TT99-163',
    'TT99-135',
    'TT99-320',
    'TT99-323',
    'TT99-344',
  ]),
  // 352x (dự phòng phải trả): the guidance of code 07 names "tiền chi trực tiếp bằng nguồn dự phòng phải trả", not code 02 (Công báo, B03 mã 07).
  r('07', 'out', [
    'TT99-B02-32',
    'TT99-314',
    'TT99-135',
    'TT99-323',
    'TT99-344',
    'TT99-322',
  ]),
  r('21', 'out', [
    'TT99-222',
    'TT99-228',
    'TT99-241',
    'TT99-252',
    'TT99-B03DT',
  ]),
  r('23', 'out', ['TT99-123', 'TT99-125', 'TT99-265']),
  r('24', 'in', ['TT99-123', 'TT99-125', 'TT99-265']),
  r('25', 'out', ['TT99-261', 'TT99-262', 'TT99-263']),
  r('26', 'in', ['TT99-261', 'TT99-262', 'TT99-263']),
  r('27', 'in', ['TT99-B02-22']),
  r('31', 'in', ['TT99-411a', 'TT99-411b', 'TT99-412', 'TT99-414']),
  r('32', 'out', ['TT99-411a', 'TT99-411b', 'TT99-415', 'TT99-412']),
  // Guidance of codes 33 and 34: "171, 3411, 343, 41112"; the finance lease debt (3412) is not in 33 and is code 35 on its own.
  r('33', 'in', [], ['3411', '343', '171']),
  r('34', 'out', [], ['3411', '343', '171']),
  // 212 (finance-leased asset) paid in cash is paying the finance lease debt, code 35: its guidance reads the cash books against 3412.
  r('35', 'out', [], ['3412', '212']),
  r('36', 'out', ['TT99-420a', 'TT99-420b', 'TT99-313']),
];

const TT99_PROFILE: FlowProfile = {
  key: 'tt99',
  // B03-DN gián tiếp: mã 03, 09, 10, 11, 12, 13.
  indirectCovered: {
    categories: [
      'TT99-121',
      'TT99-122',
      'TT99-124',
      'TT99-126',
      'TT99-131',
      'TT99-133',
      'TT99-135',
      'TT99-136',
      'TT99-137',
      'TT99-141',
      'TT99-142',
      'TT99-153',
      'TT99-161',
      'TT99-162',
      'TT99-163',
      'TT99-216',
      'TT99-238',
      'TT99-264',
      'TT99-266',
      'TT99-271',
      'TT99-311',
      'TT99-314',
      'TT99-315',
      'TT99-316',
      'TT99-317',
      'TT99-318',
      'TT99-319',
      'TT99-320',
      'TT99-322',
      'TT99-343',
    ],
    except: ['1332', '3334'],
  },
  cash: ['TT99-111', 'TT99-112'],
  rules: TT99_FLOW_RULES,
  disposalCategories: ['TT99-222', 'TT99-225', 'TT99-228', 'TT99-241'],
  followerCategories: ['TT99-162', 'TT99-B02-02'],
  isTaxFollower: (code, account) =>
    code === 'TT99-314' && !!account.number?.startsWith('3331'),
  supplierPayable: 'TT99-311',
  investingAssets: ['TT99-222', 'TT99-228', 'TT99-241', 'TT99-252'],
  financialInvestments: ['TT99-261', 'TT99-262', 'TT99-263'],
  customerReceivable: 'TT99-131',
  loanAccounts: ['3411', '343'],
  roleIndicator: { interest: '04', investing: '21', financing: '36' },
  financialOut: '25',
  financialIn: '26',
  disposalCounter: [
    'TT99-222',
    'TT99-225',
    'TT99-228',
    'TT99-241',
    'TT99-261',
    'TT99-262',
    'TT99-263',
    'TT99-123',
    'TT99-265',
  ],
  tradingSecurities: ['TT99-121'],
  financialIncome: ['TT99-B02-22'],
  b02Template: 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh',
  unassignedExempt: (number) =>
    !!number && (number === '911' || /^62[1-7]/.test(number)),
};

// Circular 133: B03-DNN indicators (01 to 07, 21 to 25, 31 to 35) by the counter account of the cash voucher. Guidance of Điều 81 mục 2.4.
// What no rule names is the rest of the operating cash (06 in, 07 out), as for Circular 99.
const TT133_FLOW_RULES: readonly FlowRule[] = [
  r('01', 'in', ['TT133-131', 'TT133-B02-01', 'TT133-121'], ['3387']),
  r(
    '02',
    'out',
    [
      'TT133-411',
      'TT133-141',
      'TT133-151',
      'TT133-B02-11',
      'TT133-B02-24',
      'TT133-121',
    ],
    ['335'],
  ),
  r('03', 'out', ['TT133-414']),
  r('04', 'out', ['TT133-B02-22', 'TT133-B02-23']),
  r('05', 'out', [], ['3334']),
  r('06', 'in', ['TT133-B02-31', 'TT133-151', 'TT133-133', 'TT133-134']),
  r('07', 'out', [
    'TT133-B02-32',
    'TT133-413',
    'TT133-415',
    'TT133-417',
    'TT133-418',
    'TT133-427',
    'TT133-133',
    'TT133-134',
    'TT133-426',
  ]),
  r('21', 'out', ['TT133-221', 'TT133-231', 'TT133-240']),
  r('23', 'out', ['TT133-123', 'TT133-251', 'TT133-253']),
  r('24', 'in', ['TT133-123', 'TT133-251', 'TT133-253']),
  r('25', 'in', ['TT133-B02-21']),
  r('31', 'in', ['TT133-511', 'TT133-512', 'TT133-513']),
  r('32', 'out', ['TT133-511', 'TT133-512', 'TT133-514']),
  // Guidance of code 33: "3411, 4111"; the finance lease debt (3412, in TT133-416) is not borrowed money received in cash.
  r('33', 'in', ['TT133-425'], ['3411']),
  r('34', 'out', ['TT133-416', 'TT133-425']),
  r('35', 'out', ['TT133-517a', 'TT133-517b']),
];

const TT133_PROFILE: FlowProfile = {
  key: 'tt133',
  // B03-DNN gián tiếp: mã 04, 10, 11, 12, 13, 14.
  indirectCovered: {
    categories: [
      'TT133-121',
      'TT133-122',
      'TT133-131',
      'TT133-133',
      'TT133-134',
      'TT133-135',
      'TT133-141',
      'TT133-142',
      'TT133-151',
      'TT133-152',
      'TT133-214',
      'TT133-215',
      'TT133-252',
      'TT133-260',
      'TT133-411',
      'TT133-413',
      'TT133-414',
      'TT133-415',
      'TT133-417',
      'TT133-426',
    ],
    except: ['1332', '3334'],
  },
  cash: ['TT133-110'],
  rules: TT133_FLOW_RULES,
  disposalCategories: ['TT133-221', 'TT133-231'],
  followerCategories: ['TT133-151'],
  isTaxFollower: (code, account) =>
    code === 'TT133-413' && !!account.number?.startsWith('3331'),
  supplierPayable: 'TT133-411',
  investingAssets: ['TT133-221', 'TT133-231', 'TT133-240'],
  financialInvestments: ['TT133-123', 'TT133-251', 'TT133-253'],
  customerReceivable: 'TT133-131',
  loanAccounts: ['3411'],
  roleIndicator: { interest: '04', investing: '21', financing: '35' },
  financialOut: '23',
  financialIn: '24',
  disposalCounter: [
    'TT133-221',
    'TT133-231',
    'TT133-251',
    'TT133-253',
    'TT133-123',
  ],
  tradingSecurities: ['TT133-121'],
  financialIncome: ['TT133-B02-21'],
  b02Template: 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh',
  unassignedExempt: (number) =>
    !!number && ['911', '611', '631'].includes(number),
};

export const FLOW_PROFILES: Readonly<Record<'tt99' | 'tt133', FlowProfile>> = {
  tt99: TT99_PROFILE,
  tt133: TT133_PROFILE,
};

/** The parameter every regime-dependent source takes; absent means Circular 99 (what a template saved before Circular 133 says). */
export const frameworkParam = z.enum(['tt99', 'tt133']).default('tt99');
