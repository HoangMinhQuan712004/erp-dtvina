/**
 * The words of the printed contract. They belong to the paper and not to the screen: a person working in Vietnamese prints the
 * English one, so both are here and none is in `locales/`. The two say the same articles in the same order.
 */
export type PrintLanguage = 'vi' | 'en';

interface Party {
  readonly heading: string;
  readonly sign: string;
}
export interface PrintText {
  readonly locale: string;
  readonly state: string;
  readonly motto: string;
  readonly heading: string;
  readonly number: (number: string) => string;
  readonly basis: readonly string[];
  readonly quoted: (number: string, date: string) => string;
  readonly today: (date: string) => string;
  readonly buyer: Party;
  readonly seller: Party;
  readonly party: Readonly<
    Record<'name' | 'address' | 'taxId' | 'phone' | 'rep', string>
  >;
  readonly intro: string;
  readonly goods: string;
  readonly columns: Readonly<
    Record<'no' | 'name' | 'uom' | 'qty' | 'rate' | 'amount', string>
  >;
  readonly totals: Readonly<
    Record<'goods' | 'discount' | 'charges' | 'vat' | 'total', string>
  >;
  readonly inWords: string;
  readonly value: string;
  readonly valueIs: (amount: string, words: string) => string;
  readonly deposit: (percent: string, amount: string) => string;
  readonly rest: (percent: string, amount: string) => string;
  readonly transfer: string;
  readonly delivery: string;
  readonly inForce: (start: string, end: string) => string;
  readonly place: (address: string) => string;
  readonly papers: string;
  readonly quality: string;
  readonly qualityText: readonly string[];
  readonly duties: string;
  readonly dutiesText: readonly string[];
  readonly general: string;
  readonly generalText: readonly string[];
  readonly signHint: string;
}

