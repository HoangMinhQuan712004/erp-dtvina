/**
 * What a refusal says to a person who reads Vietnamese or Chinese. The rules write their refusals as English sentences
 * with no code of their own; where one reaches a person as it was written (the Excel preview and error file, the notice
 * of a nightly job), it is put into words here, in one place. The families an import meets are worded (a box left empty,
 * something not found or turned off, a negative figure, a wrong status, a name already taken); any other sentence reads
 * as one plain line that points at the column, never as English.
 */

type Words = readonly [vi: string, zh: string];

const NOUNS: Readonly<Record<string, Words>> = {
  customer: ['khách hàng', '客户'],
  supplier: ['nhà cung cấp', '供应商'],
  party: ['đối tác', '往来单位'],
  'party type': ['loại đối tác', '往来单位类型'],
  item: ['mặt hàng', '物料'],
  'item group': ['nhóm hàng', '物料组'],
  warehouse: ['kho', '仓库'],
  bom: ['định mức', '物料清单'],
  account: ['tài khoản', '科目'],
  amount: ['số tiền', '金额'],
  quantity: ['số lượng', '数量'],
  'counted quantity or rate': ['số đếm hoặc đơn giá', '盘点数量或单价'],
  rate: ['đơn giá', '单价'],
  'price list': ['bảng giá', '价格表'],
  'sales order': ['đơn bán', '销售订单'],
  'delivery note': ['phiếu giao', '发货单'],
  invoice: ['hoá đơn', '发票'],
  receipt: ['phiếu nhận', '收货单'],
  unit: ['đơn vị', '单位'],
  'mode of payment': ['hình thức thanh toán', '付款方式'],
  'payment terms template': ['mẫu điều khoản thanh toán', '付款条款模板'],
  'taxes template': ['mẫu thuế', '税费模板'],
  'taxes and charges template': ['mẫu thuế và phí', '税费模板'],
  'item tax template': ['mẫu thuế mặt hàng', '物料税模板'],
  'type of entry': ['loại phiếu', '单据类型'],
  asset: ['tài sản', '资产'],
  'job card': ['phiếu công đoạn', '工序卡'],
  batch: ['lô', '批次'],
  barcode: ['mã vạch', '条码'],
  'finished good': ['thành phẩm', '成品'],
  'order line': ['dòng đơn hàng', '订单行'],
  'serial number': ['số sê-ri', '序列号'],
  'work order': ['lệnh sản xuất', '工单'],
  order: ['đơn hàng', '订单'],
  quotation: ['báo giá', '报价单'],
  document: ['chứng từ', '单据'],
  'quotation line': ['dòng báo giá', '报价行'],
};

const nounOf = (words: string): Words | undefined =>
  NOUNS[words.toLowerCase().replace(/^(the|a|an) /u, '')];

const capital = (text: string): string =>
  text.charAt(0).toLocaleUpperCase('vi') + text.slice(1);

