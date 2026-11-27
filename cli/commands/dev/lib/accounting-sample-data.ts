/**
 * Dữ liệu mẫu cho môi trường dev (lệnh `app dev seed-accounting`): một công ty thương mại Việt Nam, đủ lớn để kiểm cây nhiều
 * cấp và danh sách nhiều trang. Chỉ là dữ liệu: cách ghi và luật kiểm nằm ở `accounting-sample.ts`. Mọi bản ghi tìm theo tên
 * (hoặc số hiệu tài khoản), nên chạy lại không tạo trùng. Tên các nhóm gốc ("Tất cả nhóm khách hàng"…) do migration tạo.
 *
 * Những nút đang có trên dev (ví dụ nhóm "Khách lẻ", khu vực "Miền Bắc") là lá và không được sửa, nên cây mẫu dùng tên khác
 * (khu vực "Bắc Bộ", "Trung Bộ", "Nam Bộ") thay vì biến chúng thành nhóm.
 */

/** Một nút của cây: `children` rỗng hay không có là lá. */
export interface TreeNode {
  readonly name: string;
  readonly children?: readonly TreeNode[];
}

const leaf = (name: string): TreeNode => ({ name });
const group = (name: string, ...children: TreeNode[]): TreeNode => ({
  name,
  children,
});

/** Cây dưới nút gốc đã có của từng danh mục. */
export const COST_CENTER_TREE: readonly TreeNode[] = [
  group(
    'Khối Kinh doanh',
    leaf('Phòng Kinh doanh miền Bắc'),
    leaf('Phòng Kinh doanh miền Nam'),
    leaf('Chi nhánh Đà Nẵng'),
  ),
  group('Khối Kho vận', leaf('Kho trung tâm Hà Nội'), leaf('Kho Bình Dương')),
  group(
    'Khối Văn phòng',
    leaf('Phòng Kế toán'),
    leaf('Phòng Nhân sự và Hành chính'),
  ),
];

export const CUSTOMER_GROUP_TREE: readonly TreeNode[] = [
  group('Doanh nghiệp', leaf('Đại lý cấp 1'), leaf('Đại lý cấp 2')),
  group(
    'Bán lẻ',
    leaf('Cửa hàng tiện lợi'),
    leaf('Siêu thị mini'),
    leaf('Khách lẻ cá nhân'),
  ),
  group(
    'Khách hàng chính phủ',
    leaf('Cơ quan nhà nước'),
    leaf('Trường học và bệnh viện'),
  ),
];

export const TERRITORY_TREE: readonly TreeNode[] = [
  group(
    'Bắc Bộ',
    leaf('Hà Nội'),
    leaf('Hải Phòng'),
    leaf('Quảng Ninh'),
    leaf('Bắc Ninh'),
  ),
  group(
    'Trung Bộ',
    leaf('Thanh Hóa'),
    leaf('Nghệ An'),
    leaf('Đà Nẵng'),
    leaf('Khánh Hòa'),
  ),
  group(
    'Nam Bộ',
    leaf('TP. Hồ Chí Minh'),
    leaf('Bình Dương'),
    leaf('Đồng Nai'),
    leaf('Cần Thơ'),
  ),
];

export const SUPPLIER_GROUP_TREE: readonly TreeNode[] = [
  group(
    'Nhà sản xuất',
    leaf('Nhà sản xuất trong nước'),
    leaf('Nhà sản xuất nước ngoài'),
  ),
  leaf('Nhà phân phối'),
  group(
    'Nhà cung cấp dịch vụ',
    leaf('Vận tải và logistics'),
    leaf('Dịch vụ văn phòng'),
  ),
];

export const ITEM_GROUP_TREE: readonly TreeNode[] = [
  group(
    'Thiết bị văn phòng',
    group(
      'Máy tính và linh kiện',
      leaf('Laptop và máy tính để bàn'),
      leaf('Linh kiện và phụ kiện'),
    ),
    leaf('Thiết bị mạng'),
    leaf('Máy in và mực in'),
  ),
  group('Vật tư tiêu hao', leaf('Giấy các loại'), leaf('Dụng cụ viết')),
  group('Hàng gia dụng', leaf('Đồ điện gia dụng'), leaf('Dụng cụ nhà bếp')),
  group('Thực phẩm và đồ uống', leaf('Cà phê và trà'), leaf('Thực phẩm khô')),
  group(
    'Dịch vụ',
    leaf('Dịch vụ lắp đặt và bảo trì'),
    leaf('Dịch vụ vận chuyển'),
    leaf('Dịch vụ tư vấn'),
  ),
];

export const FISCAL_YEARS = [
  { name: '2025', start: '2025-01-01', end: '2025-12-31' },
  { name: '2026', start: '2026-01-01', end: '2026-12-31' },
] as const;

