import { randomUUID } from 'node:crypto';

import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Thông tư 99/2025/TT-BTC, exactly (docs/design/accounting-fields/tt99-doi-chieu.md; the owner's order of 2026-12-09: "cấm thừa, cấm
 * thiếu"). The chart file the loader reads was changed the same day; a company that loaded the old one keeps its rows, so this
 * migration brings them to the new chart. Self-contained: every table, column, number and word is written out here, nothing is imported
 * from code that may change.
 *
 * What it does, for a company whose `chart_of_accounts` is `vn_tt99_2025`:
 * - the five accounts the circular does not have go: 6321 and 6322 (into 632, which is a leaf again and carries the type Cost of Goods
 *   Sold), 33881 and 33882 (into 3388, a leaf again, type Temporary: the circular has no temporary account, so the opening tool uses
 *   this real liability), 4131 (into 413). Every column of the database that names an account moves to the account that stays (the
 *   list below is the columns the account merge of the application moves, written out), the debit and credit lists that name accounts
 *   as text follow, and the nested-set numbers of the tree close the gaps. The totals of the debit and the credit do not change.
 * - the five roots are named the way the circular names the groups of accounts;
 * - the four statement templates (B01, B02, B03 indirect and direct) are replaced by the new rows: the names of the circular, the
 *   headings, the lines 70 and 71 of B02, the check lines hidden. A template an administrator edited is replaced as well: the
 *   statutory forms are the circular's,.
 * - the description of the shipped print templates takes the circular's form line. The files themselves are refreshed by the print
 *   service when the application starts (`refreshIssued`: a template nobody edited gets the new file as a new revision; an edited one
 *   is left alone), so a migration cannot and does not touch them.
 *
 * `down` gives the structure back: the five accounts (empty, new ids), 632 and 3388 as groups without a type, the old root names and
 * the company's two default accounts. It cannot give the ledger rows back to the account they were on (they were test data and a
 * merge keeps no record of where each row came from), nor the old template rows.
 */

/** The accounts of the old chart that the circular has not, and the account each goes into. */
const MERGES: readonly (readonly [string, string])[] = [
  ['6321', '632'],
  ['6322', '632'],
  ['33881', '3388'],
  ['33882', '3388'],
  ['4131', '413'],
];

/** The five roots: the old name, the new name (the circular's). */
const ROOTS: readonly (readonly [string, string])[] = [
  ['Tài sản', 'Loại tài khoản tài sản'],
  ['Nợ phải trả', 'Loại tài khoản nợ phải trả'],
  [
    'Vốn chủ sở hữu',
    'Loại tài khoản vốn chủ sở hữu, tài khoản xác định kết quả kinh doanh',
  ],
  [
    'Doanh thu và thu nhập khác',
    'Loại tài khoản doanh thu, loại tài khoản thu nhập khác',
  ],
  [
    'Chi phí',
    'Loại tài khoản chi phí sản xuất, kinh doanh, loại tài khoản chi phí khác',
  ],
];

/** The names of the accounts that go, and the name of the one each becomes (the lists of "against" accounts keep names as text). */
const NAMES: readonly (readonly [string, string])[] = [
  ['Các khoản phải trả, phải nộp khác', 'Phải trả, phải nộp khác'],
  ['Tài khoản tạm đầu kỳ', 'Phải trả, phải nộp khác'],
  ['Giá vốn hàng bán (chi tiết)', 'Giá vốn hàng bán'],
  ['Chênh lệch giá trị kho', 'Giá vốn hàng bán'],
  [
    'Chênh lệch tỷ giá do đánh giá lại cuối kỳ',
    'Chênh lệch tỷ giá hối đoái',
  ],
];

/**
 * Every column that holds the id of an account, as `accountReferenceColumns` of the application found them on 2026-12-09 (the catalog
 * links of every document type and of its lines, and the static columns). A test reads all columns of the schema after the migration
 * and fails when one still names a removed account.
 */
const ACCOUNT_COLUMNS: readonly (readonly [string, string])[] = [
  ['gl_entries', 'account'],
  ['payment_ledger_entries', 'account'],
  ['account_closing_balances', 'account'],
  ['unreconcile_payment_entries', 'account'],
  ['process_payment_reconciliation_log_allocations', 'difference_account'],
  ['companies', 'default_bank_account'],
  ['companies', 'default_cash_account'],
  ['companies', 'default_receivable_account'],
  ['companies', 'default_payable_account'],
  ['companies', 'default_income_account'],
  ['companies', 'write_off_account'],
  ['companies', 'bank_charges_account'],
  ['companies', 'default_discount_account'],
  ['companies', 'round_off_account'],
  ['companies', 'round_off_for_opening'],
  ['companies', 'default_expense_account'],
  ['companies', 'default_advance_received_account'],
  ['companies', 'default_advance_paid_account'],
  ['companies', 'exchange_gain_loss_account'],
  ['companies', 'exchange_gain_account'],
  ['companies', 'exchange_loss_account'],
  ['companies', 'unrealized_exchange_gain_loss_account'],
  ['companies', 'default_deferred_revenue_account'],
  ['companies', 'default_deferred_expense_account'],
  ['companies', 'accumulated_depreciation_account'],
  ['companies', 'depreciation_expense_account'],
  ['companies', 'capital_work_in_progress_account'],
  ['companies', 'asset_received_but_not_billed'],
  ['companies', 'disposal_gain_account'],
  ['companies', 'disposal_loss_account'],
  ['mode_of_payment_accounts', 'default_account'],
  ['bank_accounts', 'company_account'],
  ['sales_taxes_and_charges', 'account_head'],
  ['purchase_taxes_and_charges', 'account_head'],
  ['item_tax_template_details', 'tax_type'],
  ['accounting_dimension_defaults', 'offsetting_account'],
  ['accounting_dimension_filter_accounts', 'account'],
  ['asset_category_accounts', 'fixed_asset_account'],
  ['asset_category_accounts', 'accumulated_depreciation_account'],
  ['asset_category_accounts', 'depreciation_expense_account'],
  ['asset_category_accounts', 'capital_work_in_progress_account'],
  ['ledger_merges', 'account'],
  ['journal_entry_template_accounts', 'account'],
  ['dunning_types', 'income_account'],
  ['dunnings', 'income_account'],
  ['process_payment_reconciliations', 'receivable_payable_account'],
  ['process_payment_reconciliations', 'bank_cash_account'],
  ['process_payment_reconciliations', 'default_advance_account'],
  ['journal_entry_accounts', 'account'],
  ['period_closing_vouchers', 'closing_account_head'],
  ['item_group_default_rows', 'default_discount_account'],
  ['item_group_default_rows', 'expense_account'],
  ['item_group_default_rows', 'income_account'],
  ['item_group_default_rows', 'deferred_revenue_account'],
  ['item_group_default_rows', 'deferred_expense_account'],
  ['item_default_rows', 'default_discount_account'],
  ['item_default_rows', 'expense_account'],
  ['item_default_rows', 'income_account'],
  ['item_default_rows', 'deferred_revenue_account'],
  ['item_default_rows', 'deferred_expense_account'],
  ['customer_group_accounts', 'account'],
  ['customer_group_accounts', 'advance_account'],
  ['customer_accounts', 'account'],
  ['customer_accounts', 'advance_account'],
  ['supplier_group_accounts', 'account'],
  ['supplier_group_accounts', 'advance_account'],
  ['supplier_accounts', 'account'],
  ['supplier_accounts', 'advance_account'],
  ['sales_invoices', 'debit_to'],
  ['sales_invoices', 'additional_discount_account'],
  ['sales_invoice_items', 'income_account'],
  ['sales_invoice_items', 'discount_account'],
  ['sales_invoice_items', 'deferred_revenue_account'],
  ['sales_invoice_taxes', 'account_head'],
  ['purchase_invoices', 'cash_bank_account'],
  ['purchase_invoices', 'write_off_account'],
  ['purchase_invoices', 'credit_to'],
  ['purchase_invoice_items', 'expense_account'],
  ['purchase_invoice_items', 'deferred_expense_account'],
  ['purchase_invoice_taxes', 'account_head'],
  ['payment_entries', 'paid_from'],
  ['payment_entries', 'paid_to'],
  ['payment_entry_references', 'account'],
  ['payment_entry_deductions', 'account'],
  ['advance_taxes_and_charges', 'account_head'],
  ['exchange_rate_revaluation_accounts', 'account'],
  ['bank_guarantees', 'account'],
  ['budgets', 'account'],
  ['process_deferred_accountings', 'account'],
  ['asset_capitalizations', 'target_fixed_asset_account'],
  ['asset_capitalization_asset_items', 'fixed_asset_account'],
  ['asset_capitalization_service_items', 'expense_account'],
  ['asset_repair_invoices', 'expense_account'],
  ['asset_value_adjustments', 'difference_account'],
  ['bank_transaction_rules', 'account'],
  ['bank_transaction_rule_accounts', 'account'],
];