/** Each family: the sentence as the rules write it, and its words. `part` reads a noun, or keeps a name as written. */
const FAMILIES: readonly (readonly [
  RegExp,
  (found: RegExpExecArray, part: (words: string) => string) => string,
  (found: RegExpExecArray, part: (words: string) => string) => string,
])[] = [
  [
    /^Only a draft or returned document can be edited\.$/u,
    () => 'trạng thái đã đổi',
    () => '状态已变更',
  ],
  [
    /^A turned-off record cannot be edited\.$/u,
    () => 'Bản ghi này đã ngừng dùng, không sửa được.',
    () => '该记录已停用，无法修改。',
  ],
  [
    /^.+ cannot be edited after approval(?:; only .+)?\.$/u,
    () => 'Chứng từ đã duyệt, không sửa được ô này.',
    () => '单据已审批，无法修改该内容。',
  ],
  [
    /^Only (?:a |an )?draft .+\.$/u,
    () => 'Chỉ làm được khi chứng từ còn nháp.',
    () => '仅草稿单据可以执行此操作。',
  ],
  [
    /^Only (?:a |an )?(?:approved|submitted) .+\.$/u,
    () => 'Chỉ làm được khi chứng từ đã duyệt.',
    () => '仅已审批单据可以执行此操作。',
  ],
  [
    /^(Order|Delivery note) (\S+) is (?:not (?:approved|confirmed).*|on hold or closed|closed.*)\.$/u,
    (m, part) =>
      `${capital(part(m[1]))} ${m[2]} chưa duyệt, đã đóng hoặc đã huỷ.`,
    (m, part) => `${part(m[1])}${m[2]}未审批、已关闭或已取消。`,
  ],
  [
    /^Stock (?:transactions|vouchers) on or before (\d{4}-\d{2}-\d{2}) are closed.*\.$/u,
    (m) => `Kho đã khoá sổ đến ngày ${m[1]}, không ghi được nữa.`,
    (m) => `库存已结账至${m[1]}，无法再记账。`,
  ],
  [
    /^(Item|Item group|Account|Price list|Batch|Serial number|Warehouse|Customer|Supplier) (.+?) (?:does not exist(?: for .+)?|was not found)\.$/u,
    (m, part) => `Không tìm thấy ${part(m[1])} ${m[2]}.`,
    (m, part) => `找不到${part(m[1])}${m[2]}。`,
  ],
  [
    /^Choose the warehouse (?:that (?:receives|delivers) |for |)(.+?)(?: is taken from| goes back to|)\.$/u,
    (m, part) => `Chưa chọn kho cho ${part(m[1])}.`,
    (m, part) => `请为${part(m[1])}选择仓库。`,
  ],
  [
    /^Choose (?:the |a |an |)(.+?)\.$/u,
    (m, part) => `Chưa chọn ${part(m[1])}.`,
    (m, part) => `请选择${part(m[1])}。`,
  ],
  [
    /^(?:The )?(.+?) (?:is|are) required\.$/u,
    (m, part) => `Chưa nhập ${part(m[1])}.`,
    (m, part) => `请填写${part(m[1])}。`,
  ],
  [
    /^(?:The )?(customer|supplier|item|warehouse) (.+) is not in use\.$/u,
    (m, part) => `${capital(part(m[1]))} ${m[2]} đã ngừng dùng.`,
    (m, part) => `${part(m[1])}${m[2]}已停用。`,
  ],
  [
    /^(?:The )?(.+?) (?:is not in use|is no longer in use|has been disabled|is disabled|is turned off)\.$/u,
    (m, part) => `${capital(part(m[1]))} đã ngừng dùng.`,
    (m, part) => `${part(m[1])}已停用。`,
  ],
  [
    /^(?:The )?(.+?) cannot be negative\.$/iu,
    (m, part) => `${capital(part(m[1]))} không được âm.`,
    (m, part) => `${part(m[1])}不能为负数。`,
  ],
  [
    /^(?:The )?(.+?) must be (?:above|greater than|more than) (?:zero|0)\.$/iu,
    (m, part) => `${capital(part(m[1]))} phải lớn hơn 0.`,
    (m, part) => `${part(m[1])}必须大于零。`,
  ],
  [
    /^The (?:name|number|code) is already used by another .+\.$/u,
    () => 'Mã hoặc tên này đã có ở bản ghi khác.',
    () => '该编号或名称已被其他记录使用。',
  ],
  [
    /^(.+?) is already used by .+\.$/u,
    (m, part) => `${capital(part(m[1]))} đã có ở bản ghi khác.`,
    (m, part) => `${part(m[1])}已被其他记录使用。`,
  ],
  [
    /^(.+?) already exists\.$/u,
    (m, part) => `${capital(part(m[1]))} đã có rồi.`,
    (m, part) => `${part(m[1])}已存在。`,
  ],
  [
    /^(?:The )?(.+?) (?:does not exist(?: for .+)?|was not found|no longer exists)\.$/u,
    (m, part) => `Không tìm thấy ${part(m[1])}.`,
    (m, part) => `找不到${part(m[1])}。`,
  ],
  [
    /iscountPercentage: at (?:least 0|most 100)$/u,
    () => 'Chiết khấu phải từ 0 đến 100%.',
    () => '折扣应在 0 到 100% 之间。',
  ],
  [
    /discountAmount: outside nothing and the total before it$/u,
    () => 'Giảm giá phải từ 0 đến tiền hàng.',
    () => '折扣金额应在 0 到货款之间。',
  ],
];