/** Tên công ty mẫu, đặt thay cho tên trống hoặc tên mặc định "Công ty"; tên người dùng đã đặt thì giữ. */
export const COMPANY_NAME = 'Công ty TNHH Thương mại Minh An';
/** Tên mà sổ sách có lúc mới tạo: coi như chưa đặt tên. */
export const DEFAULT_COMPANY_NAME = 'Công ty';

/** Mã số thuế giả hợp lệ của công ty (mười số, số cuối là số kiểm theo trọng số của cơ quan thuế). */
export const COMPANY_TAX_ID = '0312345673';

export const UNITS_OF_MEASURE = [
  { name: 'Cái', wholeNumber: true },
  { name: 'Hộp', wholeNumber: true },
  { name: 'Thùng', wholeNumber: true },
  { name: 'Kg', wholeNumber: false },
  { name: 'Giờ', wholeNumber: false },
] as const;

export const BANKS = [
  {
    name: 'Vietcombank',
    swift: 'BFTVVNVX',
    website: 'https://www.vietcombank.com.vn',
  },
  { name: 'BIDV', swift: 'BIDVVNVX', website: 'https://www.bidv.com.vn' },
  {
    name: 'VietinBank',
    swift: 'ICBVVNVX',
    website: 'https://www.vietinbank.vn',
  },
  {
    name: 'Techcombank',
    swift: 'VTCBVNVX',
    website: 'https://www.techcombank.com.vn',
  },
  { name: 'ACB', swift: 'ASCBVNVX', website: 'https://acb.com.vn' },
  { name: 'MB', swift: 'MSCBVNVX', website: 'https://www.mbbank.com.vn' },
] as const;

/**
 * Tài khoản sổ cái của ba tài khoản ngân hàng, con của 112 "Tiền gửi không kỳ hạn" (112 thành tài khoản tổng hợp). Sơ đồ TT99
 * của ứng dụng nạp 112 là lá loại Ngân hàng; lệnh mở các tài khoản con ngang hàng với 112, chuyển các khoản đã trỏ vào 112
 * sang con, rồi mới biến 112 thành nhóm và chuyển ba con vào dưới nó. Số 1121 là tài khoản của ngân hàng mặc định.
 */
export const BANK_PARENT_ACCOUNT = '112';
export const BANK_LEDGER_ACCOUNTS = [
  { number: '1121', name: 'Tiền gửi ngân hàng Vietcombank' },
  { number: '1122', name: 'Tiền gửi ngân hàng BIDV' },
  { number: '1123', name: 'Tiền gửi ngân hàng Techcombank' },
] as const;

export const BANK_ACCOUNTS = [
  {
    name: 'Tài khoản VND chính - Vietcombank Hà Nội',
    bank: 'Vietcombank',
    ledger: '1121',
    accountNo: '0011004567890',
    branch: 'Chi nhánh Hà Nội',
    isDefault: true,
  },
  {
    name: 'Tài khoản VND thanh toán - Techcombank Thăng Long',
    bank: 'Techcombank',
    ledger: '1123',
    accountNo: '19036789012345',
    branch: 'Chi nhánh Thăng Long',
    isDefault: false,
  },
  {
    name: 'Tài khoản VND thu hộ - BIDV Sở Giao dịch 1',
    bank: 'BIDV',
    ledger: '1122',
    accountNo: '21510001234567',
    branch: 'Sở Giao dịch 1',
    isDefault: false,
  },
] as const;

export const MODES_OF_PAYMENT = [
  { name: 'Tiền mặt', modeType: 'cash', ledger: '111' },
  { name: 'Chuyển khoản', modeType: 'bank', ledger: '1121' },
  { name: 'Thẻ', modeType: 'bank', ledger: '1121' },
] as const;

type DueBasis =
  | 'daysAfterInvoiceDate'
  | 'daysAfterEndOfInvoiceMonth'
  | 'monthsAfterEndOfInvoiceMonth';

export interface PaymentTermSeed {
  readonly name: string;
  readonly portion: number;
  readonly basedOn: DueBasis;
  readonly days?: number;
  readonly months?: number;
  readonly discount?: { readonly percent: number; readonly days: number };
}