/** Text columns that list accounts: by id (the ledger's `against`) or by name (the journal and the invoices). */
const AGAINST_BY_ID: readonly (readonly [string, string])[] = [
  ['gl_entries', 'against'],
];
const AGAINST_BY_NAME: readonly (readonly [string, string])[] = [
  ['journal_entry_accounts', 'against_account'],
  ['sales_invoices', 'against_income_account'],
  ['purchase_invoices', 'against_expense_account'],
];

/**
 * JSON text that carries account ids: the closing run of a period closing voucher (`process_period_closing_vouchers`, the balance
 * sheet's closing by cost centre, and `process_period_closing_voucher_details`, the lines of a day). Rewritten as JSON, adding the two
 * numbers where two removed accounts become one.
 */
const JSON_COLUMNS: readonly (readonly [string, string])[] = [
  ['process_period_closing_vouchers', 'bs_closing_balance'],
  ['process_period_closing_voucher_details', 'closing_balance'],
];

/** The old descriptions of the shipped statement templates and the new (the form line is the circular's, with the long dash). */
const DESCRIPTIONS: readonly (readonly [string, string, string])[] = [
  [
    'tt99.b01',
    'Mẫu số B 01 - DN theo Thông tư 99/2025/TT-BTC.',
    'Mẫu số B 01 – DN theo Thông tư 99/2025/TT-BTC.',
  ],
  [
    'tt99.b02',
    'Mẫu số B 02 - DN theo Thông tư 99/2025/TT-BTC.',
    'Mẫu số B 02 – DN theo Thông tư 99/2025/TT-BTC.',
  ],
  [
    'tt99.b03.indirect',
    'Mẫu số B 03 - DN, phương pháp gián tiếp.',
    'Mẫu số B 03 – DN theo Thông tư 99/2025/TT-BTC, phương pháp gián tiếp.',
  ],
  [
    'tt99.b03.direct',
    'Mẫu số B 03 - DN, phương pháp trực tiếp.',
    'Mẫu số B 03 – DN theo Thông tư 99/2025/TT-BTC, phương pháp trực tiếp.',
  ],
];

interface SeedRow {
  readonly referenceCode: string;
  readonly displayName: string;
  readonly indentationLevel: number;
  readonly dataSource: string;
  readonly balanceType?: string;
  readonly boldText: boolean;
  readonly italicText: boolean;
  readonly hiddenCalculation: boolean;
  readonly hideWhenEmpty: boolean;
  readonly reverseSign: boolean;
  readonly calculationFormula?: string;
  readonly includeInCharts?: boolean;
}
interface SeedTemplate {
  readonly templateName: string;
  readonly rows: readonly SeedRow[];
}