/** Refusals with a code of their own, whatever their sentence says. */
const REASONS: Readonly<Record<string, Words>> = {
  APPROVERS_NOT_FOUND: [
    'Không tìm được người duyệt cho một bước. Nhờ quản trị xem lại luồng duyệt.',
    '某个步骤找不到审批人。请管理员检查审批流程。',
  ],
  NOBODY_APPROVES: [
    'Không có ai duyệt chứng từ này. Nhờ quản trị xem lại luồng duyệt.',
    '该单据没有任何审批人。请管理员检查审批流程。',
  ],
};

/** Which goods are short, where, how much is there and how much is asked (the stock ledger's refusal). */
function shortageWords(
  metadata: Readonly<Record<string, unknown>> | undefined,
  at: 0 | 1,
): string | undefined {
  const rows = metadata?.shortages;
  if (!Array.isArray(rows) || !rows.length) return undefined;
  const figure = (value: unknown): string =>
    Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 6 });
  const said = (rows as Record<string, unknown>[]).map((row) => {
    const item = String(row.itemName ?? row.itemCode);
    const place = String(row.warehouseName ?? row.warehouse);
    const uom = typeof row.uom === 'string' ? row.uom : '';
    if (
      typeof row.have === 'number' &&
      typeof row.need === 'number' &&
      row.have < row.need
    )
      return at === 0
        ? `${item} ở ${place} đang có ${figure(row.have)}, cần ${figure(row.need)} ${uom}`.trim()
        : `${place}中的${item}现有${figure(row.have)}，需要${figure(row.need)} ${uom}`.trim();
    return at === 0
      ? `${item} ở ${place} thiếu ${figure(row.shortBy)} ${uom}`.trim()
      : `${place}中的${item}缺少${figure(row.shortBy)} ${uom}`.trim();
  });
  return at === 0
    ? `Không đủ hàng trong kho: ${said.join('; ')}.`
    : `库存不足：${said.join('；')}。`;
}

/**
 * The refusal in the reader's language; an English reader gets it as written. `column` is the title of the box it is
 * about, said when the sentence has no words here.
 */
export function refusalWords(
  error: {
    readonly reason?: unknown;
    readonly message: string;
    readonly metadata?: Readonly<Record<string, unknown>>;
  },
  locale: string,
  column?: string,
): string {
  const at = locale.startsWith('vi') ? 0 : locale.startsWith('zh') ? 1 : -1;
  if (at === -1) return error.message;
  const coded =
    typeof error.reason === 'string' ? REASONS[error.reason] : undefined;
  if (coded) return coded[at];
  if (error.reason === 'ACCOUNTING_STOCK_NEGATIVE') {
    const short = shortageWords(error.metadata, at);
    if (short) return short;
  }
  // "Row 3: …" and "Item name: …" keep their lead; the rest is the sentence to word.
  const lead = /^(?:Row #?(\d+)|([^:.]+)): (.+)$/u.exec(error.message);
  const sentence = lead ? capital(lead[3]) : error.message;
  const prefix = lead
    ? lead[1]
      ? `${at === 0 ? 'Dòng ' : '行'}${lead[1]}: `
      : `${lead[2]}: `
    : '';
  const part = (words: string): string => {
    const known = nounOf(words)?.[at];
    if (known) return known;
    // "at least one line", a box's own name: said by the column where there is one; a record's name stays.
    const name = words.replace(/^(?:the|a|an) /iu, '');
    return /^[a-z]+(?:[A-Z][a-z]+)+$|^[a-z ]+$/u.test(name)
      ? column
        ? `“${column}”`
        : at === 0
          ? 'giá trị cần thiết'
          : '必填内容'
      : name;
  };
  for (const [pattern, ...say] of FAMILIES) {
    const found = pattern.exec(sentence);
    if (found) return prefix + say[at](found, part);
  }
  if (column)
    return `${prefix}${at === 0 ? `Giá trị ở cột “${column}” không được nhận.` : `“${column}”列的值不被接受。`}`;
  return `${prefix}${at === 0 ? 'Máy chủ không nhận dòng này; kiểm lại các ô đã nhập.' : '该行不被接受，请检查填写的内容。'}`;
}