export const PAYMENT_TERMS: readonly PaymentTermSeed[] = [
  { name: 'Trả ngay', portion: 100, basedOn: 'daysAfterInvoiceDate', days: 0 },
  {
    name: 'Công nợ 15 ngày',
    portion: 100,
    basedOn: 'daysAfterInvoiceDate',
    days: 15,
  },
  {
    name: 'Công nợ 30 ngày',
    portion: 100,
    basedOn: 'daysAfterInvoiceDate',
    days: 30,
  },
  {
    name: 'Công nợ 45 ngày',
    portion: 100,
    basedOn: 'daysAfterInvoiceDate',
    days: 45,
  },
  {
    name: 'Đặt cọc 50%',
    portion: 50,
    basedOn: 'daysAfterInvoiceDate',
    days: 0,
  },
  {
    name: '50% còn lại sau 30 ngày',
    portion: 50,
    basedOn: 'daysAfterInvoiceDate',
    days: 30,
  },
  {
    name: 'Đặt cọc 30%',
    portion: 30,
    basedOn: 'daysAfterInvoiceDate',
    days: 0,
  },
  {
    name: '70% còn lại sau 30 ngày',
    portion: 70,
    basedOn: 'daysAfterInvoiceDate',
    days: 30,
  },
  {
    name: 'Cuối tháng sau',
    portion: 100,
    basedOn: 'monthsAfterEndOfInvoiceMonth',
    months: 1,
  },
  {
    name: '30 ngày, chiết khấu 2% nếu trả trong 10 ngày',
    portion: 100,
    basedOn: 'daysAfterInvoiceDate',
    days: 30,
    discount: { percent: 2, days: 10 },
  },
];

/** Mẫu điều khoản: tên và danh sách điều khoản. "Công nợ 15 ngày" và "30 ngày" đã có trên dev (từ migration) nên được bỏ qua. */
export const PAYMENT_TERMS_TEMPLATES: readonly {
  readonly name: string;
  readonly terms: readonly string[];
}[] = [
  { name: 'Trả ngay', terms: ['Trả ngay'] },
  { name: 'Công nợ 15 ngày', terms: ['Công nợ 15 ngày'] },
  { name: 'Công nợ 30 ngày', terms: ['Công nợ 30 ngày'] },
  { name: 'Công nợ 45 ngày', terms: ['Công nợ 45 ngày'] },
  {
    name: 'Trả 50% khi đặt, 50% sau 30 ngày',
    terms: ['Đặt cọc 50%', '50% còn lại sau 30 ngày'],
  },
  {
    name: 'Trả 30% khi đặt, 70% sau 30 ngày',
    terms: ['Đặt cọc 30%', '70% còn lại sau 30 ngày'],
  },
  { name: 'Cuối tháng sau', terms: ['Cuối tháng sau'] },
  {
    name: 'Công nợ 30 ngày, chiết khấu 2% nếu trả trong 10 ngày',
    terms: ['30 ngày, chiết khấu 2% nếu trả trong 10 ngày'],
  },
];

const T0 = 'Trả ngay';
const T15 = 'Công nợ 15 ngày';
const T30 = 'Công nợ 30 ngày';
const T45 = 'Công nợ 45 ngày';
const T5050 = 'Trả 50% khi đặt, 50% sau 30 ngày';
const T3070 = 'Trả 30% khi đặt, 70% sau 30 ngày';
const TEOM = 'Cuối tháng sau';
const TDISC = 'Công nợ 30 ngày, chiết khấu 2% nếu trả trong 10 ngày';

export interface CustomerSeed {
  readonly name: string;
  readonly type: 'company' | 'individual' | 'partnership';
  readonly group: string;
  readonly territory: string;
  readonly terms: string;
  /** Hạn mức công nợ, đồng. */
  readonly creditLimit?: number;
  /** Có tài khoản phải thu riêng (dòng tài khoản của khách). */
  readonly ownReceivable?: boolean;
  readonly street: string;
  readonly contact: string;
}

const company = (
  name: string,
  group: string,
  territory: string,
  terms: string,
  street: string,
  contact: string,
  extra: Partial<CustomerSeed> = {},
): CustomerSeed => ({
  name,
  type: 'company',
  group,
  territory,
  terms,
  street,
  contact,
  ...extra,
});
const person = (
  name: string,
  territory: string,
  street: string,
  extra: Partial<CustomerSeed> = {},
): CustomerSeed => ({
  name,
  type: 'individual',
  group: 'Khách lẻ cá nhân',
  territory,
  terms: T0,
  street,
  contact: name,
  ...extra,
});