// __TEMPLATES__ (the rows of the four statement templates, written by the script that made this file)
const TEMPLATES: readonly SeedTemplate[] = [{"templateName":"TT99 B01-DN Báo cáo tình hình tài chính","rows":[{"referenceCode":"ms_100","displayName":"A - TÀI SẢN NGẮN HẠN","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"ms_110+ms_120+ms_130+ms_140+ms_150+ms_160"},{"referenceCode":"ms_110","displayName":"I. Tiền và các khoản tương đương tiền","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_111+ms_112"},{"referenceCode":"ms_111","displayName":"1. Tiền","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-111 Tiền\"]"},{"referenceCode":"ms_112","displayName":"2. Các khoản tương đương tiền","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-112 Các khoản tương đương tiền\"]"},{"referenceCode":"ms_120","displayName":"II. Đầu tư tài chính ngắn hạn","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_121+ms_122+ms_123+ms_124+ms_125+ms_126"},{"referenceCode":"ms_121","displayName":"1. Chứng khoán kinh doanh","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-121 Chứng khoán kinh doanh\"]"},{"referenceCode":"ms_122","displayName":"2. Dự phòng giảm giá chứng khoán kinh doanh (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-122 Dự phòng giảm giá chứng khoán kinh doanh\"]"},{"referenceCode":"ms_123","displayName":"3. Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn\"]"},{"referenceCode":"ms_124","displayName":"4. Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-124 Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn\"]"},{"referenceCode":"ms_125","displayName":"5. Đầu tư ngắn hạn khác","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-125 Đầu tư ngắn hạn khác\"]"},{"referenceCode":"ms_126","displayName":"6. Dự phòng tổn thất các khoản đầu tư ngắn hạn khác (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-126 Dự phòng tổn thất các khoản đầu tư ngắn hạn khác\"]"},{"referenceCode":"ms_130","displayName":"III. Các khoản phải thu ngắn hạn","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_131+ms_132+ms_133+ms_134+ms_135+ms_136+ms_137"},{"referenceCode":"ms_131","displayName":"1. Phải thu ngắn hạn của khách hàng","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.partyBalance\",\"params\":{\"categories\":[\"TT99-131 Phải thu của khách hàng\"],\"side\":\"debit\",\"term\":\"short\"}}"},{"referenceCode":"ms_132","displayName":"2. Trả trước cho người bán ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.partyBalance\",\"params\":{\"categories\":[\"TT99-311 Phải trả người bán\"],\"side\":\"debit\",\"term\":\"short\"}}"},{"referenceCode":"ms_133","displayName":"3. Phải thu nội bộ ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-133 Phải thu nội bộ\"],\"side\":\"debit\"}}"},{"referenceCode":"ms_134","displayName":"4. Phải thu theo tiến độ hợp đồng xây dựng","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-318 Thanh toán theo tiến độ hợp đồng xây dựng\"],\"side\":\"debit\"}}"},{"referenceCode":"ms_135","displayName":"5. Phải thu ngắn hạn khác","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-135 Phải thu khác\",\"TT99-315 Phải trả người lao động\",\"TT99-320 Phải trả, phải nộp khác\"],\"side\":\"debit\"}}"},{"referenceCode":"ms_136","displayName":"6. Dự phòng phải thu ngắn hạn khó đòi (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-136 Dự phòng phải thu khó đòi\"]"},{"referenceCode":"ms_137","displayName":"7. Tài sản thiếu chờ xử lý","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-137 Tài sản thiếu chờ xử lý\"]"},{"referenceCode":"ms_140","displayName":"IV. Hàng tồn kho","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_141+ms_142"},{"referenceCode":"ms_141","displayName":"1. Hàng tồn kho","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-141 Hàng tồn kho\"]"},{"referenceCode":"ms_142","displayName":"2. Dự phòng giảm giá hàng tồn kho (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-142 Dự phòng giảm giá hàng tồn kho\"]"},{"referenceCode":"ms_150","displayName":"V. Tài sản sinh học ngắn hạn","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_151+ms_152+ms_153"},{"referenceCode":"ms_151","displayName":"1. Súc vật nuôi lấy sản phẩm một lần ngắn hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-151 Súc vật nuôi lấy sản phẩm một lần ngắn hạn\"]"},{"referenceCode":"ms_152","displayName":"2. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần ngắn hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-152 Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần ngắn hạn\"]"},{"referenceCode":"ms_153","displayName":"3. Dự phòng tổn thất tài sản sinh học ngắn hạn (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-153 Dự phòng tổn thất tài sản sinh học ngắn hạn\"]"},{"referenceCode":"ms_160","displayName":"VI. Tài sản ngắn hạn khác","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_161+ms_162+ms_163+ms_164+ms_165"},{"referenceCode":"ms_161","displayName":"1. Chi phí chờ phân bổ ngắn hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-161 Chi phí chờ phân bổ\"]"},{"referenceCode":"ms_162","displayName":"2. Thuế GTGT được khấu trừ","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-162 Thuế GTGT được khấu trừ\"]"},{"referenceCode":"h163_ad","displayName":"","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-163 Thuế và các khoản khác phải thu Nhà nước\"]"},{"referenceCode":"h163_s","displayName":"","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-314 Thuế và các khoản phải nộp Nhà nước\"],\"side\":\"debit\"}}"},{"referenceCode":"ms_163","displayName":"3. Thuế và các khoản khác phải thu Nhà nước","indentationLevel":2,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"h163_ad+h163_s"},{"referenceCode":"ms_164","displayName":"4. Giao dịch mua bán lại trái phiếu Chính phủ","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-164 Giao dịch mua bán lại trái phiếu Chính phủ\"],\"side\":\"debit\"}}"},{"referenceCode":"ms_165","displayName":"5. Tài sản ngắn hạn khác","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-165 Tài sản ngắn hạn khác\"]"},{"referenceCode":"ms_200","displayName":"B - TÀI SẢN DÀI HẠN","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"ms_210+ms_220+ms_230+ms_240+ms_250+ms_260+ms_270"},{"referenceCode":"ms_210","displayName":"I. Các khoản phải thu dài hạn","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_211+ms_212+ms_213+ms_214+ms_215+ms_216"},{"referenceCode":"ms_211","displayName":"1. Phải thu dài hạn của khách hàng","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.partyBalance\",\"params\":{\"categories\":[\"TT99-131 Phải thu của khách hàng\"],\"side\":\"debit\",\"term\":\"long\"}}"},{"referenceCode":"ms_212","displayName":"2. Trả trước cho người bán dài hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.partyBalance\",\"params\":{\"categories\":[\"TT99-311 Phải trả người bán\"],\"side\":\"debit\",\"term\":\"long\"}}"},{"referenceCode":"ms_213","displayName":"3. Vốn kinh doanh ở đơn vị trực thuộc","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-213 Vốn kinh doanh ở đơn vị trực thuộc\"]"},{"referenceCode":"ms_214","displayName":"4. Phải thu nội bộ dài hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-214 Phải thu nội bộ dài hạn\"]"},{"referenceCode":"ms_215","displayName":"5. Phải thu dài hạn khác","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-215 Phải thu dài hạn khác\"]"},{"referenceCode":"ms_216","displayName":"6. Dự phòng phải thu dài hạn khó đòi (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-216 Dự phòng phải thu dài hạn khó đòi\"]"},{"referenceCode":"ms_220","displayName":"II. Tài sản cố định","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_221+ms_224+ms_227"},{"referenceCode":"ms_221","displayName":"1. Tài sản cố định hữu hình","indentationLevel":2,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_222+ms_223"},{"referenceCode":"ms_222","displayName":"- Nguyên giá","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-222 Tài sản cố định hữu hình, nguyên giá\"]"},{"referenceCode":"ms_223","displayName":"- Giá trị hao mòn luỹ kế (*)","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-223 Hao mòn TSCĐ hữu hình\"]"},{"referenceCode":"ms_224","displayName":"2. Tài sản cố định thuê tài chính","indentationLevel":2,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_225+ms_226"},{"referenceCode":"ms_225","displayName":"- Nguyên giá","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-225 Tài sản cố định thuê tài chính, nguyên giá\"]"},{"referenceCode":"ms_226","displayName":"- Giá trị hao mòn luỹ kế (*)","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-226 Hao mòn TSCĐ thuê tài chính\"]"},{"referenceCode":"ms_227","displayName":"3. Tài sản cố định vô hình","indentationLevel":2,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_228+ms_229"},{"referenceCode":"ms_228","displayName":"- Nguyên giá","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-228 Tài sản cố định vô hình, nguyên giá\"]"},{"referenceCode":"ms_229","displayName":"- Giá trị hao mòn luỹ kế (*)","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-229 Hao mòn TSCĐ vô hình\"]"},{"referenceCode":"ms_230","displayName":"III. Tài sản sinh học dài hạn","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_231+ms_236+ms_237+ms_238"},{"referenceCode":"ms_231","displayName":"1. Súc vật nuôi cho sản phẩm định kỳ","indentationLevel":2,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_232+ms_233"},{"referenceCode":"ms_232","displayName":"a) Súc vật nuôi cho sản phẩm định kỳ chưa đến giai đoạn trưởng thành","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-232 Súc vật nuôi cho sản phẩm định kỳ chưa đến giai đoạn trưởng thành\"]"},{"referenceCode":"ms_233","displayName":"b) Súc vật nuôi cho sản phẩm định kỳ đến giai đoạn trưởng thành","indentationLevel":3,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_234+ms_235"},{"referenceCode":"ms_234","displayName":"- Nguyên giá","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-234 Súc vật nuôi cho sản phẩm định kỳ trưởng thành, nguyên giá\"]"},{"referenceCode":"ms_235","displayName":"- Giá trị khấu hao lũy kế (*)","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-235 Súc vật nuôi cho sản phẩm định kỳ trưởng thành, khấu hao lũy kế\"]"},{"referenceCode":"ms_236","displayName":"2. Súc vật nuôi lấy sản phẩm một lần dài hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-236 Súc vật nuôi lấy sản phẩm một lần dài hạn\"]"},{"referenceCode":"ms_237","displayName":"3. Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-237 Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn\"]"},{"referenceCode":"ms_238","displayName":"4. Dự phòng tổn thất tài sản sinh học dài hạn (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-238 Dự phòng tổn thất tài sản sinh học dài hạn\"]"},{"referenceCode":"ms_240","displayName":"IV. Bất động sản đầu tư","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_241+ms_242"},{"referenceCode":"ms_241","displayName":"- Nguyên giá","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-241 Bất động sản đầu tư, nguyên giá\"]"},{"referenceCode":"ms_242","displayName":"- Giá trị hao mòn luỹ kế (*)","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-242 Bất động sản đầu tư, hao mòn lũy kế\"]"},{"referenceCode":"ms_250","displayName":"V. Tài sản dở dang dài hạn","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_251+ms_252"},{"referenceCode":"ms_251","displayName":"1. Chi phí sản xuất, kinh doanh dở dang dài hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-251 Chi phí sản xuất, kinh doanh dở dang dài hạn\"]"},{"referenceCode":"ms_252","displayName":"2. Chi phí xây dựng cơ bản dở dang","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-252 Chi phí xây dựng cơ bản dở dang\"]"},{"referenceCode":"ms_260","displayName":"VI. Đầu tư tài chính dài hạn","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_261+ms_262+ms_263+ms_264+ms_265+ms_266"},{"referenceCode":"ms_261","displayName":"1. Đầu tư vào công ty con","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-261 Đầu tư vào công ty con\"]"},{"referenceCode":"ms_262","displayName":"2. Đầu tư vào công ty liên doanh, liên kết","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-262 Đầu tư vào công ty liên doanh, liên kết\"]"},{"referenceCode":"ms_263","displayName":"3. Đầu tư góp vốn vào đơn vị khác","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-263 Đầu tư góp vốn vào đơn vị khác\"]"},{"referenceCode":"ms_264","displayName":"4. Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-264 Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn\"]"},{"referenceCode":"ms_265","displayName":"5. Đầu tư nắm giữ đến ngày đáo hạn dài hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-265 Đầu tư nắm giữ đến ngày đáo hạn dài hạn\"]"},{"referenceCode":"ms_266","displayName":"6. Dự phòng đầu tư nắm giữ đến ngày đáo hạn dài hạn (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-266 Dự phòng đầu tư nắm giữ đến ngày đáo hạn dài hạn\"]"},{"referenceCode":"ms_270","displayName":"VII. Tài sản dài hạn khác","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_271+ms_272+ms_273+ms_274"},{"referenceCode":"ms_271","displayName":"1. Chi phí chờ phân bổ dài hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-271 Chi phí chờ phân bổ dài hạn\"]"},{"referenceCode":"ms_272","displayName":"2. Tài sản thuế thu nhập hoãn lại","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-272 Tài sản thuế thu nhập hoãn lại\"]"},{"referenceCode":"ms_273","displayName":"3. Thiết bị, vật tư, phụ tùng thay thế dài hạn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-273 Thiết bị, vật tư, phụ tùng thay thế dài hạn\"]"},{"referenceCode":"ms_274","displayName":"4. Tài sản dài hạn khác","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-274 Tài sản dài hạn khác\"]"},{"referenceCode":"ms_280","displayName":"TỔNG CỘNG TÀI SẢN (280 = 100 + 200)","indentationLevel":2,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_100+ms_200"},{"referenceCode":"ms_300","displayName":"C – NỢ PHẢI TRẢ","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"ms_310+ms_330"},{"referenceCode":"ms_310","displayName":"I. Nợ ngắn hạn","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_311+ms_312+ms_313+ms_314+ms_315+ms_316+ms_317+ms_318+ms_319+ms_320+ms_321+ms_322+ms_323+ms_324+ms_325"},{"referenceCode":"ms_311","displayName":"1. Phải trả người bán ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.partyBalance\",\"params\":{\"categories\":[\"TT99-311 Phải trả người bán\"],\"side\":\"credit\",\"term\":\"short\"}}"},{"referenceCode":"ms_312","displayName":"2. Người mua trả tiền trước ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.partyBalance\",\"params\":{\"categories\":[\"TT99-131 Phải thu của khách hàng\"],\"side\":\"credit\",\"term\":\"short\"}}"},{"referenceCode":"ms_313","displayName":"3. Phải trả cổ tức, lợi nhuận","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-313 Phải trả cổ tức, lợi nhuận\"]"},{"referenceCode":"ms_314","displayName":"4. Thuế và các khoản phải nộp Nhà nước ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-314 Thuế và các khoản phải nộp Nhà nước\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_315","displayName":"5. Phải trả người lao động","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-315 Phải trả người lao động\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_316","displayName":"6. Chi phí phải trả ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-316 Chi phí phải trả\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_317","displayName":"7. Phải trả nội bộ ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-317 Phải trả nội bộ\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_318","displayName":"8. Phải trả theo tiến độ hợp đồng xây dựng ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-318 Thanh toán theo tiến độ hợp đồng xây dựng\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_319","displayName":"9. Doanh thu chờ phân bổ ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-319 Doanh thu chờ phân bổ\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_320","displayName":"10. Phải trả ngắn hạn khác","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-320 Phải trả, phải nộp khác\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_321","displayName":"11. Vay và nợ thuê tài chính ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-321 Vay và nợ thuê tài chính, trái phiếu thường\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_322","displayName":"12. Dự phòng phải trả ngắn hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-322 Dự phòng phải trả\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_323","displayName":"13. Quỹ khen thưởng, phúc lợi","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-323 Quỹ khen thưởng, phúc lợi\"]"},{"referenceCode":"ms_324","displayName":"14. Quỹ bình ổn giá","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-324 Quỹ bình ổn giá\"]"},{"referenceCode":"ms_325","displayName":"15. Giao dịch mua bán lại trái phiếu Chính phủ","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-164 Giao dịch mua bán lại trái phiếu Chính phủ\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_330","displayName":"II. Nợ dài hạn","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_331+ms_332+ms_333+ms_334+ms_335+ms_336+ms_337+ms_338+ms_339+ms_340+ms_341+ms_342+ms_343+ms_344"},{"referenceCode":"ms_331","displayName":"1. Phải trả người bán dài hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.partyBalance\",\"params\":{\"categories\":[\"TT99-311 Phải trả người bán\"],\"side\":\"credit\",\"term\":\"long\"}}"},{"referenceCode":"ms_332","displayName":"2. Người mua trả tiền trước dài hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.partyBalance\",\"params\":{\"categories\":[\"TT99-131 Phải thu của khách hàng\"],\"side\":\"credit\",\"term\":\"long\"}}"},{"referenceCode":"ms_333","displayName":"3. Thuế và các khoản phải nộp Nhà nước dài hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-333 Thuế và các khoản phải nộp Nhà nước dài hạn\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_334","displayName":"4. Chi phí phải trả dài hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-334 Chi phí phải trả dài hạn\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_335","displayName":"5. Phải trả nội bộ về vốn kinh doanh","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-335 Phải trả nội bộ về vốn kinh doanh\"]"},{"referenceCode":"ms_336","displayName":"6. Phải trả nội bộ dài hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-336 Phải trả nội bộ dài hạn\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_337","displayName":"7. Doanh thu chờ phân bổ dài hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-337 Doanh thu chờ phân bổ dài hạn\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_338","displayName":"8. Phải trả dài hạn khác","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-338 Phải trả dài hạn khác\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_339","displayName":"9. Vay và nợ thuê tài chính dài hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-339 Vay và nợ thuê tài chính dài hạn\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_340","displayName":"10. Trái phiếu chuyển đổi","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-340 Trái phiếu chuyển đổi\"]"},{"referenceCode":"ms_341","displayName":"11. Cổ phiếu ưu đãi","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-341 Cổ phiếu ưu đãi phân loại là nợ phải trả\"]"},{"referenceCode":"ms_342","displayName":"12. Thuế thu nhập hoãn lại phải trả","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-342 Thuế thu nhập hoãn lại phải trả\"]"},{"referenceCode":"ms_343","displayName":"13. Dự phòng phải trả dài hạn","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.balanceBySide\",\"params\":{\"categories\":[\"TT99-343 Dự phòng phải trả dài hạn\"],\"side\":\"credit\"}}"},{"referenceCode":"ms_344","displayName":"14. Quỹ phát triển khoa học và công nghệ","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-344 Quỹ phát triển khoa học và công nghệ\"]"},{"referenceCode":"ms_400","displayName":"D - VỐN CHỦ SỞ HỮU","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"ms_411+ms_412+ms_413+ms_414+ms_415+ms_416+ms_417+ms_418+ms_419+ms_420"},{"referenceCode":"ms_411","displayName":"1. Vốn góp của chủ sở hữu","indentationLevel":2,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_411a+ms_411b"},{"referenceCode":"ms_411a","displayName":"- Cổ phiếu phổ thông có quyền biểu quyết","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-411a Cổ phiếu phổ thông có quyền biểu quyết\"]"},{"referenceCode":"ms_411b","displayName":"- Cổ phiếu ưu đãi","indentationLevel":3,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-411b Cổ phiếu ưu đãi\"]"},{"referenceCode":"ms_412","displayName":"2. Thặng dư vốn","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-412 Thặng dư vốn\"]"},{"referenceCode":"ms_413","displayName":"3. Quyền chọn chuyển đổi trái phiếu","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-413 Quyền chọn chuyển đổi trái phiếu\"]"},{"referenceCode":"ms_414","displayName":"4. Vốn khác của chủ sở hữu","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-414 Vốn khác của chủ sở hữu\"]"},{"referenceCode":"ms_415","displayName":"5. Cổ phiếu mua lại của chính mình (*)","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-415 Cổ phiếu mua lại của chính mình\"]"},{"referenceCode":"ms_416","displayName":"6. Chênh lệch đánh giá lại tài sản","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-416 Chênh lệch đánh giá lại tài sản\"]"},{"referenceCode":"ms_417","displayName":"7. Chênh lệch tỷ giá hối đoái","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-417 Chênh lệch tỷ giá hối đoái\"]"},{"referenceCode":"ms_418","displayName":"8. Quỹ đầu tư phát triển","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-418 Quỹ đầu tư phát triển\"]"},{"referenceCode":"ms_419","displayName":"9. Quỹ khác thuộc vốn chủ sở hữu","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-419 Quỹ khác thuộc vốn chủ sở hữu\"]"},{"referenceCode":"ms_420","displayName":"10. Lợi nhuận sau thuế chưa phân phối","indentationLevel":2,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_420a+ms_420b"},{"referenceCode":"h420a_ad","displayName":"","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-420a LNST chưa phân phối lũy kế đến cuối kỳ trước\"]"},{"referenceCode":"h420a_u","displayName":"","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.unclosedProfit\",\"params\":{\"scope\":\"priorYears\"}}"},{"referenceCode":"ms_420a","displayName":"- LNST chưa phân phối lũy kế đến cuối kỳ trước","indentationLevel":3,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"h420a_ad+h420a_u"},{"referenceCode":"h420b_ad","displayName":"","indentationLevel":2,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":true,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"=\",\"TT99-420b LNST chưa phân phối kỳ này\"]"},{"referenceCode":"h420b_u","displayName":"","indentationLevel":2,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.unclosedProfit\",\"params\":{\"scope\":\"currentYear\"}}"},{"referenceCode":"ms_420b","displayName":"- LNST chưa phân phối kỳ này","indentationLevel":3,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"h420b_ad+h420b_u"},{"referenceCode":"ms_440","displayName":"TỔNG CỘNG NGUỒN VỐN (440 = 300 + 400)","indentationLevel":2,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_300+ms_400"},{"referenceCode":"check_balance","displayName":"Chênh lệch kiểm: tổng tài sản trừ tổng nguồn vốn","indentationLevel":0,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_280-ms_440"}]},{"templateName":"TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh","rows":[{"referenceCode":"ms_01","displayName":"1. Doanh thu bán hàng và cung cấp dịch vụ","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-01 Doanh thu bán hàng và cung cấp dịch vụ\"],\"side\":\"credit\",\"excludeCounter\":[\"911\",\"521\"]}}"},{"referenceCode":"ms_02","displayName":"2. Các khoản giảm trừ doanh thu","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-02 Các khoản giảm trừ doanh thu\"],\"side\":\"debit\",\"excludeCounter\":[\"911\",\"511\"]}}"},{"referenceCode":"ms_10","displayName":"3. Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 – 02)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_01 - ms_02"},{"referenceCode":"ms_11","displayName":"4. Giá vốn hàng bán","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-11 Giá vốn hàng bán\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_20","displayName":"5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_10 - ms_11"},{"referenceCode":"ms_21","displayName":"6. Lãi/lỗ của hoạt động bán, thanh lý bất động sản đầu tư","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-21 Lãi lỗ bán, thanh lý bất động sản đầu tư\"],\"side\":\"net\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_22","displayName":"7. Doanh thu hoạt động tài chính","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-22 Doanh thu hoạt động tài chính\"],\"side\":\"credit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"h23_a","displayName":"","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-23 Chi phí tài chính\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"h23_b","displayName":"","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-24 Chi phí đi vay\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_23","displayName":"8. Chi phí tài chính","indentationLevel":0,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"h23_a+h23_b"},{"referenceCode":"ms_24","displayName":"- Trong đó: Chi phí đi vay","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-24 Chi phí đi vay\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_25","displayName":"9. Chi phí bán hàng","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-25 Chi phí bán hàng\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_26","displayName":"10. Chi phí quản lý doanh nghiệp","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-26 Chi phí quản lý doanh nghiệp\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_30","displayName":"11. Lợi nhuận thuần từ hoạt động kinh doanh {30 = 20 +21 + 22 - (23 + 25 + 26)}","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"ms_20 + ms_21 + ms_22 - (ms_23 + ms_25 + ms_26)"},{"referenceCode":"ms_31","displayName":"12. Thu nhập khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-31 Thu nhập khác\"],\"side\":\"credit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_32","displayName":"13. Chi phí khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-32 Chi phí khác\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_40","displayName":"14. Lợi nhuận khác (40 = 31 - 32)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"ms_31 - ms_32"},{"referenceCode":"ms_50","displayName":"15. Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_30 + ms_40"},{"referenceCode":"ms_51","displayName":"16. Chi phí thuế TNDN hiện hành","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-51 Chi phí thuế TNDN hiện hành\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_52","displayName":"17. Chi phí thuế TNDN hoãn lại","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-52 Chi phí thuế TNDN hoãn lại\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"ms_60","displayName":"18. Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 – 51 - 52)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_50 - ms_51 - ms_52"},{"referenceCode":"ms_70","displayName":"19. Lãi cơ bản trên cổ phiếu (*)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"0"},{"referenceCode":"ms_71","displayName":"20. Lãi suy giảm trên cổ phiếu (*)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"0"},{"referenceCode":"h_check_all","displayName":"","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"rootTypes\":[\"income\",\"expense\"],\"side\":\"net\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"check_pl","displayName":"Chênh lệch kiểm: tài khoản doanh thu, chi phí chưa gán nhóm hoặc chưa kết chuyển sang 154","indentationLevel":0,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"h_check_all-ms_60"}]},{"templateName":"TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)","rows":[{"referenceCode":"heading_1","displayName":"I. Lưu chuyển tiền từ hoạt động kinh doanh","indentationLevel":0,"dataSource":"blankLine","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false},{"referenceCode":"ms_01","displayName":"1. Lợi nhuận trước thuế","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.profitBeforeTax\",\"params\":{}}"},{"referenceCode":"heading_3","displayName":"2. Điều chỉnh cho các khoản","indentationLevel":0,"dataSource":"blankLine","boldText":true,"italicText":true,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false},{"referenceCode":"ms_02","displayName":"- Khấu hao TSCĐ và BĐSĐT","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.accountMovement\",\"params\":{\"categories\":[\"TT99-223 Hao mòn TSCĐ hữu hình\",\"TT99-226 Hao mòn TSCĐ thuê tài chính\",\"TT99-229 Hao mòn TSCĐ vô hình\",\"TT99-242 Bất động sản đầu tư, hao mòn lũy kế\",\"TT99-235 Súc vật nuôi cho sản phẩm định kỳ trưởng thành, khấu hao lũy kế\"],\"side\":\"credit\",\"excludeCounterAccounts\":[\"241\",\"353\",\"356\",\"252\"]}}"},{"referenceCode":"ms_03","displayName":"- Các khoản dự phòng","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.accountMovement\",\"params\":{\"categories\":[\"TT99-122 Dự phòng giảm giá chứng khoán kinh doanh\",\"TT99-124 Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn\",\"TT99-126 Dự phòng tổn thất các khoản đầu tư ngắn hạn khác\",\"TT99-136 Dự phòng phải thu khó đòi\",\"TT99-142 Dự phòng giảm giá hàng tồn kho\",\"TT99-153 Dự phòng tổn thất tài sản sinh học ngắn hạn\",\"TT99-216 Dự phòng phải thu dài hạn khó đòi\",\"TT99-238 Dự phòng tổn thất tài sản sinh học dài hạn\",\"TT99-264 Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn\",\"TT99-266 Dự phòng đầu tư nắm giữ đến ngày đáo hạn dài hạn\",\"TT99-322 Dự phòng phải trả\",\"TT99-343 Dự phòng phải trả dài hạn\"],\"side\":\"credit_minus_debit\"}}"},{"referenceCode":"ms_04","displayName":"- Lãi, lỗ chênh lệch tỷ giá hối đoái do đánh giá lại các khoản mục tiền tệ có gốc ngoại tệ","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.fxRevaluation\",\"params\":{\"scope\":\"nonCash\",\"kind\":\"net\"}}"},{"referenceCode":"h05_a","displayName":"","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-22 Doanh thu hoạt động tài chính\"],\"side\":\"credit\",\"excludeCounter\":[\"911\"],\"excludeRevaluation\":true}}"},{"referenceCode":"h05_b","displayName":"","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.disposalGainLoss\",\"params\":{}}"},{"referenceCode":"ms_05","displayName":"- Lãi, lỗ từ hoạt động đầu tư, tài chính","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"-(h05_a+h05_b)"},{"referenceCode":"ms_06","displayName":"- Chi phí đi vay","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.plMovement\",\"params\":{\"categories\":[\"TT99-B02-24 Chi phí đi vay\"],\"side\":\"debit\",\"excludeCounter\":[\"911\"]}}"},{"referenceCode":"h07_a","displayName":"","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.accountMovement\",\"params\":{\"categories\":[\"TT99-344 Quỹ phát triển khoa học và công nghệ\",\"TT99-324 Quỹ bình ổn giá\"],\"side\":\"credit\",\"counterRoot\":\"expense\"}}"},{"referenceCode":"h07_b","displayName":"","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.accountMovement\",\"params\":{\"categories\":[\"TT99-344 Quỹ phát triển khoa học và công nghệ\",\"TT99-324 Quỹ bình ổn giá\"],\"side\":\"debit\",\"counterRoot\":\"income\"}}"},{"referenceCode":"ms_07","displayName":"- Các khoản điều chỉnh khác","indentationLevel":1,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"h07_a-h07_b"},{"referenceCode":"ms_08","displayName":"3. Lợi nhuận từ hoạt động kinh doanh trước thay đổi vốn lưu động","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"ms_01+ms_02+ms_03+ms_04+ms_05+ms_06+ms_07"},{"referenceCode":"ms_09","displayName":"- Tăng, giảm các khoản phải thu","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.accountMovement\",\"params\":{\"categories\":[\"TT99-131 Phải thu của khách hàng\",\"TT99-133 Phải thu nội bộ\",\"TT99-135 Phải thu khác\",\"TT99-137 Tài sản thiếu chờ xử lý\",\"TT99-162 Thuế GTGT được khấu trừ\",\"TT99-163 Thuế và các khoản khác phải thu Nhà nước\"],\"side\":\"debit_minus_credit\",\"excludeAccounts\":[\"1332\"],\"excludeCategories\":[\"TT99-B03DT Phải thu, phải trả hoạt động đầu tư\",\"TT99-B03TC Phải thu, phải trả hoạt động tài chính\"]}}"},{"referenceCode":"ms_10","displayName":"- Tăng, giảm hàng tồn kho","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.accountMovement\",\"params\":{\"categories\":[\"TT99-141 Hàng tồn kho\"],\"side\":\"debit_minus_credit\"}}"},{"referenceCode":"ms_11","displayName":"- Tăng, giảm các khoản phải trả (Không kể lãi vay phải trả, thuế thu nhập doanh nghiệp phải nộp)","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.accountMovement\",\"params\":{\"categories\":[\"TT99-311 Phải trả người bán\",\"TT99-314 Thuế và các khoản phải nộp Nhà nước\",\"TT99-315 Phải trả người lao động\",\"TT99-316 Chi phí phải trả\",\"TT99-317 Phải trả nội bộ\",\"TT99-318 Thanh toán theo tiến độ hợp đồng xây dựng\",\"TT99-319 Doanh thu chờ phân bổ\",\"TT99-320 Phải trả, phải nộp khác\"],\"side\":\"credit_minus_debit\",\"excludeAccounts\":[\"3334\"],\"excludeCounterAccounts\":[\"1332\"],\"excludeCategories\":[\"TT99-B03LV Lãi vay phải trả\",\"TT99-B03DT Phải thu, phải trả hoạt động đầu tư\",\"TT99-B03TC Phải thu, phải trả hoạt động tài chính\"]}}"},{"referenceCode":"ms_12","displayName":"- Tăng, giảm chi phí chờ phân bổ","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.accountMovement\",\"params\":{\"categories\":[\"TT99-161 Chi phí chờ phân bổ\",\"TT99-271 Chi phí chờ phân bổ dài hạn\"],\"side\":\"debit_minus_credit\"}}"},{"referenceCode":"ms_13","displayName":"- Tăng, giảm chứng khoán kinh doanh","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.accountMovement\",\"params\":{\"categories\":[\"TT99-121 Chứng khoán kinh doanh\"],\"side\":\"debit_minus_credit\"}}"},{"referenceCode":"ms_14","displayName":"- Chi phí đi vay đã trả","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"04\"}}"},{"referenceCode":"ms_15","displayName":"- Thuế thu nhập doanh nghiệp đã nộp","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"05\"}}"},{"referenceCode":"ms_16","displayName":"- Tiền thu khác từ hoạt động kinh doanh","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"06\"}}"},{"referenceCode":"ms_17","displayName":"- Tiền chi khác cho hoạt động kinh doanh","indentationLevel":1,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"07\"}}"},{"referenceCode":"ms_20","displayName":"Lưu chuyển tiền thuần từ hoạt động kinh doanh","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_08+ms_09+ms_10+ms_11+ms_12+ms_13+ms_14+ms_15+ms_16+ms_17"},{"referenceCode":"heading_21","displayName":"II. Lưu chuyển tiền từ hoạt động đầu tư","indentationLevel":0,"dataSource":"blankLine","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false},{"referenceCode":"ms_21","displayName":"1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"21\"}}"},{"referenceCode":"ms_22","displayName":"2. Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"22\"}}"},{"referenceCode":"ms_23","displayName":"3. Tiền chi cho vay, mua các công cụ nợ của đơn vị khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"23\"}}"},{"referenceCode":"ms_24","displayName":"4. Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"24\"}}"},{"referenceCode":"ms_25","displayName":"5. Tiền chi đầu tư góp vốn vào đơn vị khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"25\"}}"},{"referenceCode":"ms_26","displayName":"6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"26\"}}"},{"referenceCode":"ms_27","displayName":"7. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"27\"}}"},{"referenceCode":"ms_30","displayName":"Lưu chuyển tiền thuần từ hoạt động đầu tư","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_21+ms_22+ms_23+ms_24+ms_25+ms_26+ms_27"},{"referenceCode":"heading_30","displayName":"III. Lưu chuyển tiền từ hoạt động tài chính","indentationLevel":0,"dataSource":"blankLine","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false},{"referenceCode":"ms_31","displayName":"1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"31\"}}"},{"referenceCode":"ms_32","displayName":"2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu đã phát hành","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"32\"}}"},{"referenceCode":"ms_33","displayName":"3. Tiền thu từ đi vay","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"33\"}}"},{"referenceCode":"ms_34","displayName":"4. Tiền trả nợ gốc vay","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"34\"}}"},{"referenceCode":"ms_35","displayName":"5. Tiền trả nợ gốc thuê tài chính","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"35\"}}"},{"referenceCode":"ms_36","displayName":"6. Cổ tức, lợi nhuận đã trả cho chủ sở hữu","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"36\"}}"},{"referenceCode":"ms_40","displayName":"Lưu chuyển tiền thuần từ hoạt động tài chính","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_31+ms_32+ms_33+ms_34+ms_35+ms_36"},{"referenceCode":"ms_50","displayName":"Lưu chuyển tiền thuần trong kỳ (50 = 20+30+40)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"ms_20+ms_30+ms_40"},{"referenceCode":"ms_60","displayName":"Tiền và tương đương tiền đầu kỳ","indentationLevel":0,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"balanceType":"openingBalance","calculationFormula":"[\"account_category\",\"in\",[\"TT99-111 Tiền\",\"TT99-112 Các khoản tương đương tiền\"]]"},{"referenceCode":"ms_61","displayName":"Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.fxRevaluation\",\"params\":{\"scope\":\"cash\",\"kind\":\"net\"}}"},{"referenceCode":"ms_70","displayName":"Tiền và tương đương tiền cuối kỳ (70 = 50+60+61)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_50+ms_60+ms_61"},{"referenceCode":"cash_unclassified","displayName":"Chưa phân loại","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"unclassified\"}}"},{"referenceCode":"h_cash_close","displayName":"","indentationLevel":0,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"in\",[\"TT99-111 Tiền\",\"TT99-112 Các khoản tương đương tiền\"]]"},{"referenceCode":"check_cash","displayName":"Chênh lệch kiểm: dòng tiền chưa phân loại","indentationLevel":0,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_70-h_cash_close"}]},{"templateName":"TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)","rows":[{"referenceCode":"heading_1","displayName":"I. Lưu chuyển tiền từ hoạt động kinh doanh","indentationLevel":0,"dataSource":"blankLine","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false},{"referenceCode":"ms_01","displayName":"1. Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"01\"}}"},{"referenceCode":"ms_02","displayName":"2. Tiền chi trả cho người cung cấp hàng hóa và dịch vụ","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"02\"}}"},{"referenceCode":"ms_03","displayName":"3. Tiền chi trả cho người lao động","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"03\"}}"},{"referenceCode":"ms_04","displayName":"4. Chi phí đi vay đã trả","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"04\"}}"},{"referenceCode":"ms_05","displayName":"5. Thuế thu nhập doanh nghiệp đã nộp","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"05\"}}"},{"referenceCode":"ms_06","displayName":"6. Tiền thu khác từ hoạt động kinh doanh","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"06\"}}"},{"referenceCode":"ms_07","displayName":"7. Tiền chi khác cho hoạt động kinh doanh","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"07\"}}"},{"referenceCode":"ms_20","displayName":"Lưu chuyển tiền thuần từ hoạt động kinh doanh","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_01+ms_02+ms_03+ms_04+ms_05+ms_06+ms_07"},{"referenceCode":"heading_10","displayName":"II. Lưu chuyển tiền từ hoạt động đầu tư","indentationLevel":0,"dataSource":"blankLine","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false},{"referenceCode":"ms_21","displayName":"1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"21\"}}"},{"referenceCode":"ms_22","displayName":"2. Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"22\"}}"},{"referenceCode":"ms_23","displayName":"3. Tiền chi cho vay, mua các công cụ nợ của đơn vị khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"23\"}}"},{"referenceCode":"ms_24","displayName":"4. Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"24\"}}"},{"referenceCode":"ms_25","displayName":"5. Tiền chi đầu tư góp vốn vào đơn vị khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"25\"}}"},{"referenceCode":"ms_26","displayName":"6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"26\"}}"},{"referenceCode":"ms_27","displayName":"7. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"27\"}}"},{"referenceCode":"ms_30","displayName":"Lưu chuyển tiền thuần từ hoạt động đầu tư","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_21+ms_22+ms_23+ms_24+ms_25+ms_26+ms_27"},{"referenceCode":"heading_19","displayName":"III. Lưu chuyển tiền từ hoạt động tài chính","indentationLevel":0,"dataSource":"blankLine","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false},{"referenceCode":"ms_31","displayName":"1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"31\"}}"},{"referenceCode":"ms_32","displayName":"2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu đã phát hành","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"32\"}}"},{"referenceCode":"ms_33","displayName":"3. Tiền thu từ đi vay","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"33\"}}"},{"referenceCode":"ms_34","displayName":"4. Tiền trả nợ gốc vay","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"34\"}}"},{"referenceCode":"ms_35","displayName":"5. Tiền trả nợ gốc thuê tài chính","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"35\"}}"},{"referenceCode":"ms_36","displayName":"6. Cổ tức, lợi nhuận đã trả cho chủ sở hữu","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":true,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"36\"}}"},{"referenceCode":"ms_40","displayName":"Lưu chuyển tiền thuần từ hoạt động tài chính","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_31+ms_32+ms_33+ms_34+ms_35+ms_36"},{"referenceCode":"ms_50","displayName":"Lưu chuyển tiền thuần trong kỳ (50 = 20+30+40)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"calculationFormula":"ms_20+ms_30+ms_40"},{"referenceCode":"ms_60","displayName":"Tiền và tương đương tiền đầu kỳ","indentationLevel":0,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"balanceType":"openingBalance","calculationFormula":"[\"account_category\",\"in\",[\"TT99-111 Tiền\",\"TT99-112 Các khoản tương đương tiền\"]]"},{"referenceCode":"ms_61","displayName":"Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.fxRevaluation\",\"params\":{\"scope\":\"cash\",\"kind\":\"net\"}}"},{"referenceCode":"ms_70","displayName":"Tiền và tương đương tiền cuối kỳ (70 = 50+60+61)","indentationLevel":0,"dataSource":"calculatedAmount","boldText":true,"italicText":false,"hiddenCalculation":false,"hideWhenEmpty":false,"reverseSign":false,"includeInCharts":true,"calculationFormula":"ms_50+ms_60+ms_61"},{"referenceCode":"cash_unclassified","displayName":"Chưa phân loại","indentationLevel":0,"dataSource":"customSource","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"{\"source\":\"tt99.cashDirect\",\"params\":{\"indicator\":\"unclassified\"}}"},{"referenceCode":"h_cash_close","displayName":"","indentationLevel":0,"dataSource":"accountData","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":false,"reverseSign":false,"balanceType":"closingBalance","calculationFormula":"[\"account_category\",\"in\",[\"TT99-111 Tiền\",\"TT99-112 Các khoản tương đương tiền\"]]"},{"referenceCode":"check_cash","displayName":"Chênh lệch kiểm: dòng tiền chưa phân loại","indentationLevel":0,"dataSource":"calculatedAmount","boldText":false,"italicText":false,"hiddenCalculation":true,"hideWhenEmpty":true,"reverseSign":false,"calculationFormula":"ms_70-h_cash_close"}]}];