export const PRINT_TEXT: Readonly<Record<PrintLanguage, PrintText>> = {
  vi: {
    locale: 'vi-VN',
    state: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
    motto: 'Độc lập - Tự do - Hạnh phúc',
    heading: 'HỢP ĐỒNG MUA BÁN HÀNG HÓA',
    number: (number) => `Số: ${number}/HĐMB`,
    basis: [
      'Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015;',
      'Căn cứ Luật Thương mại số 36/2005/QH11 ngày 14/06/2005;',
      'Căn cứ nhu cầu và khả năng của hai bên.',
    ],
    quoted: (number, date) => `Căn cứ báo giá số ${number} ngày ${date}.`,
    today: (date) => `Hôm nay, ngày ${date}, chúng tôi gồm:`,
    buyer: { heading: 'BÊN A (BÊN MUA)', sign: 'ĐẠI DIỆN BÊN A' },
    seller: { heading: 'BÊN B (BÊN BÁN)', sign: 'ĐẠI DIỆN BÊN B' },
    party: {
      name: 'Tên đơn vị',
      address: 'Địa chỉ',
      taxId: 'Mã số thuế',
      phone: 'Điện thoại',
      rep: 'Đại diện',
    },
    intro:
      'Hai bên thống nhất ký kết hợp đồng mua bán hàng hóa với các điều khoản sau:',
    goods: 'Điều 1. Hàng hóa, số lượng, đơn giá',
    columns: {
      no: 'STT',
      name: 'Tên hàng',
      uom: 'ĐVT',
      qty: 'Số lượng',
      rate: 'Đơn giá (đồng)',
      amount: 'Thành tiền (đồng)',
    },
    totals: {
      goods: 'Cộng tiền hàng',
      discount: 'Chiết khấu',
      charges: 'Phí khác',
      vat: 'Thuế GTGT',
      total: 'Tổng cộng tiền thanh toán',
    },
    inWords: 'Bằng chữ',
    value: 'Điều 2. Giá trị hợp đồng và phương thức thanh toán',
    valueIs: (amount, words) =>
      `Giá trị hợp đồng (đã gồm thuế GTGT): ${amount} đồng (${words}).`,
    deposit: (percent, amount) =>
      `Đợt 1: Bên A đặt cọc ${percent}% giá trị hợp đồng, tương đương ${amount} đồng, trong vòng 05 ngày kể từ ngày ký.`,
    rest: (percent, amount) =>
      `Thanh toán ${percent}% giá trị hợp đồng, tương đương ${amount} đồng, sau khi Bên A nhận đủ hàng và hóa đơn GTGT hợp lệ.`,
    transfer: 'Hình thức thanh toán: chuyển khoản vào tài khoản của Bên B.',
    delivery: 'Điều 3. Thời gian, địa điểm giao hàng',
    inForce: (start, end) =>
      end
        ? `Hợp đồng có hiệu lực từ ${start} đến ${end}. Hàng giao theo từng đơn đặt hàng trong thời gian này.`
        : `Hợp đồng có hiệu lực từ ${start}. Hàng giao theo từng đơn đặt hàng.`,
    place: (address) => `Địa điểm giao hàng: ${address}.`,
    papers: 'Bên B giao hàng kèm phiếu xuất kho và phiếu kiểm tra kích thước.',
    quality: 'Điều 4. Chất lượng và bảo hành',
    qualityText: [
      'Hàng hóa đúng bản vẽ, dung sai và chứng chỉ vật liệu hai bên đã duyệt.',
      'Bên A kiểm tra khi nhận hàng. Hàng không đạt do lỗi của Bên B được Bên B sửa hoặc đổi miễn phí.',
    ],
    duties: 'Điều 5. Trách nhiệm của hai bên',
    dutiesText: [
      'Bên A: đặt hàng theo kế hoạch, nhận hàng và thanh toán đúng hạn.',
      'Bên B: sản xuất, giao hàng đúng chất lượng, số lượng, tiến độ; cung cấp hóa đơn GTGT và hồ sơ kiểm tra.',
    ],
    general: 'Điều 6. Điều khoản chung',
    generalText: [
      'Hai bên cam kết thực hiện đúng các điều khoản. Tranh chấp phát sinh được giải quyết bằng thương lượng, nếu không thành sẽ đưa ra Tòa án có thẩm quyền.',
      'Hợp đồng lập thành 02 bản có giá trị pháp lý như nhau, mỗi bên giữ 01 bản.',
    ],
    signHint: '(Ký, ghi rõ họ tên, đóng dấu)',
  },
  en: {
    locale: 'en-US',
    state: 'SOCIALIST REPUBLIC OF VIETNAM',
    motto: 'Independence - Freedom - Happiness',
    heading: 'SALES CONTRACT',
    number: (number) => `No.: ${number}/HĐMB`,
    basis: [
      'Pursuant to the Civil Code No. 91/2015/QH13 dated 24/11/2015;',
      'Pursuant to the Commercial Law No. 36/2005/QH11 dated 14/06/2005;',
      'Pursuant to the needs and the capacity of both parties.',
    ],
    quoted: (number, date) =>
      `Pursuant to quotation No. ${number} dated ${date}.`,
    today: (date) => `Today, ${date}, we are:`,
    buyer: { heading: 'PARTY A (THE BUYER)', sign: 'FOR PARTY A' },
    seller: { heading: 'PARTY B (THE SELLER)', sign: 'FOR PARTY B' },
    party: {
      name: 'Company',
      address: 'Address',
      taxId: 'Tax code',
      phone: 'Telephone',
      rep: 'Represented by',
    },
    intro:
      'Both parties agree to sign this contract for the sale of goods on the following terms:',
    goods: 'Article 1. Goods, quantity and price',
    columns: {
      no: 'No.',
      name: 'Description',
      uom: 'Unit',
      qty: 'Quantity',
      rate: 'Unit price (VND)',
      amount: 'Amount (VND)',
    },
    totals: {
      goods: 'Total of goods',
      discount: 'Discount',
      charges: 'Other charges',
      vat: 'VAT',
      total: 'Total payable',
    },
    inWords: 'In words',
    value: 'Article 2. Contract value and payment',
    valueIs: (amount, words) =>
      `Contract value (VAT included): VND ${amount} (${words}).`,
    deposit: (percent, amount) =>
      `First payment: Party A pays a deposit of ${percent}% of the contract value, equal to VND ${amount}, within 05 days from the signing date.`,
    rest: (percent, amount) =>
      `Payment of ${percent}% of the contract value, equal to VND ${amount}, after Party A has received all goods and a valid VAT invoice.`,
    transfer: 'Method of payment: bank transfer to the account of Party B.',
    delivery: 'Article 3. Time and place of delivery',
    inForce: (start, end) =>
      end
        ? `This contract is in force from ${start} to ${end}. Goods are delivered by each purchase order within this time.`
        : `This contract is in force from ${start}. Goods are delivered by each purchase order.`,
    place: (address) => `Place of delivery: ${address}.`,
    papers:
      'Party B delivers the goods with a delivery slip and a dimensional inspection report.',
    quality: 'Article 4. Quality and warranty',
    qualityText: [
      'Goods conform to the drawings, tolerances and material certificates approved by both parties.',
      'Party A inspects the goods on receipt. Goods that fail through the fault of Party B are repaired or replaced by Party B free of charge.',
    ],
    duties: 'Article 5. Responsibilities of the parties',
    dutiesText: [
      'Party A: places orders as planned, receives the goods and pays on time.',
      'Party B: makes and delivers the goods in the agreed quality, quantity and time; provides the VAT invoice and the inspection records.',
    ],
    general: 'Article 6. General terms',
    generalText: [
      'Both parties commit to these terms. Disputes are settled by negotiation, failing which they are brought to the competent court.',
      'This contract is made in 02 copies of equal legal value; each party keeps 01 copy.',
    ],
    signHint: '(Signature, full name and stamp)',
  },
};