export const CUSTOMERS: readonly CustomerSeed[] = [
  company(
    'Công ty TNHH Thương mại và Dịch vụ Hoàng Long',
    'Đại lý cấp 1',
    'Hà Nội',
    T30,
    '25 Nguyễn Chí Thanh, Láng Hạ, Đống Đa',
    'Trần Quang Hải',
    { creditLimit: 500_000_000, ownReceivable: true },
  ),
  company(
    'Công ty Cổ phần Công nghệ và Thiết bị Văn phòng Minh Phát',
    'Đại lý cấp 1',
    'Hà Nội',
    T45,
    '112 Trường Chinh, Phương Mai, Đống Đa',
    'Lê Thu Hà',
    { creditLimit: 800_000_000 },
  ),
  company(
    'Công ty TNHH Một thành viên Phân phối Điện máy Sao Mai',
    'Đại lý cấp 1',
    'TP. Hồ Chí Minh',
    T30,
    '48 Nguyễn Thị Minh Khai, Phường 6, Quận 3',
    'Phạm Văn Đức',
    { creditLimit: 1_000_000_000, ownReceivable: true },
  ),
  company(
    'Công ty TNHH Thương mại Tổng hợp Đại Phát',
    'Đại lý cấp 1',
    'Đà Nẵng',
    T30,
    '77 Nguyễn Văn Linh, Hải Châu',
    'Võ Thị Lan',
    { creditLimit: 400_000_000 },
  ),
  company(
    'Công ty Cổ phần Đầu tư và Phát triển Thương mại Tân Việt',
    'Đại lý cấp 1',
    'Hải Phòng',
    T45,
    '16 Lạch Tray, Ngô Quyền',
    'Đỗ Mạnh Cường',
  ),
  company(
    'Công ty TNHH Sản xuất và Thương mại Bình Minh',
    'Đại lý cấp 2',
    'Bình Dương',
    T15,
    'Đường DT743, Dĩ An',
    'Nguyễn Hữu Phước',
    { creditLimit: 150_000_000 },
  ),
  company(
    'Công ty TNHH Dịch vụ Tin học và Viễn thông Nam Việt',
    'Đại lý cấp 2',
    'TP. Hồ Chí Minh',
    T30,
    '203 Cách Mạng Tháng Tám, Phường 5, Quận 3',
    'Huỳnh Ngọc Anh',
    { creditLimit: 250_000_000 },
  ),
  company(
    'Công ty TNHH Thương mại Hưng Thịnh',
    'Đại lý cấp 2',
    'Đồng Nai',
    T15,
    '34 Phạm Văn Thuận, Tam Hiệp, Biên Hòa',
    'Trương Văn Hiếu',
  ),
  company(
    'Công ty Cổ phần Thiết bị Công nghiệp và Văn phòng Phương Nam',
    'Đại lý cấp 2',
    'Cần Thơ',
    T30,
    '89 Mậu Thân, Xuân Khánh, Ninh Kiều',
    'Lâm Thị Cẩm Tú',
    { creditLimit: 200_000_000 },
  ),
  company(
    'Công ty TNHH Đầu tư Thương mại và Dịch vụ Thiên Ân',
    'Đại lý cấp 2',
    'Quảng Ninh',
    T15,
    '12 Lê Thánh Tông, Hồng Gai, Hạ Long',
    'Bùi Văn Thắng',
  ),
  company(
    'Công ty TNHH Thương mại Điện tử và Công nghệ Số Việt',
    'Đại lý cấp 2',
    'Bắc Ninh',
    TDISC,
    'Lô B5, KCN Tiên Sơn, Tiên Du',
    'Nguyễn Thị Hồng Nhung',
  ),
  company(
    'Công ty Cổ phần Siêu thị Tiện ích An Khang',
    'Cửa hàng tiện lợi',
    'Hà Nội',
    T30,
    '5 Tây Sơn, Quang Trung, Đống Đa',
    'Phan Minh Tuấn',
    { creditLimit: 300_000_000 },
  ),
  company(
    'Công ty TNHH Chuỗi Cửa hàng Tiện lợi Gia Đình Xanh',
    'Cửa hàng tiện lợi',
    'TP. Hồ Chí Minh',
    T15,
    '319 Lê Văn Sỹ, Phường 1, Tân Bình',
    'Đặng Thị Mỹ Linh',
    { creditLimit: 180_000_000 },
  ),
  company(
    'Công ty TNHH Thương mại Bách Hóa Hòa Bình',
    'Cửa hàng tiện lợi',
    'Thanh Hóa',
    T15,
    '66 Hạc Thành, Điện Biên, thành phố Thanh Hóa',
    'Lê Đình Quân',
  ),
  company(
    'Công ty Cổ phần Thương mại Sài Gòn Mart',
    'Siêu thị mini',
    'TP. Hồ Chí Minh',
    T45,
    '15 Điện Biên Phủ, Phường 25, Bình Thạnh',
    'Vũ Thị Thanh Mai',
    { creditLimit: 600_000_000, ownReceivable: true },
  ),
  company(
    'Công ty TNHH Siêu thị Mini Hà Nội Fresh',
    'Siêu thị mini',
    'Hà Nội',
    T30,
    '210 Xuân Thủy, Dịch Vọng Hậu, Cầu Giấy',
    'Ngô Quốc Bảo',
    { creditLimit: 350_000_000 },
  ),
  company(
    'Công ty TNHH Siêu thị Mini Đà Thành',
    'Siêu thị mini',
    'Đà Nẵng',
    T30,
    '190 Hàm Nghi, Thanh Khê',
    'Hồ Thị Kim Ngân',
  ),
  company(
    'Công ty TNHH Thương mại và Dịch vụ Siêu thị Vạn Phúc',
    'Siêu thị mini',
    'Nghệ An',
    T15,
    '28 Lê Lợi, Hưng Bình, thành phố Vinh',
    'Trần Đức Thọ',
  ),
  company(
    'Ủy ban nhân dân Quận Cầu Giấy',
    'Cơ quan nhà nước',
    'Hà Nội',
    TEOM,
    '36 Phạm Văn Đồng, Dịch Vọng Hậu, Cầu Giấy',
    'Nguyễn Văn Bình',
    { creditLimit: 900_000_000 },
  ),
  company(
    'Sở Thông tin và Truyền thông thành phố Hải Phòng',
    'Cơ quan nhà nước',
    'Hải Phòng',
    TEOM,
    '2 Lê Thánh Tông, Máy Tơ, Ngô Quyền',
    'Phạm Thị Hương',
    { creditLimit: 600_000_000 },
  ),
  company(
    'Cục Thuế tỉnh Khánh Hòa',
    'Cơ quan nhà nước',
    'Khánh Hòa',
    TEOM,
    '8 Lý Tự Trọng, Lộc Thọ, Nha Trang',
    'Đinh Công Sơn',
  ),
  company(
    'Ban Quản lý Khu công nghiệp tỉnh Bình Dương',
    'Cơ quan nhà nước',
    'Bình Dương',
    TEOM,
    'Số 1 Đại lộ Bình Dương, Thuận An',
    'Lương Văn Tâm',
    { creditLimit: 450_000_000 },
  ),
  company(
    'Trường Đại học Kinh tế Quốc dân',
    'Trường học và bệnh viện',
    'Hà Nội',
    T5050,
    '207 Giải Phóng, Đồng Tâm, Hai Bà Trưng',
    'Vương Thị Ngọc Diệp',
    { creditLimit: 700_000_000, ownReceivable: true },
  ),
  company(
    'Bệnh viện Đa khoa Tỉnh Thanh Hóa',
    'Trường học và bệnh viện',
    'Thanh Hóa',
    T3070,
    '181 Hải Thượng Lãn Ông, Quảng Thắng',
    'Cao Xuân Trường',
    { creditLimit: 500_000_000 },
  ),
  company(
    'Trường Trung học Phổ thông Chuyên Lê Hồng Phong',
    'Trường học và bệnh viện',
    'TP. Hồ Chí Minh',
    T5050,
    '235 Nguyễn Văn Cừ, Phường 4, Quận 5',
    'Mai Thị Thu Hiền',
  ),
  company(
    'Bệnh viện Phụ sản Cần Thơ',
    'Trường học và bệnh viện',
    'Cần Thơ',
    T3070,
    '345 Nguyễn Văn Cừ, An Bình, Ninh Kiều',
    'Tạ Quốc Việt',
  ),
  company(
    'Công ty TNHH Giải pháp Phần mềm và Tự động hóa Toàn Cầu',
    'Đại lý cấp 1',
    'TP. Hồ Chí Minh',
    T45,
    'Tòa nhà Etown, 364 Cộng Hòa, Tân Bình',
    'Lý Hoàng Nam',
    { creditLimit: 1_200_000_000 },
  ),
  company(
    'Công ty Cổ phần Xây dựng và Thương mại Hà Thành',
    'Đại lý cấp 2',
    'Hà Nội',
    T30,
    '58 Quan Nhân, Nhân Chính, Thanh Xuân',
    'Kiều Thị Oanh',
    { creditLimit: 220_000_000 },
  ),
  company(
    'Công ty TNHH Nội thất và Thiết bị Văn phòng Hòa Phát Nghệ An',
    'Đại lý cấp 2',
    'Nghệ An',
    T30,
    '102 Nguyễn Trãi, Hồng Sơn, thành phố Vinh',
    'Hoàng Trọng Nghĩa',
  ),
  company(
    'Công ty TNHH Thương mại Quốc tế Á Châu',
    'Đại lý cấp 1',
    'Quảng Ninh',
    TDISC,
    'Khu Công nghiệp Cái Lân, Bãi Cháy, Hạ Long',
    'Nguyễn Bích Phượng',
    { creditLimit: 400_000_000 },
  ),
  person('Nguyễn Thị Lan Anh', 'Hà Nội', '12 ngõ 45 Hoàng Cầu, Đống Đa'),
  person(
    'Trần Văn Minh Khôi',
    'TP. Hồ Chí Minh',
    '90/3 Lý Chính Thắng, Phường 7, Quận 3',
  ),
  person('Lê Hoàng Yến', 'Đà Nẵng', '24 Trần Phú, Hải Châu'),
  person('Phạm Quốc Huy', 'Hải Phòng', '5 Văn Cao, Ngô Quyền'),
  person('Đặng Thu Trang', 'Cần Thơ', '17 Nguyễn Trãi, Tân An, Ninh Kiều', {
    terms: T15,
  }),
  person('Vũ Đức Anh', 'Bình Dương', '63 Yersin, Phú Cường, Thủ Dầu Một'),
  person('Bùi Thị Thanh Tâm', 'Nghệ An', '9 Quang Trung, thành phố Vinh'),
  person('Hoàng Gia Bảo', 'Đồng Nai', '31 Võ Thị Sáu, Quyết Thắng, Biên Hòa', {
    terms: T15,
  }),
  person('Lý Mỹ Duyên', 'Khánh Hòa', '45 Trần Phú, Lộc Thọ, Nha Trang'),
  person('Ngô Thanh Tùng', 'Bắc Ninh', '14 Ngô Gia Tự, Suối Hoa'),
];