type Row = Record<string, unknown>;

const str = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : '';

async function idsByNumber(
  knex: Knex,
  numbers: readonly string[],
): Promise<Map<string, Row>> {
  const rows = (await knex('accounts').whereIn(
    'account_number',
    [...numbers],
  )) as Row[];
  return new Map(rows.map((row) => [str(row.account_number), row]));
}

/** `a` with every id of `ids` replaced: the JSON of a closing run, the two numbers added where two keys become one. */
function remap(value: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') return ids.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => remap(item, ids));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      const next = ids.get(key) ?? key;
      const moved = remap(item, ids);
      const have = out[next];
      out[next] =
        have !== undefined && have && typeof have === 'object' && moved && typeof moved === 'object'
          ? add(have as Record<string, unknown>, moved as Record<string, unknown>)
          : moved;
    }
    return out;
  }
  return value;
}

function add(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...a };
  for (const [key, value] of Object.entries(b))
    out[key] =
      typeof out[key] === 'number' && typeof value === 'number'
        ? out[key] + value
        : value;
  return out;
}

/** Closes the hole a deleted leaf leaves in the nested-set numbers (a leaf takes two numbers). */
async function closeGap(knex: Knex, rgt: number): Promise<void> {
  await knex('accounts').where('lft', '>', rgt).update({ lft: knex.raw('lft - 2') });
  await knex('accounts').where('rgt', '>', rgt).update({ rgt: knex.raw('rgt - 2') });
}