export interface SupplierSeed {
  readonly name: string;
  readonly type: 'company' | 'individual' | 'partnership';
  readonly group: string;
  readonly terms: string;
  readonly onHold?: boolean;
  readonly ownPayable?: boolean;
}

const supplier = (
  name: string,
  group: string,
  terms: string,
  extra: Partial<SupplierSeed> = {},
): SupplierSeed => ({ name, type: 'company', group, terms, ...extra });

export const SUPPLIERS: readonly SupplierSeed[] = [
  supplier('Công ty TNHH Phân phối Công nghệ Sao Việt', 'Nhà phân phối', T45, {
    ownPayable: true,
  }),
  supplier('Công ty Cổ phần Thiết bị Tin học Viễn Đông', 'Nhà phân phối', T30),
  supplier('Công ty TNHH Điện tử Điện máy Thái Dương', 'Nhà phân phối', T30),
  supplier(
    'Công ty TNHH Sản xuất Văn phòng phẩm Hồng Hà',
    'Nhà sản xuất trong nước',
    T15,
  ),
  supplier(
    'Công ty Cổ phần Giấy và Bao bì Sông Hồng',
    'Nhà sản xuất trong nước',
    T30,
  ),
  supplier(
    'Công ty TNHH Gia dụng và Thiết bị Bếp Long An',
    'Nhà sản xuất trong nước',
    T45,
    { onHold: true },
  ),
  supplier(
    'Công ty TNHH Chế biến Cà phê và Trà Tây Nguyên',
    'Nhà sản xuất trong nước',
    T15,
  ),
  supplier(
    'Công ty TNHH Lương thực Thực phẩm Đồng Tháp',
    'Nhà sản xuất trong nước',
    TEOM,
  ),
  supplier(
    'Công ty TNHH Dell Việt Nam (đại diện phân phối)',
    'Nhà sản xuất nước ngoài',
    T45,
    { ownPayable: true },
  ),
  supplier('Công ty TNHH Lenovo Việt Nam', 'Nhà sản xuất nước ngoài', T45),
  supplier(
    'Công ty TNHH Canon Marketing Việt Nam',
    'Nhà sản xuất nước ngoài',
    T30,
  ),
  supplier('Công ty TNHH TP-Link Việt Nam', 'Nhà sản xuất nước ngoài', T30, {
    onHold: true,
  }),
  supplier(
    'Công ty TNHH Samsung Electronics Việt Nam Thái Nguyên',
    'Nhà sản xuất nước ngoài',
    T45,
  ),
  supplier(
    'Công ty Cổ phần Vận tải và Giao nhận Toàn Cầu',
    'Vận tải và logistics',
    T15,
  ),
  supplier(
    'Công ty TNHH Vận chuyển Hàng hóa Nhanh Gia Việt',
    'Vận tải và logistics',
    T0,
  ),
  supplier(
    'Công ty TNHH Kho vận và Logistics Miền Nam',
    'Vận tải và logistics',
    T30,
  ),
  supplier(
    'Công ty TNHH Dịch vụ Bảo trì và Sửa chữa Thiết bị Kỹ thuật Số',
    'Dịch vụ văn phòng',
    T15,
  ),
  supplier(
    'Công ty TNHH Tư vấn Giải pháp Quản trị Doanh nghiệp An Bình',
    'Dịch vụ văn phòng',
    T5050,
  ),
  supplier(
    'Công ty TNHH Dịch vụ Vệ sinh Công nghiệp Xanh Sạch',
    'Dịch vụ văn phòng',
    TEOM,
    { onHold: true },
  ),
  supplier(
    'Công ty TNHH In ấn và Quảng cáo Màu Sắc Việt',
    'Dịch vụ văn phòng',
    T3070,
  ),
];

export type TaxChoice = '10' | '8' | '5' | 'exempt';

/** Tên mẫu thuế mặt hàng do bộ nạp sơ đồ tạo. */
export const ITEM_TAX_TEMPLATE_NAMES: Readonly<Record<TaxChoice, string>> = {
  '10': 'Thuế GTGT 10%',
  '8': 'Thuế GTGT 8%',
  '5': 'Thuế GTGT 5%',
  exempt: 'Không chịu thuế GTGT',
};

export interface ItemSeed {
  readonly name: string;
  readonly group: string;
  readonly uom: string;
  readonly kind: 'goods' | 'service';
  readonly price: number;
  /** Mẫu thuế riêng của mặt hàng; không có thì mặt hàng dùng thuế mặc định của chứng từ. */
  readonly tax?: TaxChoice;
}

const goods = (
  group: string,
  uom: string,
  entries: readonly (readonly [string, number, TaxChoice?])[],
): ItemSeed[] =>
  entries.map(([name, price, tax]) => ({
    name,
    group,
    uom,
    kind: 'goods' as const,
    price,
    ...(tax ? { tax } : {}),
  }));
const services = (
  group: string,
  uom: string,
  entries: readonly (readonly [string, number, TaxChoice?])[],
): ItemSeed[] =>
  entries.map(([name, price, tax]) => ({
    name,
    group,
    uom,
    kind: 'service' as const,
    price,
    ...(tax ? { tax } : {}),
  }));