const migration: MigrationDefinition = defineMigration({
  name: '202612090100_tt99_exact_chart',
  async up({ connection }) {
    const knex = await connection.client<Knex>();

    // ------------------------------------------------------------- the chart of accounts
    const company = (await knex('companies').where('id', 'main').first()) as
      | Row
      | undefined;
    if (company && str(company.chart_of_accounts) === 'vn_tt99_2025') {
      const found = await idsByNumber(knex, [
        ...MERGES.flat(),
      ]);
      const ids = new Map<string, string>();
      for (const [from, into] of MERGES) {
        const old = found.get(from);
        const target = found.get(into);
        if (old && target) ids.set(str(old.id), str(target.id));
      }
      // The columns that name an account: each id that goes becomes the id that stays.
      for (const [table, column] of ACCOUNT_COLUMNS) {
        if (!(await knex.schema.hasTable(table))) continue;
        if (!(await knex.schema.hasColumn(table, column))) continue;
        for (const [from, into] of ids)
          await knex(table).where(column, from).update({ [column]: into });
      }
      // The ledger's list of the other side, by id: replace the text of each id (an id is a UUID, it names nothing else).
      for (const [table, column] of AGAINST_BY_ID) {
        if (!(await knex.schema.hasTable(table))) continue;
        for (const [from, into] of ids)
          await knex(table)
            .where(column, 'like', `%${from}%`)
            .update({ [column]: knex.raw('replace(??, ?, ?)', [column, from, into]) });
      }
      // The lists by name, as text: the name of the account that goes becomes the name of the one that stays.
      for (const [table, column] of AGAINST_BY_NAME) {
        if (!(await knex.schema.hasTable(table))) continue;
        for (const [from, into] of NAMES)
          await knex(table)
            .where(column, 'like', `%${from}%`)
            .update({ [column]: knex.raw('replace(??, ?, ?)', [column, from, into]) });
      }
      // The closing run's JSON.
      for (const [table, column] of JSON_COLUMNS) {
        if (!(await knex.schema.hasTable(table))) continue;
        const rows = await knex<Row>(table).select('id', column);
        for (const row of rows) {
          const raw = row[column];
          const text = typeof raw === 'string' ? raw : raw === null ? '' : JSON.stringify(raw);
          if (![...ids.keys()].some((id) => text.includes(id))) continue;
          const next = remap(typeof raw === 'string' ? JSON.parse(raw) : raw, ids);
          await knex(table)
            .where('id', row.id as string)
            .update({
              [column]: typeof raw === 'string' ? JSON.stringify(next) : next,
            });
        }
      }
      // The tree: the removed leaves go, highest `lft` first so the numbers read stay right.
      const gone = [...ids.keys()];
      if (gone.length) {
        const nodes = (await knex('accounts')
          .whereIn('id', gone)
          .orderBy('lft', 'desc')) as Row[];
        for (const node of nodes) {
          await knex('accounts').where('id', node.id as string).delete();
          await closeGap(knex, Number(node.rgt));
        }
      }
      // The three that stay: leaves again, with the type and the group of the statements.
      const stay = await idsByNumber(knex, ['632', '3388', '413']);
      const set = async (
        number: string,
        values: Record<string, unknown>,
      ): Promise<void> => {
        const row = stay.get(number);
        if (!row) return;
        await knex('accounts')
          .where('id', str(row.id))
          .update({ ...values, is_group: false, updated_at: new Date() });
      };
      await set('632', {
        account_type: 'costOfGoodsSold',
        account_category: 'TT99-B02-11 Giá vốn hàng bán',
      });
      await set('3388', {
        account_type: 'temporary',
        account_category: 'TT99-320 Phải trả, phải nộp khác',
      });
      await set('413', {});
      // The roots.
      for (const [from, into] of ROOTS) {
        const normal = into
          .normalize('NFD')
          .replace(/\p{Mn}/gu, '')
          .replace(/[đĐ]/gu, 'd')
          .toLowerCase();
        await knex('accounts')
          .whereNull('parent_account')
          .where('name', from)
          .update({
            name: into,
            code: into,
            search_text: `|${normal}|${normal}||`,
            updated_at: new Date(),
          });
      }
    }

    // ------------------------------------------------------------- the statement templates
    if (await knex.schema.hasTable('financial_report_templates')) {
      for (const template of TEMPLATES) {
        const row = (await knex('financial_report_templates')
          .where('name', template.templateName)
          .first()) as Row | undefined;
        if (!row) continue;
        await knex('financial_report_rows').where('document_id', str(row.id)).delete();
        const rows = template.rows.map((item, index) => ({
          id: randomUUID(),
          document_id: str(row.id),
          sort: index + 1,
          reference_code: item.referenceCode,
          display_name: item.displayName,
          indentation_level: item.indentationLevel,
          data_source: item.dataSource,
          balance_type: item.balanceType ?? null,
          bold_text: item.boldText,
          italic_text: item.italicText,
          hidden_calculation: item.hiddenCalculation,
          hide_when_empty: item.hideWhenEmpty,
          reverse_sign: item.reverseSign,
          calculation_formula: item.calculationFormula ?? null,
          include_in_charts: item.includeInCharts ?? false,
          color: null,
          fieldtype: null,
          advanced_filtering: false,
        }));
        for (let at = 0; at < rows.length; at += 50)
          await knex('financial_report_rows').insert(rows.slice(at, at + 50));
        await knex('financial_report_templates')
          .where('id', str(row.id))
          .update({ updated_at: new Date() });
      }
    }

    // ------------------------------------------------------------- the print templates' description
    if (await knex.schema.hasTable('print_templates'))
      for (const [seedKey, from, into] of DESCRIPTIONS)
        await knex('print_templates')
          .where({ seed_key: seedKey, description: from })
          .update({ description: into });
  },

  async down({ connection }) {
    const knex = await connection.client<Knex>();
    const company = (await knex('companies').where('id', 'main').first()) as
      | Row
      | undefined;
    if (!company || str(company.chart_of_accounts) !== 'vn_tt99_2025') return;
    // The roots, back to the old names.
    for (const [from, into] of ROOTS) {
      const normal = from
        .normalize('NFD')
        .replace(/\p{Mn}/gu, '')
        .replace(/[đĐ]/gu, 'd')
        .toLowerCase();
      await knex('accounts')
        .whereNull('parent_account')
        .where('name', into)
        .update({ name: from, code: from, search_text: `|${normal}|${normal}||` });
    }
    // The five accounts, empty, as the last children of the account that stood in their place.
    const parents = await idsByNumber(knex, ['632', '3388', '413']);
    const made = new Map<string, string>();
    const specs: readonly {
      number: string;
      name: string;
      parent: string;
      type: string | null;
      category: string | null;
    }[] = [
      { number: '6321', name: 'Giá vốn hàng bán (chi tiết)', parent: '632', type: 'costOfGoodsSold', category: 'TT99-B02-11 Giá vốn hàng bán' },
      { number: '6322', name: 'Chênh lệch giá trị kho', parent: '632', type: 'stockAdjustment', category: 'TT99-B02-11 Giá vốn hàng bán' },
      { number: '33881', name: 'Các khoản phải trả, phải nộp khác', parent: '3388', type: null, category: 'TT99-320 Phải trả, phải nộp khác' },
      { number: '33882', name: 'Tài khoản tạm đầu kỳ', parent: '3388', type: 'temporary', category: null },
      { number: '4131', name: 'Chênh lệch tỷ giá do đánh giá lại cuối kỳ', parent: '413', type: 'equity', category: 'TT99-417 Chênh lệch tỷ giá hối đoái' },
    ];
    for (const spec of specs) {
      const parent = parents.get(spec.parent);
      if (!parent) continue;
      const fresh = (await knex('accounts').where('id', str(parent.id)).first()) as Row;
      const at = Number(fresh.rgt);
      await knex('accounts').where('lft', '>=', at).update({ lft: knex.raw('lft + 2') });
      await knex('accounts').where('rgt', '>=', at).update({ rgt: knex.raw('rgt + 2') });
      const id = randomUUID();
      const code = `${spec.number} - ${spec.name}`;
      const normal = (text: string): string =>
        text
          .normalize('NFD')
          .replace(/\p{Mn}/gu, '')
          .replace(/[đĐ]/gu, 'd')
          .toLowerCase();
      await knex('accounts').insert({
        id,
        code,
        active: true,
        owner_id: fresh.owner_id ?? null,
        created_by_id: fresh.created_by_id ?? null,
        updated_by_id: fresh.updated_by_id ?? null,
        search_text: `|${normal(code)}|${normal(spec.name)}|${spec.number}|`,
        created_at: new Date(),
        updated_at: new Date(),
        name: spec.name,
        account_number: spec.number,
        root_type: fresh.root_type,
        report_type: fresh.report_type,
        account_currency: fresh.account_currency,
        account_type: spec.type,
        tax_rate: null,
        freeze_account: 'no',
        balance_must_be: null,
        is_group: false,
        parent_account: str(parent.id),
        lft: at,
        rgt: at + 1,
        old_parent: str(parent.id),
        account_category: spec.category,
        include_in_gross: false,
      });
      made.set(spec.number, id);
      // The parent grows by two: its own `rgt` was shifted with the others, the new child sits inside it.
    }
    for (const parent of ['632', '3388'])
      await knex('accounts')
        .where('account_number', parent)
        .update({ is_group: true, account_type: null, account_category: null });
    // The company's defaults the old chart named.
    const defaults: Record<string, unknown> = {};
    if (made.has('6321')) defaults.default_expense_account = made.get('6321');
    if (made.has('4131'))
      defaults.unrealized_exchange_gain_loss_account = made.get('4131');
    if (Object.keys(defaults).length)
      await knex('companies').where('id', 'main').update(defaults);
  },
});

export default migration;