export const ITEMS: readonly ItemSeed[] = [
  ...goods('Laptop và máy tính để bàn', 'Cái', [
    ['Laptop Dell Inspiron 15 3520 i5-1235U 8GB 512GB', 14_990_000, '10'],
    ['Laptop Lenovo IdeaPad Slim 3 15IAH8 i5-12450H', 12_490_000, '10'],
    ['Máy tính để bàn HP ProDesk 400 G9 Mini Tower', 11_750_000],
    ['Máy tính All-in-One Asus V440VAK 23.8 inch', 16_900_000, '10'],
  ]),
  ...goods('Linh kiện và phụ kiện', 'Cái', [
    ['Ổ cứng SSD Samsung 980 NVMe 500GB', 1_350_000],
    ['Bộ nhớ RAM Kingston Fury Beast 16GB DDR4 3200MHz', 980_000],
    ['Chuột không dây Logitech M331 Silent Plus', 290_000],
    ['Bàn phím cơ không dây Keychron K2 V2', 1_890_000],
    ['Màn hình Dell P2422H 24 inch Full HD IPS', 4_350_000, '10'],
  ]),
  ...goods('Thiết bị mạng', 'Cái', [
    ['Bộ phát WiFi 6 TP-Link Archer AX23 AX1800', 1_090_000],
    ['Switch Cisco CBS110-16T 16 cổng Gigabit', 2_890_000],
    ['Bộ định tuyến Mikrotik hAP ac2', 1_650_000],
  ]),
  ...goods('Thiết bị mạng', 'Thùng', [
    ['Cuộn cáp mạng Cat6 UTP 305m (thùng)', 1_950_000],
  ]),
  ...goods('Máy in và mực in', 'Cái', [
    ['Máy in laser đen trắng Canon LBP6030', 2_790_000],
    ['Máy in đa năng Brother DCP-L2540DW', 5_490_000, '10'],
  ]),
  ...goods('Máy in và mực in', 'Hộp', [
    ['Hộp mực in HP 79A CF279A', 1_150_000],
    ['Hộp mực in Canon 325', 890_000],
  ]),
  ...goods('Giấy các loại', 'Thùng', [
    ['Giấy in A4 Double A 70gsm (thùng 5 ream)', 395_000],
    ['Giấy in A4 IK Plus 70gsm (thùng 5 ream)', 360_000],
  ]),
  ...goods('Giấy các loại', 'Hộp', [['Giấy decal A5 (hộp 100 tờ)', 85_000]]),
  ...goods('Dụng cụ viết', 'Hộp', [
    ['Bút bi Thiên Long TL-027 (hộp 20 cây)', 78_000],
    ['Bút lông bảng Thiên Long WB-03 (hộp 10 cây)', 96_000],
  ]),
  ...goods('Dụng cụ viết', 'Cái', [['Sổ tay bìa da A5 200 trang', 65_000]]),
  ...goods('Đồ điện gia dụng', 'Cái', [
    ['Nồi cơm điện Sharp KS-COM18 1.8 lít', 1_490_000, '8'],
    ['Máy xay sinh tố Philips HR2222', 1_290_000, '8'],
    ['Quạt đứng Senko DTS1636', 690_000, '8'],
    ['Ấm siêu tốc Sunhouse SHD1182 1.8 lít', 249_000],
  ]),
  ...goods('Dụng cụ nhà bếp', 'Hộp', [
    ['Bộ nồi inox 5 món Elmich EL-3115', 1_350_000],
    ['Bộ dao nhà bếp Zwilling 6 món', 2_450_000],
  ]),
  ...goods('Dụng cụ nhà bếp', 'Cái', [['Chảo chống dính Tefal 28cm', 520_000]]),
  ...goods('Cà phê và trà', 'Kg', [
    ['Cà phê rang xay nguyên chất Buôn Ma Thuột', 175_000, '5'],
    ['Trà ô long Thái Nguyên hảo hạng', 320_000, '5'],
  ]),
  ...goods('Thực phẩm khô', 'Kg', [
    ['Gạo ST25 Sóc Trăng', 32_000, 'exempt'],
    ['Hạt điều rang muối Bình Phước', 215_000, '5'],
  ]),
  ...services('Dịch vụ lắp đặt và bảo trì', 'Giờ', [
    ['Dịch vụ bảo trì máy tính theo giờ', 350_000, '10'],
    ['Thuê kỹ thuật viên tại chỗ', 400_000, '10'],
    ['Kiểm tra và vệ sinh hệ thống máy chủ', 250_000],
  ]),
  ...services('Dịch vụ lắp đặt và bảo trì', 'Cái', [
    ['Dịch vụ lắp đặt hệ thống camera giám sát', 3_500_000, '10'],
    ['Cài đặt hệ điều hành và phần mềm văn phòng', 450_000],
    ['Bảo hành mở rộng 12 tháng', 1_200_000],
  ]),
  ...services('Dịch vụ vận chuyển', 'Cái', [
    ['Vận chuyển nội thành Hà Nội và TP. Hồ Chí Minh', 250_000, '10'],
  ]),
  ...services('Dịch vụ vận chuyển', 'Kg', [
    ['Vận chuyển hàng hóa liên tỉnh', 4_500, '10'],
  ]),
  ...services('Dịch vụ tư vấn', 'Giờ', [
    ['Tư vấn giải pháp công nghệ thông tin', 800_000, '10'],
    ['Đào tạo sử dụng phần mềm quản lý', 600_000],
  ]),
];

export const PRICE_LISTS = [
  {
    name: 'Bảng giá bán lẻ',
    selling: true,
    buying: false,
    factor: 1,
    skipEvery: 0,
  },
  {
    name: 'Bảng giá bán sỉ',
    selling: true,
    buying: false,
    factor: 0.92,
    skipEvery: 7,
  },
  {
    name: 'Bảng giá mua',
    selling: false,
    buying: true,
    factor: 0.72,
    skipEvery: 5,
  },
] as const;

/** Số hiệu tài khoản dùng cho dòng mặc định của mặt hàng và dòng tài khoản của đối tượng. */
export const SAMPLE_ACCOUNTS = {
  income: '511',
  costOfGoods: '6321',
  serviceExpense: '6417',
  receivable: '131',
  payable: '331',
} as const;

/** Trung tâm chi phí mặc định của mặt hàng (lá của cây trên). */
export const SAMPLE_COST_CENTERS = {
  selling: 'Phòng Kinh doanh miền Bắc',
  buying: 'Kho trung tâm Hà Nội',
} as const;

/**
 * Phiếu kế toán mẫu (journal entry). Khoá nhận biết là `userRemark` (mỗi phiếu một câu ghi chú riêng), nên chạy lại không tạo
 * trùng. Hai phiếu đầu là bút toán số dư đầu kỳ qua tài khoản tạm đầu kỳ (33882, loại Temporary); phiếu cuối là một khoản chi
 * phí đã duyệt và ghi sổ. `debit`/`credit` là số VND nguyên; `account` là số hiệu tài khoản (hoặc `cost` cho trung tâm chi phí).
 */
export interface JournalSeed {
  readonly remark: string;
  readonly voucherType: 'openingEntry' | 'bankEntry' | 'journalEntry';
  readonly postingDate: string;
  readonly chequeNo?: string;
  readonly chequeDate?: string;
  readonly lines: readonly {
    readonly account: string;
    readonly debit?: number;
    readonly credit?: number;
    readonly cost?: 'selling' | 'buying';
  }[];
}

export const OPENING_TEMPORARY_ACCOUNT = '33882';

export const JOURNAL_ENTRIES: readonly JournalSeed[] = [
  {
    remark: 'Số dư đầu kỳ tiền mặt',
    voucherType: 'openingEntry',
    postingDate: '2026-01-01',
    lines: [
      { account: '111', debit: 150_000_000 },
      { account: OPENING_TEMPORARY_ACCOUNT, credit: 150_000_000 },
    ],
  },
  {
    remark: 'Số dư đầu kỳ tiền gửi Vietcombank',
    voucherType: 'openingEntry',
    postingDate: '2026-01-01',
    lines: [
      { account: '1121', debit: 800_000_000 },
      { account: OPENING_TEMPORARY_ACCOUNT, credit: 800_000_000 },
    ],
  },
  {
    remark: 'Chi tiền mặt thuê kho tháng 1',
    voucherType: 'journalEntry',
    postingDate: '2026-01-15',
    lines: [
      { account: '6417', debit: 12_500_000, cost: 'buying' },
      { account: '111', credit: 12_500_000 },
    ],
  },
];
