/**
 * Dữ liệu mẫu cho bản demo DT Vina: gọi API của một app ĐANG CHẠY, như người dùng tự nhập. Không nằm trong migration hay seed tự
 * chạy: bản cài cho khách dùng thật phải trống.
 *
 *   DTV_SEED_URL=https://<máy>/main DTV_SEED_EMAIL=… DTV_SEED_PASSWORD=… node scripts/dtv-seed-demo.mjs
 *
 *   --them   chạy cả khi app đã có đơn hàng (cũng dùng để chạy tiếp sau khi dừng giữa chừng)
 *   --crm    chỉ thêm phần CRM (hồ sơ khách, lịch, thông số, giá thành, hợp đồng và báo giá của hợp đồng) vào app đã có dữ liệu mẫu
 *            đợt nền; không đụng đơn, phiếu, kho
 *   --may    chỉ thêm phần máy móc (một máy đang sửa mà lệnh đang làm cần tới, một máy tới hạn bảo trì) vào app đã có dữ liệu mẫu
 *            đợt nền
 *   --kcs    chỉ thêm phiếu KCS cho các lệnh của dữ liệu mẫu; lệnh thứ sáu để lại một phiếu không đạt, còn chặn nhập thành phẩm
 *   --thuchi chỉ thêm phần thu chi (tài khoản ngân hàng, đặt cọc, thu và trả một phần) vào app đã có dữ liệu mẫu
 *   --vaitro chỉ đặt sáu vai trò và sáu tài khoản mẫu để khách xem, rồi đăng nhập từng tài khoản để kiểm. Không bao giờ chạy kèm khi đổ
 *            đủ bộ: bản khách dùng thật không được có sẵn tài khoản. Cần thêm DTV_SEED_STAFF_PASSWORD; tài khoản đã có thì giữ mật khẩu
 *            của nó. Cùng --dem thì chỉ đăng nhập và kiểm
 *   --khuvuc chỉ điền Khu vực cho mười lăm khách mẫu đang để trống ô đó; không đụng khách khác, không ghi gì khác. Cùng --dem thì chỉ
 *            đếm số khách sẽ điền
 *   --dem    chỉ đếm, không ghi gì
 *   --tinh   chỉ kiểm kế hoạch (tồn, số giao), không gọi app
 *
 * App phải khai công ty xong (bước đầu tiên), bật mua, bán, kho, sản xuất, tài sản. Mọi tên là bịa. Mỗi chứng từ mang số tham chiếu
 * DEMO-…, danh mục nhận theo tên, nên chạy lại không tạo trùng.
 */
import { randomUUID } from 'node:crypto';

const flags = new Set(process.argv.slice(2));
const DAY = 86_400_000;
/** Ngày theo giờ Việt Nam, `n` ngày so với hôm nay. */
const day = (n) =>
  new Date(Date.now() + 7 * 3_600_000 + n * DAY).toISOString().slice(0, 10);
const START = -183;
const VAT = 'Thuế GTGT 8%';

// ---------------------------------------------------------------------------------------------------------------- danh mục

const WAREHOUSES = {
  phoi: 'Kho phôi',
  dao: 'Kho dao cụ',
  lk: 'Kho linh kiện, bao gói',
  tp: 'Kho thành phẩm',
};

const CUSTOMER_GROUPS = [
  'Doanh nghiệp FDI',
  'Doanh nghiệp nội địa',
  'Xưởng cơ khí, đại lý vật liệu',
  'Khách dịch vụ bảo trì',
];
const [FDI, LOCAL, SHOP, SERVICE] = CUSTOMER_GROUPS;
const CUSTOMERS = {
  hanwool: [
    'Công ty TNHH Hanwool Electronics Vina',
    FDI,
    'KCN Yên Phong, Bắc Ninh',
  ],
  minhtri: ['Công ty CP Phụ tùng Minh Trí', LOCAL, 'KCN Bá Thiện, Vĩnh Phúc'],
  daesung: [
    'Công ty TNHH Daesung Precision Việt Nam',
    FDI,
    'KCN Quang Châu, Bắc Giang',
  ],
  kyoshin: [
    'Công ty TNHH Kyoshin Seiki Việt Nam',
    FDI,
    'KCN Bình Xuyên, Vĩnh Phúc',
  ],
  hoanglong: ['Xưởng cơ khí Hoàng Long', SHOP, 'Yên Lạc, Phú Thọ'],
  anphat: [
    'Công ty CP Nhựa kỹ thuật An Phát Vĩnh Phúc',
    SERVICE,
    'KCN Khai Quang, Vĩnh Phúc',
  ],
  samhwa: ['Công ty TNHH SamHwa Mold Vina', FDI, 'KCN Đình Trám, Bắc Giang'],
  donga: [
    'Công ty TNHH Thiết bị Đông Á Automation',
    LOCAL,
    'KCN Quang Minh, Hà Nội',
  ],
  jinwoo: ['Công ty TNHH Jinwoo Tech Vina', FDI, 'KCN Yên Phong, Bắc Ninh'],
  thanglong: ['Công ty CP Cơ điện Thăng Long', LOCAL, 'KCN Quang Minh, Hà Nội'],
  sunrise: [
    'Công ty TNHH Sunrise Wiring Việt Nam',
    FDI,
    'KCN Bá Thiện, Vĩnh Phúc',
  ],
  tienson: [
    'Công ty TNHH Gạch ngói Tiên Sơn',
    SERVICE,
    'KCN Khai Quang, Vĩnh Phúc',
  ],
  phucthinh: [
    'Công ty TNHH Bao bì Phúc Thịnh',
    SERVICE,
    'KCN Bình Xuyên, Vĩnh Phúc',
  ],
  tantien: ['Đại lý vật liệu Tân Tiến', SHOP, 'Yên Lạc, Phú Thọ'],
  binhminh: ['Xưởng khuôn mẫu Bình Minh', SHOP, 'Yên Lạc, Phú Thọ'],
};
/** Địa chỉ ghi tên tỉnh cũ; danh mục Khu vực theo 34 tỉnh thành từ 01/07/2025. */
const MERGED = { 'Vĩnh Phúc': 'Phú Thọ', 'Bắc Giang': 'Bắc Ninh' };
const provinceOf = (address) => {
  const name = address.split(', ').at(-1);
  return MERGED[name] ?? name;
};

const SUPPLIERS = {
  hungthinh: ['Thép đặc biệt Hưng Thịnh', 'KCN Quế Võ, Bắc Ninh'],
  namha: ['Thép Nam Hà', 'KCN Ngọc Hồi, Hà Nội'],
  hoangvu: ['Inox Hoàng Vũ', 'KCN Quang Minh, Hà Nội'],
  nhomdonga: ['Nhôm hợp kim Đông Á', 'KCN Phố Nối A, Hưng Yên'],
  saoviet: ['Vật tư EDM Sao Việt', 'CCN Nguyên Khê, Hà Nội'],
  tienphat: ['Dao cụ Tiến Phát', 'Như Quỳnh, Hưng Yên'],
  phucan: ['Linh kiện khí nén Phúc An', 'KCN Quế Võ, Bắc Ninh'],
  thanhdat: ['Điện, tự động hóa Thành Đạt', 'KCN Ngọc Hồi, Hà Nội'],
  vinhyen: ['Bao bì Vĩnh Yên', 'KCN Khai Quang, Vĩnh Phúc'],
  nhietluyen: ['Nhiệt luyện Đông Anh', 'CCN Nguyên Khê, Hà Nội'],
};

const METAL = 'Phôi kim loại';
const TOOL = 'Dao cụ, tiêu hao';
const PART = 'Linh kiện máy';
const PACK = 'Bao gói';
const DONE = 'Thành phẩm';
/** mã: [tên, nhóm, đơn vị, kho, giá mua (thành phẩm: giá thành đầu kỳ), tồn đầu, tồn tối thiểu, giá bán] */
const ITEMS = {
  skd11: ['Thép SKD11', METAL, 'kg', 'phoi', 120_000, 1100, 800],
  s45c: ['Thép S45C', METAL, 'kg', 'phoi', 28_000, 2500, 1500],
  scm440: ['Thép SCM440', METAL, 'kg', 'phoi', 38_000, 570, 400],
  sus304: ['Inox SUS304', METAL, 'kg', 'phoi', 75_000, 370, 300],
  a6061: ['Nhôm A6061 T6', METAL, 'kg', 'phoi', 105_000, 690, 300],
  a7075: ['Nhôm A7075 T651', METAL, 'kg', 'phoi', 180_000, 110, 250],
  c1100: ['Đồng đỏ C1100', METAL, 'kg', 'phoi', 260_000, 65, 40],
  pom: ['Nhựa POM trắng', METAL, 'kg', 'phoi', 140_000, 140, 80],
  mc: ['Nhựa MC Nylon', METAL, 'kg', 'phoi', 120_000, 95, 60],
  daycat: ['Dây cắt molypden 0,18mm', TOOL, 'Cuộn', 'dao', 650_000, 14, 8],
  dau: [
    'Dầu cắt gọt, nhũ tương can 18 lít',
    TOOL,
    'Can',
    'dao',
    1_350_000,
    9,
    6,
  ],
  daophay: ['Dao phay hợp kim phủ AlTiN', TOOL, 'Cái', 'dao', 450_000, 38, 40],
  manhdao: [
    'Mảnh dao tiện insert, hộp 10 mảnh',
    TOOL,
    'Hộp',
    'dao',
    1_200_000,
    12,
    6,
  ],
  muikhoan: ['Mũi khoan, mũi taro HSS-Co', TOOL, 'Cái', 'dao', 180_000, 46, 30],
  khinen: [
    'Bộ khí nén: xi lanh, van, cảm biến',
    PART,
    'Bộ',
    'lk',
    2_800_000,
    18,
    10,
  ],
  plc: ['Bộ điều khiển PLC và HMI 7 inch', PART, 'Bộ', 'lk', 9_500_000, 5, 3],
  servo: ['Động cơ servo 400W kèm driver', PART, 'Bộ', 'lk', 7_800_000, 4, 4],
  dinhhinh: ['Nhôm định hình 40x80', PART, 'm', 'lk', 185_000, 160, 80],
  conlan: ['Con lăn, vòng bi, puly', PART, 'Bộ', 'lk', 420_000, 60, 40],
  trudan: [
    'Bộ trụ dẫn, lò xo, bulông khuôn',
    PART,
    'Bộ',
    'lk',
    1_650_000,
    12,
    8,
  ],
  tui: ['Túi VCI, xốp, hộp chống gỉ', PACK, 'Cái', 'lk', 3_500, 5200, 2000],
  thung: ['Thùng gỗ, pallet đóng kiện', PACK, 'Cái', 'lk', 420_000, 18, 10],
  tam: [
    'Tấm gá đỡ A6061 220x160x25 anod đen',
    DONE,
    'Cái',
    'tp',
    345_000,
    260,
    0,
    520_000,
  ],
  truc: [
    'Trục dẫn hướng Ø40x420 SUS304',
    DONE,
    'Cái',
    'tp',
    395_000,
    80,
    0,
    590_000,
  ],
  chay: [
    'Chày dập SKD11 Ø32x90 HRC60',
    DONE,
    'Cái',
    'tp',
    118_000,
    400,
    0,
    185_000,
  ],
  vo: [
    'Vỏ hộp cảm biến A7075 anod đen',
    DONE,
    'Cái',
    'tp',
    470_000,
    160,
    0,
    690_000,
  ],
  bich: ['Bích nối SCM440 Ø180x35', DONE, 'Cái', 'tp', 310_000, 60, 0, 460_000],
  khuon: [
    'Khuôn đột dập lá đồng 3 trạm SKD11',
    DONE,
    'Bộ',
    'tp',
    46_000_000,
    0,
    0,
    78_000_000,
  ],
  doga: [
    'Đồ gá kiểm tra bo mạch',
    DONE,
    'Bộ',
    'tp',
    6_200_000,
    1,
    0,
    9_800_000,
  ],
  bang: ['Băng tải con lăn 3m', DONE, 'Bộ', 'tp', 29_500_000, 2, 0, 46_000_000],
  cum: [
    'Cụm gắp đặt khí nén 2 trục',
    DONE,
    'Bộ',
    'tp',
    45_000_000,
    1,
    0,
    72_000_000,
  ],
  pskd: [
    'Phôi SKD11 cắt theo kích thước',
    DONE,
    'kg',
    'tp',
    125_000,
    500,
    0,
    165_000,
  ],
  ps45: [
    'Thanh tròn S45C Ø50 cắt sẵn',
    DONE,
    'kg',
    'tp',
    30_000,
    1800,
    0,
    42_000,
  ],
  baotri: [
    'Bảo trì định kỳ máy ép nhựa',
    'Dịch vụ',
    'Lần',
    null,
    0,
    0,
    0,
    6_500_000,
  ],
  suachua: [
    'Sửa chữa máy dập 60 tấn',
    'Dịch vụ',
    'Lần',
    null,
    0,
    0,
    0,
    28_000_000,
  ],
};

/** mã trạm: [tên, giá giờ, tên máy (tài sản) đứng ở đó] */
const STATIONS = {
  cam: ['Bàn thiết kế, lập trình CAM', 90_000],
  cua: ['Trạm cưa cắt phôi', 60_000, 'Máy cưa vòng cắt phôi GZ4235'],
  phay: ['Trạm phay CNC 1', 220_000, 'Trung tâm phay CNC VMC-850'],
  phay2: ['Trạm phay CNC 2', 250_000, 'Trung tâm phay CNC VMC-1160'],
  phayco: ['Trạm phay cơ', 110_000, 'Máy phay cơ vạn năng X6325'],
  tien: ['Trạm tiện CNC', 180_000, 'Máy tiện CNC CK6150'],
  khoan: ['Trạm khoan, taro', 80_000, 'Máy khoan cần Z3050 kèm đầu taro'],
  mai: ['Trạm mài phẳng', 130_000, 'Máy mài phẳng M7140'],
  day: ['Trạm cắt dây 1', 120_000, 'Máy cắt dây CNC GS4563AC số 1'],
  day2: ['Trạm cắt dây 2', 120_000, 'Máy cắt dây CNC GS4563AC số 2'],
  edm: ['Trạm xung điện EDM', 150_000, 'Máy xung điện EDM CNC 450'],
  lap: [
    'Trạm lắp ráp, thử khí nén',
    100_000,
    'Trạm lắp ráp, thử khí nén LR-01',
  ],
  ngoai: ['Khu giao nhận gia công ngoài', 40_000],
  kcs: ['Phòng KCS', 90_000, 'Máy đo 3D CMM 500x400x400'],
};

/** mã công đoạn: [tên, trạm] */
const OPERATIONS = {
  cam: ['Lập trình CAM, ra bản vẽ', 'cam'],
  cua: ['Cưa cắt phôi', 'cua'],
  phay: ['Phay CNC thô, tinh', 'phay'],
  tien: ['Tiện CNC', 'tien'],
  khoan: ['Khoan, taro, vát mép', 'khoan'],
  nhiet: ['Nhiệt luyện (gia công ngoài)', 'ngoai'],
  mai: ['Mài phẳng, mài tròn', 'mai'],
  day: ['Cắt dây CNC', 'day'],
  anod: ['Xử lý bề mặt (gia công ngoài)', 'ngoai'],
  kcs: ['KCS đo 3D, đóng gói', 'kcs'],
  tkKhuon: ['Thiết kế khuôn, đồ gá', 'cam'],
  phayTam: ['Phay CNC tấm khuôn, đồ gá', 'phay2'],
  dayChay: ['Cắt dây chày, cối', 'day2'],
  edm: ['Xung điện EDM', 'edm'],
  nguoi: ['Mài, nguội, lắp ráp khuôn', 'mai'],
  thu: ['Thử khuôn, nghiệm thu', 'kcs'],
  chiTiet: ['Gia công chi tiết máy', 'phayco'],
  lap: ['Lắp ráp cơ khí, khí nén', 'lap'],
  dien: ['Đấu điện, lập trình PLC, chạy thử', 'lap'],
};

/** mã: [tên, các công đoạn với số phút cho một mẻ của định mức] */
const ROUTINGS = {
  nhom: [
    'Quy trình phay nhôm, anod',
    { cam: 60, cua: 90, phay: 420, khoan: 130, anod: 400, kcs: 90 },
  ],
  truc: [
    'Quy trình trục, bích tiện',
    { cam: 60, cua: 90, tien: 300, khoan: 130, mai: 220, kcs: 90 },
  ],
  chay: [
    'Quy trình chày, cối SKD11 nhiệt luyện',
    { cam: 60, cua: 90, tien: 300, nhiet: 400, mai: 220, day: 480, kcs: 90 },
  ],
  khuon: [
    'Quy trình khuôn dập',
    { tkKhuon: 300, phayTam: 480, dayChay: 360, edm: 400, nguoi: 300, thu: 90 },
  ],
  doga: [
    'Quy trình đồ gá kiểm tra',
    { tkKhuon: 60, phayTam: 110, nguoi: 70, thu: 25 },
  ],
  may: [
    'Quy trình máy tự động hóa',
    { tkKhuon: 360, chiTiet: 420, lap: 540, dien: 420, thu: 90 },
  ],
};

/** thành phẩm: [số lượng của mẻ, quy trình, vật tư cho cả mẻ] */
const BOMS = {
  tam: [100, 'nhom', { a6061: 302, daophay: 1, muikhoan: 1, tui: 100 }],
  truc: [100, 'truc', { sus304: 510, manhdao: 1, tui: 100 }],
  chay: [100, 'chay', { skd11: 81, daycat: 1, tui: 100 }],
  vo: [100, 'nhom', { a7075: 250, daophay: 2, muikhoan: 1, tui: 100 }],
  bich: [100, 'truc', { scm440: 770, manhdao: 1, muikhoan: 1, tui: 100 }],
  khuon: [
    1,
    'khuon',
    {
      skd11: 244,
      s45c: 113,
      trudan: 3,
      c1100: 5,
      daycat: 2,
      daophay: 6,
      thung: 1,
    },
  ],
  doga: [1, 'doga', { a6061: 31, pom: 4, skd11: 3, daophay: 1, thung: 1 }],
  bang: [
    1,
    'may',
    { dinhhinh: 29, conlan: 24, servo: 1, s45c: 41, khinen: 1, thung: 1 },
  ],
  cum: [
    1,
    'may',
    { khinen: 4, plc: 1, servo: 2, dinhhinh: 16, a6061: 29, thung: 1 },
  ],
};

// --------------------------------------------------------------------------------------------------------------- chứng từ

/** [ngày, nhà cung cấp, hàng, các lần nhập [ngày, hàng], nháp?]; nhập đủ khi hàng là `null`. */
const PURCHASES = [
  [-172, 'hungthinh', { skd11: 500, scm440: 400 }, [[-168, null]]],
  [-165, 'nhomdonga', { a6061: 400 }, [[-161, null]]],
  [
    -150,
    'tienphat',
    { daophay: 30, manhdao: 10, muikhoan: 40 },
    [[-147, null]],
  ],
  [
    -140,
    'namha',
    { s45c: 1500 },
    [
      [-136, { s45c: 800 }],
      [-129, { s45c: 700 }],
    ],
  ],
  [-122, 'phucan', { khinen: 12, conlan: 40, trudan: 10 }, [[-115, null]]],
  [-110, 'hoangvu', { sus304: 400 }, [[-105, null]]],
  [-92, 'vinhyen', { tui: 4000, thung: 15 }, [[-89, null]]],
  [-80, 'saoviet', { daycat: 15, dau: 8 }, [[-77, null]]],
  [-64, 'thanhdat', { plc: 4, servo: 6 }, [[-55, null]]],
  [
    -45,
    'nhomdonga',
    { a7075: 200, a6061: 300 },
    [[-39, { a7075: 200, a6061: 150 }]],
  ],
  [-28, 'hungthinh', { skd11: 600, scm440: 300 }, [[-22, { skd11: 350 }]]],
  [-20, 'hoangvu', { sus304: 300 }, []],
  [-16, 'namha', { s45c: 2000 }, [[-10, { s45c: 1200 }]]],
  [-7, 'tienphat', { daophay: 40, manhdao: 8 }, []],
  [-3, 'phucan', { conlan: 30, trudan: 8 }, []],
  [-1, 'namha', { s45c: 1000 }, [], true],
];

/** [ngày, hẹn giao sau mấy ngày, khách, hàng, các lần xuất, nháp?] */
const SALES = [
  [-170, 16, 'hanwool', { tam: 120 }, [[-156, null]]],
  [-163, 5, 'hoanglong', { pskd: 180, ps45: 400 }, [[-160, null]]],
  [-152, 8, 'minhtri', { truc: 60 }, [[-146, null]]],
  [-143, 21, 'daesung', { chay: 300 }, [[-123, null]]],
  [-133, 7, 'kyoshin', { tam: 80, bich: 20 }, [[-128, null]]],
  [-121, 4, 'tantien', { ps45: 600 }, [[-119, null]]],
  [
    -112,
    12,
    'samhwa',
    { chay: 150 },
    [
      [-108, { chay: 80 }],
      [-102, { chay: 70 }],
    ],
  ],
  [-104, 18, 'thanglong', { bich: 80 }, [[-88, null]]],
  [-90, 12, 'donga', { bang: 1 }, [[-80, null]]],
  [-78, 8, 'jinwoo', { vo: 90 }, [[-72, null]]],
  [-70, 6, 'hanwool', { tam: 100 }, [[-66, null]]],
  [-63, 17, 'jinwoo', { doga: 4 }, [[-48, null]]],
  [-44, 12, 'sunrise', { vo: 60, tam: 60 }, [[-38, { vo: 40, tam: 60 }]]],
  [
    -36,
    8,
    'hoanglong',
    { pskd: 150, ps45: 500 },
    [[-33, { pskd: 150, ps45: 200 }]],
  ],
  [-27, 30, 'minhtri', { truc: 100 }, [[-12, { truc: 40 }]]],
  [-22, 14, 'daesung', { chay: 200 }, [[-17, { chay: 120 }]]],
  [-12, 20, 'jinwoo', { vo: 60 }, []],
  [-8, 25, 'anphat', { cum: 1 }, []],
  [-5, 30, 'donga', { bang: 2 }, []],
  [-2, 40, 'samhwa', { khuon: 1 }, []],
  [-1, 20, 'thanglong', { bich: 60 }, [], true],
  [0, 5, 'hoanglong', { ps45: 300 }, [], true],
];

/**
 * [ngày, đơn hàng số mấy (từ 1), thành phẩm, số lượng, hạn, sản lượng công đoạn [ngày bắt đầu, số lượng, mấy công đoạn đầu],
 * nhập kho [ngày, số lượng], nháp?]
 */
const WORKS = [
  [-169, 1, 'tam', 120, -157, [[-168, 120]], [[-158, 120]]],
  [-142, 4, 'chay', 300, -124, [[-141, 300]], [[-125, 300]]],
  [
    -102,
    8,
    'bich',
    80,
    -89,
    [[-101, 80]],
    [
      [-93, 50],
      [-90, 30],
    ],
  ],
  [-62, 12, 'doga', 4, -49, [[-61, 4]], [[-50, 4]]],
  [
    -26,
    15,
    'truc',
    100,
    1,
    [
      [-24, 40],
      [-9, 60, 2],
    ],
    [[-14, 40]],
  ],
  [-10, 17, 'vo', 60, 6, [[-7, 60, 2]], []],
  [-3, 19, 'bang', 2, 22, [], []],
  [-1, 20, 'khuon', 1, 34, [], [], true],
];

/** [ngày, hạn, khách, hàng, nháp?] */
const QUOTES = [
  [-40, 30, 'phucthinh', { baotri: 2 }],
  [-25, 30, 'tienson', { suachua: 1 }],
  [-15, 30, 'kyoshin', { doga: 2 }],
  [-6, 30, 'sunrise', { tam: 200, vo: 80 }],
  [-1, 30, 'binhminh', { pskd: 120 }, true],
];

/** khách: [tên tắt, hạng, tình trạng]: trading đang giao dịch, prospect tiềm năng, stopped ngừng */
const PROFILES = {
  hanwool: ['Hanwool', 5, 'trading'],
  minhtri: ['Minh Trí', 4, 'trading'],
  daesung: ['Daesung', 5, 'trading'],
  kyoshin: ['Kyoshin', 4, 'trading'],
  hoanglong: ['Hoàng Long', 3, 'trading'],
  anphat: ['An Phát', 4, 'trading'],
  samhwa: ['SamHwa', 4, 'trading'],
  donga: ['Đông Á', 4, 'trading'],
  jinwoo: ['Jinwoo', 5, 'trading'],
  thanglong: ['Thăng Long', 3, 'trading'],
  sunrise: ['Sunrise', 4, 'trading'],
  tienson: ['Tiên Sơn', 3, 'prospect'],
  phucthinh: ['Phúc Thịnh', 3, 'prospect'],
  tantien: ['Tân Tiến', 2, 'stopped'],
  binhminh: ['Bình Minh', 3, 'prospect'],
};

const PHONE = 'Qua điện thoại';
const EMAIL = 'Qua email';
const OFFICE = 'Văn phòng DT Vina';
/**
 * [ngày, giờ, khách, loại việc, nơi, nội dung, kết quả]. Có kết quả: đã làm; `null`: hủy; bỏ trống: còn là kế hoạch. Khách và nội
 * dung cùng nhau nhận ra một lịch khi chạy lại, nên một khách không có hai lịch trùng nội dung.
 */
const ACTIVITIES = [
  [
    -43,
    '09:00',
    'sunrise',
    'meeting',
    'KCN Bá Thiện, Vĩnh Phúc',
    'Gặp phòng mua hàng bàn giá vỏ hộp cảm biến và tấm gá đỡ',
    'Khách đề nghị giảm 5%, thống nhất giữ giá và giao làm hai đợt',
  ],
  [
    -38,
    '14:00',
    'hoanglong',
    'call',
    PHONE,
    'Hỏi nhu cầu phôi SKD11 và thanh S45C tháng tới',
    'Khách cần khoảng 150 kg SKD11 và 500 kg S45C, nhận hàng tại xưởng',
  ],
  [
    -34,
    '10:00',
    'phucthinh',
    'survey',
    'KCN Bình Xuyên, Vĩnh Phúc',
    'Kiểm tra tình trạng máy ép trước khi bảo trì',
    'Ghi nhận 3 hạng mục cần thay, khách muốn làm vào ngày nghỉ',
  ],
  [
    -29,
    '08:30',
    'minhtri',
    'drawing',
    EMAIL,
    'Làm rõ dung sai, vật liệu của trục dẫn hướng Ø40x420',
    'Khách gửi bản vẽ PDF và STEP, chốt dung sai lắp ghép h6',
  ],
  [
    -26,
    '15:00',
    'tienson',
    'quote',
    EMAIL,
    'Gửi báo giá sửa chữa máy dập 60 tấn',
    'Khách đã nhận, đang so sánh với một nhà cung cấp khác',
  ],
  [
    -23,
    '09:30',
    'daesung',
    'meeting',
    'KCN Quang Châu, Bắc Giang',
    'Họp rà soát đơn chày dập và kế hoạch giao từng đợt',
    'Thống nhất hai đợt giao, đợt đầu 120 cái',
  ],
  [
    -19,
    '13:30',
    'jinwoo',
    'aftercare',
    PHONE,
    'Hỏi chất lượng lô đồ gá kiểm tra bo mạch đã giao',
    'Đạt, khách đề nghị dán tem QR theo lô',
  ],
  [
    -16,
    '10:30',
    'kyoshin',
    'quote',
    EMAIL,
    'Gửi báo giá hai bộ đồ gá kiểm tra bo mạch',
    'Khách xem xong sẽ trình giám đốc, hẹn trả lời trong tháng',
  ],
  [
    -14,
    '09:00',
    'anphat',
    'survey',
    'KCN Khai Quang, Vĩnh Phúc',
    'Khảo sát vị trí lắp cụm gắp đặt khí nén, đo mặt bằng',
    'Đã đo kích thước, chụp ảnh hiện trạng, thống nhất nhịp máy',
  ],
  [
    -12,
    '16:00',
    'tantien',
    'call',
    PHONE,
    'Hỏi kế hoạch lấy thép thanh trong quý',
    'Khách tạm ngừng nhập hàng, hẹn liên hệ lại sau',
  ],
  [
    -9,
    '14:30',
    'thanglong',
    'meeting',
    OFFICE,
    'Khách sang xem xưởng và quy trình đo bích nối',
    null,
  ],
  [
    -7,
    '08:30',
    'donga',
    'drawing',
    'Họp trực tuyến',
    'Chốt bản vẽ băng tải con lăn 3m, vị trí cảm biến',
    'Khách đồng ý sửa bản vẽ lên phiên bản mới, thêm một cảm biến cuối băng',
  ],
  [
    -5,
    '11:00',
    'sunrise',
    'email',
    EMAIL,
    'Gửi hồ sơ năng lực và phiếu đo CMM của lô vỏ hộp',
    'Khách lưu hồ sơ nhà cung cấp, không yêu cầu bổ sung',
  ],
  [
    -3,
    '09:30',
    'samhwa',
    'drawing',
    'Phòng kỹ thuật SamHwa',
    'Đề xuất đổi bán kính góc trong của khuôn đột dập để giảm giá',
    'Khách đồng ý, yêu cầu gửi lại bản vẽ trước khi cắt dây',
  ],
  // Đã qua ngày mà chưa ghi kết quả: màn lịch nhắc.
  [
    -2,
    '15:30',
    'hanwool',
    'call',
    PHONE,
    'Hỏi nhu cầu gia công tấm gá đỡ quý tới',
  ],
  [
    0,
    '08:00',
    'daesung',
    'call',
    PHONE,
    'Xác nhận lịch giao 80 chày dập còn lại',
    'Khách đồng ý nhận trong tuần sau, báo trước một ngày',
  ],
  [
    0,
    '14:00',
    'binhminh',
    'meeting',
    OFFICE,
    'Gặp chủ xưởng bàn giá phôi SKD11 cắt theo kích thước',
  ],
  [
    0,
    '16:00',
    'kyoshin',
    'call',
    PHONE,
    'Gọi lại hỏi ý kiến về báo giá đồ gá kiểm tra',
  ],
  [
    1,
    '09:00',
    'jinwoo',
    'meeting',
    'KCN Yên Phong, Bắc Ninh',
    'Trao đổi tiến độ vỏ hộp cảm biến và đơn tháng tới',
  ],
  [
    1,
    '14:30',
    'minhtri',
    'aftercare',
    PHONE,
    'Hỏi chất lượng 40 trục dẫn hướng giao đợt đầu',
  ],
  [
    4,
    '10:00',
    'phucthinh',
    'quote',
    EMAIL,
    'Gửi báo giá bảo trì định kỳ máy ép cả năm',
  ],
  [
    7,
    '09:00',
    'anphat',
    'drawing',
    'Họp trực tuyến',
    'Duyệt phương án cụm gắp đặt khí nén 2 trục',
  ],
  [
    11,
    '08:30',
    'tienson',
    'survey',
    'KCN Khai Quang, Vĩnh Phúc',
    'Kiểm tra máy dập trước khi sửa chữa',
  ],
  [
    16,
    '15:00',
    'hoanglong',
    'email',
    EMAIL,
    'Gửi bảng đối chiếu công nợ và lịch giao thép thanh',
  ],
  [
    22,
    '10:00',
    'hanwool',
    'other',
    'KCN Yên Phong, Bắc Ninh',
    'Dự buổi đánh giá nhà cung cấp hằng năm của khách',
  ],
  [
    33,
    '09:30',
    'samhwa',
    'meeting',
    'KCN Đình Trám, Bắc Giang',
    'Nghiệm thu thử khuôn đột dập lá đồng tại nhà máy khách',
  ],
];

/** thành phẩm: [bản vẽ, phiên bản, vật liệu, dung sai, độ nhám, độ cứng, xử lý bề mặt, khối lượng một đơn vị (kg)] */
const SPECS = {
  tam: [
    'DTV-A61-0220',
    'Rev B',
    'Nhôm A6061 T6',
    '±0,02',
    'Ra 1,6',
    '',
    'Anod đen 15µm',
    2.2,
  ],
  truc: [
    'DTV-S304-0420',
    'Rev A',
    'Inox SUS304',
    'h6',
    'Ra 0,8',
    '',
    'Mài tròn',
    4.1,
  ],
  chay: [
    'DTV-SKD-0032',
    'Rev C',
    'Thép SKD11',
    '±0,005',
    'Ra 0,4',
    '58 đến 62 HRC',
    'Tôi chân không',
    0.57,
  ],
  vo: [
    'DTV-A75-0120',
    'Rev A',
    'Nhôm A7075',
    '±0,02',
    'Ra 1,6',
    '',
    'Anod đen 12µm',
    1.1,
  ],
  bich: [
    'DTV-SCM-0180',
    'Rev B',
    'Thép SCM440',
    '±0,02',
    'Ra 1,6',
    '28 đến 32 HRC',
    'Nhuộm đen',
    5.6,
  ],
  khuon: [
    'DTV-KD-3T01',
    'Rev D',
    'Thép SKD11, S45C',
    '±0,01',
    'Ra 0,8',
    '58 đến 62 HRC',
    'Tôi chân không',
    285,
  ],
  doga: [
    'DTV-JIG-0024',
    'Rev A',
    'Nhôm A6061, POM',
    '±0,02',
    'Ra 1,6',
    '',
    'Anod tự nhiên',
    24,
  ],
  bang: [
    'DTV-BT-3000',
    'Rev B',
    'Nhôm định hình, S45C',
    '±0,5',
    '',
    '',
    'Sơn tĩnh điện',
    160,
  ],
  cum: [
    'DTV-PP-0002',
    'Rev A',
    'Nhôm A6061',
    '±0,05',
    'Ra 1,6',
    '',
    'Anod tự nhiên',
    95,
  ],
  pskd: ['', '', 'Thép SKD11', '±1', '', '', '', 1],
  ps45: ['', '', 'Thép S45C', '±1', '', '', '', 1],
};

/** [ngày, thành phẩm, số lượng tính giá, ghi chú, nháp?]; các dòng chi phí do app gợi ý từ định mức. */
const COSTINGS = [
  [-60, 'tam', 500, 'Giá cho đơn lặp lại hằng quý của khách FDI'],
  [-46, 'chay', 2000, 'Đã gồm nhiệt luyện gia công ngoài'],
  [-31, 'truc', 300, 'Tính theo phôi Ø45x430'],
  [-18, 'bich', 300, 'Tính theo phôi Ø185x38'],
  [-6, 'vo', 500, 'Chờ chốt giá nhôm A7075 đợt tới', true],
  [-2, 'khuon', 1, 'Chờ khách duyệt bản vẽ sau khi đổi bán kính góc', true],
];

const SELLER = 'Ông Nguyễn Văn Bình, Giám đốc';
/**
 * [ngày ký, khách, tên, hàng, đặt cọc %, người đại diện bên mua, điều khoản khác, ngày báo giá?, nháp?]. Có ngày báo giá thì lập
 * báo giá riêng rồi lập hợp đồng từ đó: ký hợp đồng làm báo giá sang Đang thực hiện, nên không dùng các báo giá ở `QUOTES`.
 */
const CONTRACTS = [
  [
    -70,
    'daesung',
    'Hợp đồng cung cấp chày dập sáu tháng',
    { chay: 400 },
    30,
    'Ông Park Sung Min, Giám đốc nhà máy',
    'Giao làm nhiều đợt theo từng đơn đặt hàng. Thanh toán trong 30 ngày kể từ ngày giao.',
    -76,
  ],
  [
    -44,
    'hanwool',
    'Hợp đồng gia công tấm gá và vỏ hộp',
    { tam: 600, vo: 200 },
    20,
    'Bà Kim Ji Young, Trưởng phòng mua hàng',
    'Đơn giá giữ nguyên trong thời hạn hợp đồng khi giá nhôm không đổi quá 5%.',
    -52,
  ],
  [
    -12,
    'jinwoo',
    'Hợp đồng đồ gá kiểm tra bo mạch',
    { doga: 4 },
    40,
    'Ông Lee Dong Hyun, Giám đốc',
    'Nghiệm thu tại nhà máy bên mua trước khi thanh toán phần còn lại.',
    -18,
  ],
  [
    -30,
    'anphat',
    'Hợp đồng bảo trì định kỳ máy',
    { baotri: 4 },
    0,
    'Ông Trần Quốc Huy, Phó giám đốc',
    'Bảo trì ngoài giờ sản xuất, báo trước ba ngày.',
  ],
  [
    0,
    'minhtri',
    'Hợp đồng cung cấp trục dẫn hướng',
    { truc: 300 },
    30,
    'Bà Lê Thu Hà, Giám đốc',
    'Giao tại kho bên mua, kèm phiếu kiểm tra kích thước từng lô.',
    -4,
    true,
  ],
];

/** Phiếu cũ hơn chừng này ngày đã được trả tiền, sau 30 ngày kể từ phiếu. */
const PAID_AFTER = 50;

// ---------------------------------------------------------------------------------------------------------------- kế hoạch

const no = (prefix, n) => `DEMO-${prefix}-${String(n).padStart(2, '0')}`;
const nameOf = (code) => ITEMS[code][0];

/** Mọi việc theo thứ tự ngày; cùng ngày thì nhập trước, xuất sau. */
function plan() {
  const events = [];
  const add = (at, rank, run) => events.push({ at, rank, ...run });
  PURCHASES.forEach(([at, party, items, slips, draft], index) => {
    const ref = no('DM', index + 1);
    add(at, 1, { kind: 'purchase', ref, party, items, draft });
    slips.forEach(([when, part], n) => {
      const slip = `${no('PN', index + 1)}-${n + 1}`;
      add(when, 2, {
        kind: 'receipt',
        ref: slip,
        order: ref,
        items: part ?? items,
      });
      if (when < -PAID_AFTER)
        add(when + 30, 9, { kind: 'pay', ref: `${slip}-CHI`, slip, party });
    });
  });
  SALES.forEach(([at, after, party, items, slips, draft], index) => {
    const ref = no('DH', index + 1);
    add(at, 1, { kind: 'sale', ref, party, items, due: at + after, draft });
    slips.forEach(([when, part], n) => {
      const slip = `${no('PX', index + 1)}-${n + 1}`;
      add(when, 7, {
        kind: 'issue',
        ref: slip,
        order: ref,
        items: part ?? items,
      });
      if (when < -PAID_AFTER)
        add(when + 30, 8, { kind: 'collect', ref: `${slip}-THU`, slip, party });
    });
  });
  WORKS.forEach(([at, sale, item, qty, due, runs, made, draft], index) => {
    const ref = no('LSX', index + 1);
    add(at, 3, {
      kind: 'work',
      ref,
      order: no('DH', sale),
      item,
      qty,
      due,
      draft,
    });
    // Vật tư ra xưởng đủ cho cả lệnh trước khi làm công đoạn đầu.
    if (runs.length)
      add(runs[0][0], 4, {
        kind: 'transfer',
        ref: no('XVT', index + 1),
        work: ref,
        item,
        qty,
      });
    let target = 0;
    runs.forEach(([when, count, steps], n) => {
      target += count;
      add(when, 5, {
        kind: 'steps',
        ref: `${ref}-${n + 1}`,
        work: ref,
        qty: count,
        steps,
        target,
      });
    });
    made.forEach(([when, count], n) =>
      add(when, 6, {
        kind: 'made',
        ref: `${no('NTP', index + 1)}-${n + 1}`,
        work: ref,
        item,
        qty: count,
      }),
    );
  });
  QUOTES.forEach(([at, after, party, items, draft], index) =>
    add(at, 1, {
      kind: 'quote',
      ref: no('BG', index + 1),
      party,
      items,
      till: at + after,
      draft,
    }),
  );
  return events.sort((a, b) => a.at - b.at || a.rank - b.rank);
}

/** Đi hết kế hoạch trên giấy: không tồn âm, không nhập xuất quá đơn, không quá lệnh. */
function check(events) {
  const stock = Object.fromEntries(
    Object.entries(ITEMS).map(([code, row]) => [code, row[5]]),
  );
  /** Vật tư đã ra xưởng, theo lệnh. */
  const shop = {};
  const left = {};
  const problems = [];
  const move = (code, qty, why) => {
    stock[code] += qty;
    if (stock[code] < 0)
      problems.push(`${why}: ${nameOf(code)} còn ${stock[code]}`);
  };
  for (const event of events) {
    if (event.kind === 'purchase' || event.kind === 'sale')
      left[event.ref] = { ...event.items };
    if (event.kind === 'work') left[event.ref] = { [event.item]: event.qty };
    if (event.kind === 'receipt' || event.kind === 'issue')
      for (const [code, qty] of Object.entries(event.items)) {
        left[event.order][code] -= qty;
        if (!(left[event.order][code] >= 0))
          problems.push(`${event.ref}: quá số của đơn (${nameOf(code)})`);
        move(code, event.kind === 'receipt' ? qty : -qty, event.ref);
      }
    // Hàng đếm cái được làm tròn lên khi xuất cho lệnh.
    const needed = () => {
      const [batch, , needs] = BOMS[event.item];
      return Object.entries(needs).map(([code, need]) => [
        code,
        Math.ceil((need * event.qty) / batch),
      ]);
    };
    if (event.kind === 'transfer') {
      shop[event.work] = Object.fromEntries(needed());
      for (const [code, qty] of needed()) move(code, -qty, event.ref);
    }
    if (event.kind === 'made') {
      left[event.work][event.item] -= event.qty;
      if (left[event.work][event.item] < 0)
        problems.push(`${event.ref}: quá số của lệnh`);
      for (const [code, qty] of needed())
        shop[event.work][code] = Math.max(0, shop[event.work][code] - qty);
      move(event.item, event.qty, event.ref);
    }
  }
  if (problems.length) throw new Error(`Kế hoạch sai:\n${problems.join('\n')}`);
  // Tồn của app cộng mọi kho, kể cả vật tư còn ở xưởng.
  for (const rows of Object.values(shop))
    for (const [code, qty] of Object.entries(rows)) stock[code] += qty;
  return stock;
}

// --------------------------------------------------------------------------------------------------------------------- API

const base = (process.env.DTV_SEED_URL ?? '').replace(/\/+$/u, '');
let cookie = '';

async function call(path, body, method = body === undefined ? 'GET' : 'POST') {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      origin: new URL(base).origin,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const given = response.headers.getSetCookie();
  if (given.length) cookie = given.map((one) => one.split(';')[0]).join('; ');
  const text = await response.text();
  let reply = {};
  try {
    reply = text ? JSON.parse(text) : {};
  } catch {
    // Trang lỗi của máy chủ đứng trước app.
  }
  if (!response.ok) {
    const { reason, message, fieldViolations } = reply.error ?? {};
    throw Object.assign(
      new Error(
        `${method} ${path}: ${response.status} ${reason ?? ''} ${message ?? ''} ${JSON.stringify(fieldViolations ?? '')}`,
      ),
      { status: response.status },
    );
  }
  return reply.data ?? reply;
}

async function all(type) {
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    const page = await call(
      `/documents/${type}/records?limit=100&offset=${offset}`,
    );
    rows.push(...page.items);
    if (!page.hasMore) return rows;
  }
}

const same = (a, b) =>
  String(a ?? '')
    .normalize('NFC')
    .toLocaleLowerCase('vi') ===
  String(b).normalize('NFC').toLocaleLowerCase('vi');

const known = new Map();
const rowsOf = async (type) => {
  if (!known.has(type)) known.set(type, await all(type));
  return known.get(type);
};
const made = {};
const count = (type) => (made[type] = (made[type] ?? 0) + 1);

/** Danh mục theo tên: có rồi thì dùng, chưa có thì tạo. */
async function catalog(type, name, values = {}, extra = {}) {
  const rows = await rowsOf(type);
  const found = rows.find((row) => same(row.name, name));
  if (found) return found.id;
  const { id } = await call(`/documents/${type}/records`, {
    values: { name, ...values },
    ...extra,
  });
  rows.push({ id, name });
  count(type);
  return id;
}

/** Mã khu vực theo tên tỉnh trong địa chỉ của khách mẫu. */
async function territoryOf(address) {
  const name = provinceOf(address);
  const found = (await rowsOf('territory')).find(
    (row) => !row.isGroup && same(row.name, name),
  );
  if (!found) throw new Error(`Danh mục Khu vực chưa có "${name}".`);
  return found.id;
}

/** Chứng từ theo số tham chiếu DEMO-…: có rồi thì chỉ duyệt nốt nếu lần trước dừng giữa chừng. */
async function paper(type, ref, body, draft = false) {
  const rows = await rowsOf(type);
  let row = rows.find((one) => one.referenceNo === ref);
  if (!row) {
    const { values, ...rest } =
      typeof body === 'function' ? await body() : body;
    const { id } = await call(`/documents/${type}/records`, {
      referenceNo: ref,
      values,
      ...rest,
    });
    row = { id, referenceNo: ref, status: 'draft' };
    rows.push(row);
    count(type);
  }
  if (!draft && row.status === 'draft') {
    await call(`/documents/${type}/records/${row.id}/transitions/submit`, {});
    row.status = 'approved';
  }
  return row.id;
}

const clock = () =>
  new Date(Date.now() + 7 * 3_600_000).toISOString().slice(11, 19);

// ------------------------------------------------------------------------------------------------------------------- ghi

async function seed(events) {
  const setup = await call('/erp/setup');
  if (!setup.declared)
    throw new Error(
      'App chưa khai công ty. Làm xong bước khai công ty rồi chạy lại.',
    );
  if (setup.fiscalYear?.start && setup.fiscalYear.start > day(START))
    throw new Error(
      `Năm tài chính bắt đầu ${setup.fiscalYear.start}, dữ liệu mẫu cần từ ${day(START)}. Khai công ty với năm tài chính sớm hơn.`,
    );

  const uoms = await rowsOf('uom');
  const uom = async (name) =>
    uoms.find((row) => row.name === name)?.id ?? catalog('uom', name);
  const vat = (await rowsOf('itemTaxTemplate')).find((row) =>
    same(row.name, VAT),
  )?.id;
  if (!vat) throw new Error(`Không thấy mẫu thuế "${VAT}".`);

  const parent = (await rowsOf('customerGroup')).find((row) => row.isGroup)?.id;
  const groups = {};
  for (const name of CUSTOMER_GROUPS)
    groups[name] = await catalog(
      'customerGroup',
      name,
      parent ? { parentCustomerGroup: parent } : {},
    );
  const allStores = (await rowsOf('warehouse')).find((row) => row.isGroup)?.id;
  const store = {};
  for (const [key, name] of Object.entries(WAREHOUSES))
    store[key] = await catalog(
      'warehouse',
      name,
      allStores ? { parentWarehouse: allStores } : {},
    );
  const allGroups = (await rowsOf('itemGroup')).find((row) => row.isGroup)?.id;
  const item = {};
  for (const [code, row] of Object.entries(ITEMS)) {
    const [name, group, unit, where, , , low, price] = row;
    item[code] = await catalog(
      'item',
      name,
      {
        uom: await uom(unit),
        itemGroup: await catalog(
          'itemGroup',
          group,
          allGroups ? { parentItemGroup: allGroups } : {},
        ),
        itemType: where ? 'goods' : 'service',
        isStockItem: Boolean(where),
        ...(where ? { defaultWarehouse: store[where] } : {}),
        ...(price ? { standardPrice: price } : {}),
      },
      low
        ? {
            lines: {
              itemReorders: [
                {
                  values: {
                    warehouse: store[where],
                    reorderLevel: low,
                    reorderQty: low,
                    purpose: 'purchase',
                  },
                },
              ],
            },
          }
        : {},
    );
  }
  const customer = {};
  for (const [key, [name, group, address]] of Object.entries(CUSTOMERS))
    customer[key] = await catalog('customer', name, {
      customerType: 'company',
      customerGroup: groups[group],
      territory: await territoryOf(address),
      address,
    });
  const supplier = {};
  for (const [key, [name, address]] of Object.entries(SUPPLIERS))
    supplier[key] = await catalog('supplier', name, {
      supplierType: 'company',
      address,
    });
  console.log('Danh mục xong.');

  const place = await catalog('location', 'Xưởng');
  const assets = await rowsOf('asset');
  const station = {};
  for (const [key, [name, hourRate, machine]] of Object.entries(STATIONS)) {
    const isNew = !(await rowsOf('workstation')).some((row) =>
      same(row.name, name),
    );
    station[key] = await catalog('workstation', name, { hourRate });
    if (!machine) continue;
    let asset = assets.find((row) => same(row.assetName, machine))?.id;
    if (!asset)
      asset = await paper(
        'asset',
        no('MAY', Object.keys(STATIONS).indexOf(key) + 1),
        {
          values: {
            assetName: machine,
            location: place,
            availableForUseDate: day(START),
            maintenanceRequired: true,
          },
        },
      );
    if (isNew)
      await call(
        `/manufacturing/machines/${station[key]}/asset`,
        { assetId: asset },
        'PUT',
      );
  }
  const operation = {};
  for (const [key, [name, at]] of Object.entries(OPERATIONS))
    operation[key] = await catalog('operation', name, {
      defaultWorkstationId: station[at],
    });
  const stepsOf = (routing) =>
    Object.entries(ROUTINGS[routing][1]).map(([key, timeInMins], index) => ({
      values: {
        sequence: index + 1,
        operationId: operation[key],
        workstationId: station[OPERATIONS[key][1]],
        timeInMins,
      },
    }));
  const routing = {};
  for (const [key, [name]] of Object.entries(ROUTINGS))
    routing[key] = await catalog(
      'routing',
      name,
      {},
      { lines: { operations: stepsOf(key) } },
    );
  const bom = {};
  let n = 0;
  for (const [code, [quantity, way, needs]] of Object.entries(BOMS)) {
    n += 1;
    bom[code] = await paper('bom', no('BOM', n), {
      values: {
        itemId: item[code],
        quantity,
        postingDate: day(START),
        routingId: routing[way],
        withOperations: true,
        isActive: true,
        isDefault: true,
      },
      lines: {
        items: Object.entries(needs).map(([need, qty]) => ({
          values: {
            itemId: item[need],
            qty,
            sourceWarehouseId: store[ITEMS[need][3]],
          },
        })),
        operations: stepsOf(way),
      },
    });
  }
  console.log('Máy, công đoạn, quy trình, định mức xong.');

  let opening = 0;
  for (const [key, where] of Object.entries(store)) {
    const rows = Object.entries(ITEMS).filter(
      ([, row]) => row[3] === key && row[5] > 0,
    );
    opening += 1;
    await paper('stockReconciliation', no('TD', opening), {
      values: {
        purpose: 'openingStock',
        setWarehouse: where,
        postingDate: day(START),
        setPostingTime: true,
        postingTime: '07:00:00',
        remarks: 'Tồn đầu kỳ',
      },
      lines: {
        items: rows.map(([code, row]) => ({
          values: {
            itemCode: item[code],
            warehouse: where,
            qty: row[5],
            valuationRate: row[4],
          },
        })),
      },
    });
  }
  console.log('Tồn đầu xong.');

  const ids = {};
  const codeOf = Object.fromEntries(
    Object.entries(item).map(([code, id]) => [id, code]),
  );
  const orderLines = (items, price, extra) =>
    Object.entries(items).map(([code, qty]) => ({
      values: {
        itemCode: item[code],
        qty,
        rate: price(code),
        itemTaxTemplate: vat,
        ...(ITEMS[code][3] ? { warehouse: store[ITEMS[code][3]] } : {}),
        ...extra,
      },
    }));
  /** Phiếu kho của một đơn: lấy các dòng còn chờ của đơn rồi ghi số thật nhập hay xuất. */
  const slip = (type, source, event) =>
    paper(type, event.ref, async () => {
      const sources = [{ type: source, id: ids[event.order] }];
      const draft = await call(`/documents/${type}/draft`, { sources });
      const lines = draft.lines.items
        .map((line) => ({ line, code: codeOf[line.values.itemId] }))
        .filter(({ code }) => event.items[code])
        .map(({ line, code }) => ({
          values: {
            ...line.values,
            qty: event.items[code],
            warehouseId: store[ITEMS[code][3]],
          },
          source: line.source,
        }));
      if (lines.length !== Object.keys(event.items).length)
        throw new Error(`${event.ref}: đơn không còn chờ đủ các dòng này.`);
      return {
        values: {
          ...Object.fromEntries(
            Object.entries(draft.values ?? {}).filter(
              ([, value]) => value != null,
            ),
          ),
          warehouseId: lines[0].values.warehouseId,
          postingDate: day(event.at),
        },
        sources,
        lines: { items: lines },
      };
    });

  const run = {
    purchase: (event) =>
      paper(
        'purchaseOrder',
        event.ref,
        {
          values: {
            supplier: supplier[event.party],
            transactionDate: day(event.at),
            scheduleDate: day(event.at + 7),
          },
          lines: {
            items: orderLines(event.items, (code) => ITEMS[code][4], {
              scheduleDate: day(event.at + 7),
            }),
          },
        },
        event.draft,
      ),
    sale: (event) =>
      paper(
        'salesOrder',
        event.ref,
        {
          values: {
            customer: customer[event.party],
            transactionDate: day(event.at),
            deliveryDate: day(event.due),
          },
          lines: {
            items: orderLines(event.items, (code) => ITEMS[code][7], {
              deliveryDate: day(event.due),
            }),
          },
        },
        event.draft,
      ),
    quote: (event) =>
      paper(
        'quotation',
        event.ref,
        {
          values: {
            customer: customer[event.party],
            transactionDate: day(event.at),
            validTill: day(event.till),
          },
          lines: {
            items: orderLines(event.items, (code) => ITEMS[code][7], {}),
          },
        },
        event.draft,
      ),
    receipt: (event) => slip('dtvGoodsReceipt', 'purchaseOrder', event),
    issue: (event) => slip('dtvGoodsIssue', 'salesOrder', event),
    work: async (event) => {
      const sale = await call(
        `/documents/salesOrder/records/${ids[event.order]}`,
      );
      const line = sale.lines.items.find(
        (row) => (row.values ?? row).itemCode === item[event.item],
      );
      return paper(
        'workOrder',
        event.ref,
        {
          values: {
            itemId: item[event.item],
            bomId: bom[event.item],
            qty: event.qty,
            postingDate: day(event.at),
            expectedEndDate: day(event.due),
            sourceWarehouseId: store.phoi,
            fgWarehouseId: store.tp,
            salesOrderId: ids[event.order],
            salesOrderLineId: line.id,
          },
        },
        event.draft,
      );
    },
    /** Sản lượng từng công đoạn, nối nhau trong giờ làm việc 07:30 đến 17:00. */
    steps: async (event) => {
      const work = await call(
        `/documents/workOrder/records/${ids[event.work]}`,
      );
      const rows = work.lines.operations
        .map((row) => ({ id: row.id, ...(row.values ?? row) }))
        .sort((a, b) => a.sequence - b.sequence)
        .slice(0, event.steps ?? undefined);
      let at = event.at;
      let minute = 450;
      const moment = () =>
        new Date(
          Date.parse(`${day(at)}T00:00:00+07:00`) + minute * 60_000,
        ).toISOString();
      const total = work.values?.qty ?? work.qty;
      const cards = (await all('jobCard')).filter(
        (one) => one.workOrderId === ids[event.work],
      );
      for (const [index, row] of rows.entries()) {
        let left = Math.ceil(
          (Number(row.timeInMins) * event.qty) / Number(total),
        );
        const logs = [];
        while (left > 0) {
          if (minute >= 1000) {
            at += 1;
            minute = 450;
          }
          const span = Math.min(left, 1020 - minute);
          const fromTime = moment();
          minute += span;
          left -= span;
          logs.push({ fromTime, toTime: moment(), completedQty: 0 });
        }
        logs[logs.length - 1].completedQty = event.qty;
        // Lần trước đã ghi tới đây.
        if (Number(row.completedQty) >= event.target) continue;
        // Duyệt lệnh thì app tự lập phiếu công việc nháp cho cả lệnh; phần để lại sau thì lập phiếu mới.
        const card = cards.find(
          (one) =>
            one.workOrderOperationId === row.id && one.status === 'draft',
        );
        const values = {
          postingDate: day(at),
          pendingQty: card ? Number(card.forQuantity) - event.qty : 0,
        };
        const lines = {
          timeLogs: logs.map((log) => ({
            values: { ...log, employeeName: `Tổ ${event.ref}-CD${index + 1}` },
          })),
        };
        const path = '/documents/jobCard/records';
        const id = card
          ? (await call(`${path}/${card.id}`, { values, lines }, 'PATCH'),
            card.id)
          : (
              await call(path, {
                sources: [{ type: 'workOrder', id: ids[event.work] }],
                values: {
                  ...values,
                  workOrderId: ids[event.work],
                  workOrderOperationId: row.id,
                  forQuantity: event.qty,
                },
                lines,
              })
            ).id;
        await call(`${path}/${id}/transitions/submit`, {});
        count('jobCard');
      }
    },
    /** Không ghi dòng nào: app tự lấy vật tư lệnh còn cần, từ kho của từng vật tư. */
    transfer: (event) =>
      paper('manufactureTransfer', event.ref, {
        sources: [{ type: 'workOrder', id: ids[event.work] }],
        values: {
          workOrderId: ids[event.work],
          fgCompletedQty: event.qty,
          postingDate: day(event.at),
          postingTime: clock(),
        },
      }),
    made: (event) =>
      paper('manufactureEntry', event.ref, {
        sources: [{ type: 'workOrder', id: ids[event.work] }],
        values: {
          workOrderId: ids[event.work],
          fgCompletedQty: event.qty,
          postingDate: day(event.at),
          postingTime: clock(),
        },
      }),
    pay: (event) => money(event, 'supplier', supplier[event.party]),
    collect: (event) => money(event, 'customer', customer[event.party]),
  };
  /** Trả hết số còn nợ của một phiếu; phiếu đã trả rồi thì thôi. */
  const money = async (event, side, party) => {
    const buying = side === 'supplier';
    const type = buying ? 'dtvGoodsReceipt' : 'dtvGoodsIssue';
    const { number } = await call(
      `/documents/${type}/records/${ids[event.slip]}`,
    );
    const area = buying ? '/purchasing/pay' : '/sales/collect';
    const { invoices } = await call(`${area}/open?${side}=${party}`);
    const owed = invoices.find((row) => row.number === number);
    if (!owed) return;
    await call(area, {
      [side]: party,
      source: 'cash',
      date: day(event.at),
      amount: owed.outstanding,
      allocations: [
        {
          type: buying ? 'purchaseInvoice' : 'salesInvoice',
          id: owed.id ?? owed.invoice,
          amount: owed.outstanding,
        },
      ],
      referenceNo: event.ref,
      ...(buying ? { confirmCash: true } : {}),
    });
    count(event.kind);
  };

  for (const event of events) {
    try {
      ids[event.ref] = await run[event.kind](event);
    } catch (error) {
      throw new Error(
        `${event.ref} (${event.kind}, ${day(event.at)}): ${error.message}`,
        { cause: error },
      );
    }
  }
  console.log('Chứng từ xong.');
}

// --------------------------------------------------------------------------------------------------------------- phần CRM

/** Đọc một đường của phần CRM; `undefined` khi app là bản cũ chưa có phần đó, hoặc đang tắt nó. */
async function ifThere(path) {
  try {
    const reply = await call(path);
    return Array.isArray(reply) ? reply : undefined;
  } catch (error) {
    if (error.status === 404) return undefined;
    throw error;
  }
}
const calendar = () => ifThere(`/dtv/activities?from=${day(0)}&to=${day(0)}`);

/** Chủ nhật thì dời ra xa hôm nay một ngày; hôm nay và ngày mai giữ nguyên. */
const workday = (n) =>
  Math.abs(n) > 1 && new Date(`${day(n)}T00:00:00Z`).getUTCDay() === 0
    ? n + Math.sign(n)
    : n;

/** Tên tắt, hạng, tình trạng: chỉ ghi cho khách chưa ai điền gì. */
async function seedProfiles(customer) {
  for (const [key, [shortName, grade, standing]] of Object.entries(PROFILES)) {
    if (!customer[key]) continue;
    const path = `/dtv/customers/${customer[key]}`;
    const held = await call(path);
    if (held.shortName || held.grade || held.standing) continue;
    await call(path, { shortName, grade, standing }, 'PUT');
    count('dtvCustomerProfile');
  }
}

/** Lịch làm việc: có rồi thì chỉ ghi nốt kết quả hay hủy, nếu lần trước dừng giữa chừng. Người phụ trách là người chạy script. */
async function seedActivities(customer) {
  const held = {};
  for (const [at, time, key, kind, place, content, result] of ACTIVITIES) {
    const customerId = customer[key];
    if (!customerId) continue;
    held[key] ??= await call(`/dtv/activities?customerId=${customerId}`);
    let row = held[key].find((one) => same(one.content, content));
    if (!row) {
      row = await call('/dtv/activities', {
        customerId,
        kind,
        day: day(workday(at)),
        time,
        place,
        content,
      });
      count('dtvActivity');
    }
    if (row.status !== 'planned' || result === undefined) continue;
    const path = `/dtv/activities/${row.id}`;
    if (result === null) await call(`${path}/cancel`, {});
    else await call(`${path}/done`, { result, day: row.day, time: row.time });
  }
}

const hasType = async (key) =>
  (await call('/documents')).some((type) => type.key === key);

/** Thông số kỹ thuật: chỉ ghi cho thành phẩm chưa ai điền gì. Đi trước bảng tính giá, vì điện, nước, mặt bằng chia theo khối lượng. */
async function seedSpecs(item) {
  const names = [
    'drawing',
    'revision',
    'material',
    'tolerance',
    'roughness',
    'hardness',
    'surface',
    'measure',
  ];
  for (const [code, row] of Object.entries(SPECS)) {
    if (!item[code]) continue;
    const path = `/dtv/itemSpecs/${item[code]}`;
    const held = await call(path);
    if (names.some((name) => held[name] != null)) continue;
    await call(
      path,
      Object.fromEntries(names.map((name, at) => [name, row[at] || null])),
      'PUT',
    );
    count('dtvItemSpecs');
  }
}

/** Bảng tính giá thành: app gợi ý năm nhóm chi phí từ định mức, như khi bấm nút trên màn. */
async function seedCostings(item) {
  for (const [index, [at, code, lot, note, draft]] of COSTINGS.entries()) {
    if (!item[code]) continue;
    await paper(
      'dtvCosting',
      no('TG', index + 1),
      async () => {
        const { lines } = await call('/dtv/costing/suggest', {
          itemId: item[code],
        });
        return {
          values: {
            name: `Giá thành ${nameOf(code)}`,
            itemId: item[code],
            postingDate: day(at),
            lot,
            note,
          },
          lines: { items: lines.map((values) => ({ values })) },
        };
      },
      draft,
    );
  }
}

/** Hợp đồng, và báo giá riêng của từng hợp đồng lập từ báo giá. `at`: mã trong tệp này → id của app. */
async function seedContracts({ customer, item }) {
  const vat = (await rowsOf('itemTaxTemplate')).find((row) =>
    same(row.name, VAT),
  )?.id;
  for (const [index, row] of CONTRACTS.entries()) {
    const [at, key, title, goods, deposit, buyerRep, terms, quoted, draft] =
      row;
    const codes = Object.keys(goods);
    if (!customer[key] || codes.some((code) => !item[code])) continue;
    const customerId = customer[key];
    // Báo giá theo mẫu thuế; thiếu mẫu thì không lập, kẻo ra hợp đồng không có thuế.
    if (quoted !== undefined && !vat) continue;
    const quotation =
      quoted === undefined
        ? undefined
        : await paper('quotation', no('BGHD', index + 1), {
            values: {
              customer: customerId,
              transactionDate: day(quoted),
              validTill: day(quoted + 30),
            },
            lines: {
              items: codes.map((code) => ({
                values: {
                  itemCode: item[code],
                  qty: goods[code],
                  rate: ITEMS[code][7],
                  itemTaxTemplate: vat,
                },
              })),
            },
          });
    await paper(
      'dtvContract',
      no('HD', index + 1),
      {
        values: {
          title,
          customerId,
          signDate: day(at),
          startDate: day(at),
          endDate: day(at + 182),
          depositPercent: deposit,
          buyerRep,
          sellerRep: SELLER,
          deliveryAddress: CUSTOMERS[key][2],
          terms,
          ...(quotation ? { quotation } : {}),
        },
        ...(quotation
          ? { sources: [{ type: 'quotation', id: quotation }] }
          : {
              lines: {
                items: codes.map((code) => ({
                  values: {
                    itemId: item[code],
                    qty: goods[code],
                    rate: ITEMS[code][7],
                    vatPercent: 8,
                  },
                })),
              },
            }),
      },
      draft,
    );
  }
}

/**
 * [ngày, lệnh số mấy (từ 1), công đoạn hoặc null, số kiểm, số lỗi, kết luận, mô tả, các lỗi [loại, số, mô tả]]; phiếu của một lệnh
 * theo thứ tự ngày.
 */
const INSPECTIONS = [
  [-159, 1, 'kcs', 30, 0, 'pass', 'Đo 3D đủ 30 mẫu, đạt dung sai bản vẽ', []],
  [
    -126,
    2,
    'mai',
    50,
    2,
    'pass',
    'Loại 2 chày, phần còn lại đạt',
    [['spec', 2, 'Đường kính nhỏ hơn dung sai 0,01 mm']],
  ],
  [
    -96,
    3,
    'khoan',
    20,
    4,
    'fail',
    'Dừng lại, taro lại các lỗ rồi kiểm lại',
    [
      ['spec', 3, 'Ren M8 không vào hết dưỡng kiểm'],
      ['dirty', 1, 'Còn phoi trong lỗ'],
    ],
  ],
  [-94, 3, 'khoan', 20, 0, 'pass', 'Kiểm lại sau khi taro lại, đạt', []],
  [-15, 5, 'kcs', 20, 0, 'pass', 'Đợt đầu 40 trục, độ nhám đạt', []],
  [
    -2,
    6,
    'phay',
    15,
    3,
    'fail',
    'Chờ sửa chương trình phay rồi kiểm lại',
    [
      ['spec', 2, 'Hốc phay sâu hơn bản vẽ 0,15 mm'],
      ['broken', 1, 'Mẻ cạnh khi tháo đồ gá'],
    ],
  ],
];

/** Phiếu KCS của các lệnh trong dữ liệu mẫu; lệnh nào app không có thì bỏ qua. */
async function seedQuality() {
  if (!(await hasType('dtvInspection'))) {
    console.log('App chưa có phiếu KCS: bỏ qua.');
    return;
  }
  const works = await rowsOf('workOrder');
  const operations = await rowsOf('operation');
  for (const [index, row] of INSPECTIONS.entries()) {
    const [at, work, code, checked, failed, result, note, defects] = row;
    const order = works.find((one) => one.referenceNo === no('LSX', work));
    if (!order || ['draft', 'cancelled', 'closed'].includes(order.status))
      continue;
    const [name] = OPERATIONS[code];
    await paper('dtvInspection', no('KCS', index + 1), {
      values: {
        workOrderId: order.id,
        operationId: operations.find((one) => same(one.name, name))?.id ?? null,
        inspectedOn: day(at),
        inspector: 'Tổ KCS',
        checkedQty: checked,
        failedQty: failed,
        result,
        note,
      },
      lines: {
        defects: defects.map(([kind, qty, said]) => ({
          values: { kind, qty, note: said },
        })),
      },
    });
  }
  console.log('Phiếu KCS xong.');
}

/** Phần thêm của đợt 1, trên khách và mặt hàng app đã có; thiếu cái nào thì bỏ qua cái đó. */
async function seedCrm() {
  if (!(await calendar())) {
    console.log('App chưa có phần CRM (đợt 1): bỏ qua hồ sơ khách và lịch.');
    return;
  }
  const idsOf = async (type, names) => {
    const rows = await rowsOf(type);
    return Object.fromEntries(
      Object.entries(names).flatMap(([key, [name]]) => {
        const id = rows.find((row) => same(row.name, name))?.id;
        return id ? [[key, id]] : [];
      }),
    );
  };
  const at = {
    customer: await idsOf('customer', CUSTOMERS),
    item: await idsOf('item', ITEMS),
  };
  await seedProfiles(at.customer);
  await seedActivities(at.customer);
  // Cùng một luồng làm ra: có loại này thì có cả thông số.
  if (await hasType('dtvCosting')) {
    await seedSpecs(at.item);
    await seedCostings(at.item);
  } else console.log('App chưa có bảng tính giá: bỏ qua.');
  if (await hasType('dtvContract')) await seedContracts(at);
  else console.log('App chưa có hợp đồng: bỏ qua.');
  console.log('Phần CRM xong.');
}

async function tallyCrm() {
  if (!(await calendar())) return;
  const rows = await call(
    `/dtv/activities?from=${day(START)}&to=${day(-START)}`,
  );
  const say = (title, papers) => {
    const by = {};
    for (const { status } of papers) by[status] = (by[status] ?? 0) + 1;
    const parts = Object.entries(by).map(
      ([status, many]) => `${status} ${many}`,
    );
    console.log(
      `${title.padEnd(22)}${String(papers.length).padStart(4)}   ${parts.join(', ')}`,
    );
  };
  say('Lịch làm việc', rows);
  if (await hasType('dtvCosting'))
    say('Bảng tính giá', await all('dtvCosting'));
  if (await hasType('dtvContract')) say('Hợp đồng', await all('dtvContract'));
}

// ----------------------------------------------------------------------------------------------------------- phần máy móc

const BROKEN = {
  station: 'tien',
  what: 'Trục chính kêu to khi chạy trên 2.000 vòng/phút, nghi hỏng vòng bi.',
};
const DUE = {
  station: 'mai',
  team: 'Tổ bảo trì',
  task: 'Thay dầu bôi trơn, vệ sinh bàn từ',
};

/** Một máy đang sửa mà lệnh chưa xong còn cần, và một máy tới hạn bảo trì từ hôm qua. */
async function seedMachines() {
  try {
    await call('/dtv/machines/due');
  } catch (error) {
    if (error.status !== 404) throw error;
    console.log('App chưa có phần máy móc: bỏ qua.');
    return;
  }
  const machineOf = async (key) =>
    (await all('asset')).find((row) => same(row.assetName, STATIONS[key][2]));
  const broken = await machineOf(BROKEN.station);
  const due = await machineOf(DUE.station);
  if (!broken || !due)
    throw new Error('Chưa có máy của dữ liệu mẫu đợt nền: chạy phần đó trước.');
  // Phiếu để nháp: máy còn đang sửa. Đã báo hỏng một lần (kể cả đã sửa xong khi demo) thì không báo lại.
  await paper(
    'assetRepair',
    no('SC', 1),
    {
      values: {
        asset: broken.id,
        repairStatus: 'pending',
        failureDate: `${day(-1)}T14:20:00+07:00`,
        description: BROKEN.what,
      },
    },
    true,
  );
  if (!(await rowsOf('assetMaintenance')).some((row) => row.asset === due.id)) {
    // Người lập thẻ máy: chính người chạy dữ liệu mẫu.
    const me = due.ownerId;
    await call('/documents/assetMaintenance/records', {
      values: {
        referenceDoctype: 'asset',
        asset: due.id,
        maintenanceTeam: await catalog(
          'maintenanceTeam',
          DUE.team,
          {},
          {
            lines: {
              members: [
                { values: { teamMember: me, maintenanceRole: 'Tổ trưởng' } },
              ],
            },
          },
        ),
      },
      lines: {
        tasks: [
          {
            values: {
              maintenanceTask: DUE.task,
              maintenanceType: 'preventiveMaintenance',
              maintenanceStatus: 'planned',
              startDate: day(START),
              periodicity: 'monthly',
              assignTo: me,
              nextDueDate: day(-1),
            },
          },
        ],
      },
    });
    count('assetMaintenance');
  }
  const { orders } = await call(`/dtv/machines/${broken.id}/state`);
  console.log(
    `Phần máy móc xong: ${STATIONS[BROKEN.station][2]} đang sửa, ảnh hưởng ${orders.length} lệnh (${orders.map((row) => row.number).join(', ') || 'không có'}).`,
  );
}

// --------------------------------------------------------------------------------------------------------------- thu chi

/**
 * [số tham chiếu, chiều, số tiền hoặc phần của số còn nợ, vào đâu]. `coc`: đặt cọc của đơn chưa xuất; `no`: trả bớt một phiếu còn
 * nợ.
 */
const CASH = [
  ['DEMO-TC-1', 'collect', 'coc', 0.3, 'bank'],
  ['DEMO-TC-2', 'collect', 'no', 0.5, 'bank'],
  ['DEMO-TC-3', 'collect', 'no', 0.2, 'cash'],
  ['DEMO-TC-4', 'pay', 'no', 0.4, 'bank'],
  ['DEMO-TC-5', 'pay', 'no', 0.1, 'cash'],
];

async function seedCash() {
  const bank = await catalog('bank', 'Ngân hàng Sông Cầu');
  const account = await catalog('bankAccount', 'Tài khoản công ty', {
    bank,
    bankAccountNo: '1020304050',
    isCompanyAccount: true,
  });
  const held = new Set((await all('paymentEntry')).map((row) => row.chequeNo));
  const used = new Set();
  for (const [ref, way, what, part, into] of CASH) {
    if (held.has(ref)) continue;
    const buying = way === 'pay';
    const side = buying ? 'supplier' : 'customer';
    const area = buying ? '/purchasing/pay' : '/sales/collect';
    for (const party of await rowsOf(side)) {
      if (used.has(party.id)) continue;
      const open = await call(`${area}/open?${side}=${party.id}`);
      const row =
        what === 'coc'
          ? open.orders.find((one) => one.left > 0 && !one.advancePaid)
          : open.invoices.find((one) => one.outstanding > 1_000_000);
      if (!row) continue;
      const amount =
        Math.round(((row.left ?? row.outstanding) * part) / 1000) * 1000;
      if (!(amount > 0)) continue;
      const type =
        what === 'coc'
          ? 'salesOrder'
          : buying
            ? 'purchaseInvoice'
            : 'salesInvoice';
      await call(area, {
        [side]: party.id,
        source: into === 'bank' ? account : 'cash',
        date: day(0),
        amount,
        allocations: [{ type, id: row.id, amount }],
        referenceNo: ref,
        referenceDate: day(0),
        ...(buying ? { confirmCash: true } : {}),
      });
      used.add(party.id);
      count(way);
      break;
    }
  }
}

// ------------------------------------------------------------------------------------------------------------ vai trò mẫu

const NHOM = ['sales', 'purchasing', 'stock', 'manufacturing', 'assets'];
const [KHONG, XEM, LAM, QUAN_LY] = ['none', 'view', 'work', 'manage'];
const MUC = [KHONG, XEM, LAM, QUAN_LY];
/**
 * Mã vai: [vai, phòng, mã phòng, người giữ (tên bịa), mức ở Bán hàng, Mua hàng, Kho, Sản xuất, Tài sản, mức Thu, mức Trả, thấy giá bán,
 * thấy giá mua]. Phạm vi luôn là cả công ty, để ai vào cũng có dữ liệu. Mã vai cũng là phần đầu của email.
 */
const ROLES = {
  giamdoc: [
    'Giám đốc',
    'Ban giám đốc',
    'ban-giam-doc',
    'Vũ Đình Khải',
    [QUAN_LY, QUAN_LY, QUAN_LY, QUAN_LY, QUAN_LY],
    [QUAN_LY, QUAN_LY],
    [true, true],
  ],
  kinhdoanh: [
    'Kinh doanh',
    'Phòng Kinh doanh',
    'phong-kinh-doanh',
    'Đỗ Thu Hiền',
    [LAM, KHONG, XEM, XEM, KHONG],
    [XEM, KHONG],
    [true, false],
  ],
  muahang: [
    'Mua hàng',
    'Phòng Mua hàng',
    'phong-mua-hang',
    'Phan Quốc Toản',
    [KHONG, LAM, XEM, KHONG, KHONG],
    [KHONG, XEM],
    [false, true],
  ],
  thukho: [
    'Thủ kho',
    'Phòng Giao nhận',
    'phong-giao-nhan',
    'Bùi Văn Lực',
    [XEM, XEM, LAM, XEM, KHONG],
    [KHONG, KHONG],
    [false, false],
  ],
  quandoc: [
    'Quản đốc',
    'Phòng Sản xuất',
    'phong-san-xuat',
    'Ngô Hữu Thắng',
    [XEM, KHONG, XEM, QUAN_LY, LAM],
    [KHONG, KHONG],
    [false, false],
  ],
  ketoan: [
    'Kế toán',
    'Phòng Kế toán',
    'phong-ke-toan',
    'Lương Thị Mai',
    [XEM, XEM, XEM, XEM, XEM],
    [QUAN_LY, QUAN_LY],
    [true, true],
  ],
};
/**
 * Hai vai thấy thiếu hàng đầu tiên: lập được đề xuất mua hàng (nháp) dù không có mức nào ở Mua hàng. Xác nhận vẫn là việc của Mua hàng,
 * và loại này không có ô giá. App đọc phân hệ Mua hàng của hai vai là "tùy chỉnh", vì chỉ một loại khác mức.
 */
const REQUEST_DRAFTERS = new Set(['kinhdoanh', 'quandoc']);
const DRAFTED = { purchasing: { materialRequest: ['view', 'create'] } };
/**
 * Hai vai đó xem mọi đề xuất nhưng chỉ sửa cái do mình lập. App cho mỗi loại trong một vai đúng một phạm vi, nên quyền sửa nằm ở một
 * vai riêng, gán thêm cho người của hai vai.
 */
const OWN_REQUESTS = {
  key: 'suadexuat',
  title: 'Sửa đề xuất mua hàng do mình lập',
  type: 'materialRequest',
  access: { actions: ['view', 'update'], scope: 'erp.personal' },
};
const ownTypes = (key, group) =>
  REQUEST_DRAFTERS.has(key) ? (DRAFTED[group] ?? {}) : {};
const emailOf = (key) => `${key}@dtvina.superbai.vip`;
/** Mức ở một phân hệ của một vai. */
const levelOf = (key, group) => ROLES[key][4][NHOM.indexOf(group)];
const atLeast = (level, least) => MUC.indexOf(level) >= MUC.indexOf(least);

/** Đúng như màn Vai trò gửi lên. */
function levelsOf(key) {
  const [, , , , levels, money, [sell, buy]] = ROLES[key];
  const scoped = (level) => ({
    level,
    scope: level === KHONG ? null : 'erp.all',
  });
  const sides = ['collect', 'pay'].filter((_, at) => money[at] !== KHONG);
  const [low, high] = [...money].sort(
    (a, b) => MUC.indexOf(a) - MUC.indexOf(b),
  );
  const types = Object.fromEntries(
    NHOM.flatMap((group) => Object.entries(ownTypes(key, group))).map(
      ([type, actions]) => [type, { actions, scope: 'erp.all' }],
    ),
  );
  return {
    prices: { sell, buy },
    ...(Object.keys(types).length ? { types } : {}),
    subsystems: {
      ...Object.fromEntries(
        NHOM.map((group, at) => [group, scoped(levels[at])]),
      ),
      money: {
        ...scoped(high),
        sides,
        ...(sides.length === 2 && low !== high
          ? { sideLevels: { collect: money[0], pay: money[1] } }
          : {}),
      },
    },
  };
}

/** Chỗ vai đang có khác bảng; rỗng là đúng. */
function levelGaps(key, held) {
  const wanted = levelsOf(key);
  const gaps = [];
  for (const side of ['sell', 'buy'])
    if (held.prices[side] !== wanted.prices[side]) gaps.push(`giá ${side}`);
  const plain = ({ level, scope, sides = [], sideLevels = {} }) =>
    JSON.stringify([
      level,
      level === KHONG ? null : scope,
      level === KHONG ? [] : [...sides].sort(),
      sideLevels.collect ?? level,
      sideLevels.pay ?? level,
    ]);
  const sorted = (list) => JSON.stringify([...(list ?? [])].sort());
  for (const [group, state] of Object.entries(wanted.subsystems)) {
    let now = held.subsystems[group];
    // Loại đặt riêng làm phân hệ thành "tùy chỉnh": đúng khi chỉ loại đó khác mức, và nó có đúng các quyền đã đặt.
    const own = Object.entries(ownTypes(key, group));
    const wrong = own.filter(
      ([type, actions]) =>
        sorted(held.types?.[type]?.actions) !== sorted(actions),
    );
    // Hỏi riêng: vai chưa có quyền nào ở loại đó thì mức của phân hệ vẫn khớp bảng, và quyền đặt riêng không bao giờ được ghi.
    for (const [type] of wrong)
      gaps.push(
        `${type}: ${(held.types?.[type]?.actions ?? []).join(', ') || KHONG}`,
      );
    if (
      own.length &&
      !wrong.length &&
      sorted(now.differing) === sorted(own.map(([type]) => type))
    )
      now = { ...now, level: now.base, differing: [] };
    const sided = group === 'money' ? now : { ...now, sides: [] };
    if (plain(sided) !== plain(state)) {
      const differing = now.differing?.length ? ` (${now.differing})` : '';
      gaps.push(`${group}: ${now.level}${differing}`);
    }
  }
  return gaps;
}

/** Mọi dòng của "Cài đặt hệ thống" về Không, trừ báo cáo: chúng đi theo mức của phân hệ. */
const REPORT_ROWS = [
  'salesReports',
  'purchasingReports',
  'stockLedger',
  'assetsReports',
];
const settingRows = (held) =>
  Object.entries(held.items ?? {})
    .filter(([row, { level }]) => !REPORT_ROWS.includes(row) && level !== KHONG)
    .map(([row]) => row);

const staffProblems = [];

/** Tạo hoặc sửa một vai cho đúng bảng; trả về mã của vai trong app. */
async function seedRole(key, roles) {
  const [title] = ROLES[key];
  const found = roles.find(
    (role) =>
      role.key === key ||
      (typeof role.title === 'string' && same(role.title, title)),
  );
  if (found && !found.editable)
    throw new Error(`Vai ${title} đã có và app không cho sửa.`);
  let role;
  if (found) role = await call(`/erp/permissions/roles/${found.key}`);
  else {
    role = await call('/erp/permissions/roles', {
      key,
      title,
      description: 'Vai trò mẫu để xem thử.',
    });
    count('vai trò');
  }
  const extra = settingRows(role.levels);
  if (levelGaps(key, role.levels).length || extra.length) {
    role = await call(
      `/erp/permissions/roles/${role.key}/levels`,
      {
        expectedRevision: role.revision,
        ...levelsOf(key),
        ...(extra.length
          ? { items: Object.fromEntries(extra.map((row) => [row, KHONG])) }
          : {}),
      },
      'PUT',
    );
    if (found) count('vai trò sửa lại');
  }
  // Ghi xong mà app đọc lại ra mức khác: vẫn làm nốt, rồi báo cùng bước kiểm.
  const gaps = levelGaps(key, role.levels);
  if (gaps.length)
    staffProblems.push(
      `Vai ${title} đã ghi mà app đọc lại khác bảng: ${gaps.join(', ')}`,
    );
  return role.key;
}

/** Vai thêm của `OWN_REQUESTS`; trả về mã của vai trong app. */
async function seedOwnRequests(roles) {
  const { key, title, type, access } = OWN_REQUESTS;
  const found = roles.find(
    (role) =>
      role.key === key ||
      (typeof role.title === 'string' && same(role.title, title)),
  );
  if (found && !found.editable)
    throw new Error(`Vai ${title} đã có và app không cho sửa.`);
  let role;
  if (found) role = await call(`/erp/permissions/roles/${found.key}`);
  else {
    role = await call('/erp/permissions/roles', {
      key,
      title,
      description: 'Vai trò mẫu, gán thêm cho Kinh doanh và Quản đốc.',
    });
    count('vai trò');
  }
  const right = () => {
    const held = role.matrix.documents[type];
    return (
      held?.scope === access.scope &&
      JSON.stringify([...held.actions].sort()) ===
        JSON.stringify([...access.actions].sort())
    );
  };
  if (!right()) {
    role = await call(
      `/erp/permissions/roles/${role.key}/levels`,
      { expectedRevision: role.revision, types: { [type]: access } },
      'PUT',
    );
    if (found) count('vai trò sửa lại');
  }
  if (!right())
    staffProblems.push(`Vai ${title} đã ghi mà app đọc lại khác bảng.`);
  return role.key;
}

/** Tài khoản theo email: đã có thì giữ mật khẩu của nó. */
async function seedPerson(key, password) {
  const [, , , name] = ROLES[key];
  const email = emailOf(key);
  const { holder, available, deleted } = (
    await call(`/erp/users/availability?email=${encodeURIComponent(email)}`)
  ).email;
  if (deleted)
    throw new Error(
      `${email} là của một tài khoản đã xoá, app giữ chỗ email đó.`,
    );
  if (available) {
    const { id } = await call('/erp/users', { name, email, password });
    count('tài khoản');
    return id;
  }
  if (!holder)
    throw new Error(`${email} đã có mà tài khoản chạy script không được xem.`);
  if (!same(holder.name, name))
    await call(`/erp/users/${holder.id}`, { name }, 'PATCH');
  return holder.id;
}

async function seedStaff(password) {
  const roles = await call('/erp/permissions/roles');
  const roleKeys = {};
  for (const key of Object.keys(ROLES))
    roleKeys[key] = await seedRole(key, roles);
  const ownRequests = await seedOwnRequests(roles);
  const units = await call('/org/units');
  const roots = units.filter((unit) => !unit.parentId);
  for (const [key, [, title, code]] of Object.entries(ROLES)) {
    const person = await seedPerson(key, password);
    // Một người một vai trong sáu vai này; gỡ trước rồi gán, gán lại cũng không sao.
    for (const other of Object.keys(ROLES))
      if (other !== key)
        await call(`/erp/permissions/roles/${roleKeys[other]}/users`, {
          remove: [person],
        });
    await call(`/erp/permissions/roles/${roleKeys[key]}/users`, {
      add: [person],
    });
    await call(`/erp/permissions/roles/${ownRequests}/users`, {
      [REQUEST_DRAFTERS.has(key) ? 'add' : 'remove']: [person],
    });
    let unit = units.find((one) => same(one.title, title))?.id;
    if (!unit) {
      unit = code;
      await call('/org/units', {
        id: code,
        title,
        // Công ty đã vẽ cây có một gốc thì phòng nằm dưới gốc đó.
        parentId: roots.length === 1 ? roots[0].id : null,
      });
      count('phòng');
    }
    await call(`/org/units/${encodeURIComponent(unit)}/members`, {
      userIds: [person],
      primary: true,
    });
  }
}

/** [tên, loại, các phân hệ có loại này, có phải nguồn mà Kho "Làm" được xem không]. */
const PAPERS = [
  ['Báo giá', 'quotation', ['sales']],
  ['Đơn hàng', 'salesOrder', ['sales'], true],
  ['Hợp đồng', 'dtvContract', ['sales']],
  ['Bảng tính giá', 'dtvCosting', ['sales']],
  ['Phiếu xuất kho', 'dtvGoodsIssue', ['sales', 'stock']],
  ['Đề xuất mua hàng', 'materialRequest', ['purchasing']],
  ['PO mua hàng', 'purchaseOrder', ['purchasing'], true],
  ['Phiếu nhập kho', 'dtvGoodsReceipt', ['purchasing', 'stock']],
  ['Phiếu kho khác', 'stockEntry', ['stock']],
  ['Lệnh sản xuất', 'workOrder', ['manufacturing'], true],
  ['Nhập thành phẩm', 'manufactureEntry', ['stock', 'manufacturing']],
  ['Phiếu KCS', 'dtvInspection', ['manufacturing']],
  ['Máy', 'asset', ['assets']],
  ['Sửa chữa máy', 'assetRepair', ['assets']],
];
/** [tên, loại, ô tiền, giá phải thấy: 0 bán, 1 mua]. Tiền của bảng tính giá là giá vốn. */
const FIGURES = [
  ['Tiền đơn hàng', 'salesOrder', 'grandTotal', 0],
  ['Tiền PO mua hàng', 'purchaseOrder', 'grandTotal', 1],
  ['Tiền phiếu xuất', 'dtvGoodsIssue', 'totalAmount', 0],
  ['Tiền bảng tính giá', 'dtvCosting', 'unitCost', 1],
];
/** Quyền ngoài chứng từ mà mức của phân hệ cho; có gì khác là vào được Cài đặt hệ thống. */
const BESIDE = new Set([
  'sales.reports:view',
  'purchasing.reports:view',
  'stock.ledger:read',
  'assets.reports:view',
  'erp.print:print',
  // Của mọi tài khoản, không phải cài đặt của công ty.
  'erp.assistant:use',
  'personalApiKeys:create',
]);

/** App cho ba lần đăng nhập trong mười giây. */
async function signInAs(email, password) {
  for (let tries = 0; ; tries += 1) {
    cookie = '';
    try {
      await call('/auth/sign-in/email', { email, password });
      return;
    } catch (error) {
      if (error.status !== 429 || tries === 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 11_000));
    }
  }
}

/** Những gì một tài khoản làm được, và phải làm được theo bảng: tên dòng → [thật, đúng]. */
async function reachOf(key) {
  const [, , , , , money, prices] = ROLES[key];
  const held = new Map(
    (await call('/documents')).map((type) => [type.key, new Set(type.actions)]),
  );
  const can = (type, action) => held.get(type)?.has(action) ?? false;
  const shown = (view, create) => (create ? 'lập' : view ? 'xem' : '-');
  const rows = [];
  for (const [title, type, groups, source] of PAPERS) {
    const some = (least) =>
      groups.some((group) => atLeast(levelOf(key, group), least));
    rows.push([
      title,
      shown(can(type, 'view'), can(type, 'create')),
      shown(
        some(XEM) || (source && atLeast(levelOf(key, 'stock'), LAM)),
        some(LAM) ||
          groups.some((group) =>
            ownTypes(key, group)[type]?.includes('create'),
          ),
      ),
    ]);
  }
  for (const [at, [title, side]] of [
    ['Phiếu thu', 'collect'],
    ['Phiếu chi', 'pay'],
  ].entries()) {
    const does = (action) =>
      can('paymentEntry', action) &&
      (can('paymentEntry', side) || can('paymentEntry', `${side}_${action}`));
    rows.push([
      title,
      shown(does('view'), does('create')),
      shown(atLeast(money[at], XEM), atLeast(money[at], LAM)),
    ]);
  }

  for (const [title, type, field, price] of FIGURES) {
    if (!can(type, 'view')) {
      rows.push([title, '-', '-']);
      continue;
    }
    const [first] = (await call(`/documents/${type}/records?limit=1`)).items;
    const record =
      first && (await call(`/documents/${type}/records/${first.id}`));
    rows.push([
      title,
      !record ? 'chưa có phiếu' : record[field] == null ? 'ẩn' : 'thấy',
      !record ? 'chưa có phiếu' : prices[price] ? 'thấy' : 'ẩn',
    ]);
  }

  const does = (title, real, right) =>
    rows.push([title, real ? 'được' : '-', right ? 'được' : '-']);
  const working = (group, least) => atLeast(levelOf(key, group), least);
  does(
    'Xác nhận đề xuất',
    can('materialRequest', 'submit'),
    working('purchasing', LAM),
  );
  does('Lập lịch với khách', can('customer', 'update'), working('sales', LAM));
  does(
    'Ghi sản lượng',
    can('workOrder', 'update'),
    working('manufacturing', LAM),
  );
  does(
    'Cho qua phiếu KCS',
    can('workOrder', 'cancel') && can('dtvInspection', 'view'),
    working('manufacturing', QUAN_LY),
  );
  does('Báo hỏng máy', can('assetRepair', 'create'), working('assets', LAM));
  const book = await call(`/dtv/cash/book?from=${day(0)}&to=${day(0)}`).then(
    () => true,
    (error) => {
      if (error.status === 403) return false;
      throw error;
    },
  );
  does(
    'Sổ quỹ',
    book,
    money.every((level) => atLeast(level, XEM)) && prices.every(Boolean),
  );
  const { unrestricted, permissions } = await call(
    '/authorization/permissions',
  );
  const settings = permissions
    .filter(({ resource }) =>
      ['settings', 'user', 'agents'].includes(resource.type),
    )
    .flatMap(({ resource, actions }) =>
      actions.map((action) => `${resource.id}:${action}`),
    )
    .filter((right) => !BESIDE.has(right));
  rows.push([
    'Cài đặt hệ thống',
    unrestricted ? 'mọi quyền' : settings.length ? settings.join(' ') : '-',
    '-',
  ]);
  return rows;
}

/** Đăng nhập từng tài khoản rồi so với bảng. */
async function checkStaff(password) {
  const keys = Object.keys(ROLES);
  const table = new Map();
  const problems = [...staffProblems];
  for (const key of keys) {
    const [title] = ROLES[key];
    try {
      await signInAs(emailOf(key), password);
    } catch (error) {
      problems.push(
        `${title} (${emailOf(key)}) không đăng nhập được: ${error.message}. Tài khoản có từ trước thì giữ mật khẩu cũ của nó.`,
      );
      continue;
    }
    for (const [row, real, right] of await reachOf(key)) {
      const cells = table.get(row) ?? {};
      // Một ô dài thì để dòng lỗi bên dưới nói đủ.
      cells[key] = real === right ? real : `${real.slice(0, 9)} !`;
      table.set(row, cells);
      if (real !== right)
        problems.push(
          `${title}, ${row}: thật là "${real}", bảng là "${right}"`,
        );
    }
    await call('/auth/sign-out', {});
  }
  const line = (cells) =>
    console.log(cells.map((cell, at) => cell.padEnd(at ? 15 : 20)).join(''));
  line(['', ...keys.map((key) => ROLES[key][0])]);
  for (const [row, cells] of table)
    line([row, ...keys.map((key) => cells[key] ?? '?')]);
  if (problems.length)
    throw new Error(`Vai trò không đúng bảng:\n${problems.join('\n')}`);
  console.log('Sáu vai trò đúng bảng.');
}

// ------------------------------------------------------------------------------------------------------------------ đếm

const TYPES = {
  item: 'Mặt hàng',
  customer: 'Khách hàng',
  supplier: 'Nhà cung cấp',
  warehouse: 'Kho',
  asset: 'Máy',
  workstation: 'Trạm làm việc',
  operation: 'Công đoạn',
  routing: 'Quy trình',
  bom: 'Định mức',
  quotation: 'Báo giá',
  purchaseOrder: 'Đơn mua',
  dtvGoodsReceipt: 'Phiếu nhập kho',
  salesOrder: 'Đơn hàng',
  dtvGoodsIssue: 'Phiếu xuất kho',
  workOrder: 'Lệnh sản xuất',
  manufactureTransfer: 'Xuất vật tư cho lệnh',
  manufactureEntry: 'Nhập thành phẩm',
  jobCard: 'Sản lượng công đoạn',
};

async function tally(events, planned) {
  known.clear();
  const vnd = (value) => `${Math.round(value).toLocaleString('vi-VN')} đ`;
  const problems = [];
  for (const [type, title] of Object.entries(TYPES)) {
    const rows = await rowsOf(type);
    const by = {};
    for (const row of rows)
      if (row.status) by[row.status] = (by[row.status] ?? 0) + 1;
    console.log(
      `${title.padEnd(22)}${String(rows.length).padStart(4)}   ${Object.entries(
        by,
      )
        .map(([status, many]) => `${status} ${many}`)
        .join(', ')}`,
    );
  }
  const owed = (await call('/sales/receivables')).totals;
  const owe = (await call('/purchasing/payables?view=supplier')).totals;
  console.log(
    `Tổng phải thu: ${vnd(owed.receivable)}; đã đặt, chưa xuất kho: ${vnd(owed.unbilled)}`,
  );
  console.log(`Tổng phải trả: ${vnd(owe.debt)}`);

  // Tồn: không âm ở đâu cả, và đúng số kế hoạch cho hàng của dữ liệu mẫu.
  const items = await rowsOf('item');
  const held = {};
  for (let at = 0; at < items.length; at += 100)
    Object.assign(
      held,
      await call(
        `/stock/on-hand?ids=${items
          .slice(at, at + 100)
          .map((row) => row.id)
          .join(',')}`,
      ),
    );
  const qty = (id) => Number(held[id] ?? 0);
  let matched = 0;
  for (const row of items) {
    if (row.isStockItem && qty(row.id) < 0)
      problems.push(`Tồn âm: ${row.name} ${qty(row.id)}`);
    const code = Object.keys(ITEMS).find((key) => same(nameOf(key), row.name));
    if (!code || !ITEMS[code][3]) continue;
    // Vật tư đếm bằng số lẻ dùng cho lệnh ít hơn kế hoạch làm tròn lên một chút.
    if (Math.abs(qty(row.id) - planned[code]) > 2)
      problems.push(
        `${row.name}: tồn ${qty(row.id)}, kế hoạch ${planned[code]}`,
      );
    else matched += 1;
  }
  console.log(`Tồn khớp kế hoạch: ${matched} mặt hàng.`);

  // Công nợ của các bên trong dữ liệu mẫu bằng phần còn nợ của từng phiếu của họ, kể cả phiếu mới trả một phần hay lập thêm bằng tay.
  const full = new Set(events.filter((one) => one.slip).map((one) => one.slip));
  for (const [type, side, parties, path, list] of [
    [
      'dtvGoodsIssue',
      'customer',
      CUSTOMERS,
      '/sales/receivables?limit=200',
      'customers',
    ],
    [
      'dtvGoodsReceipt',
      'supplier',
      SUPPLIERS,
      '/purchasing/payables?view=supplier',
      'rows',
    ],
  ]) {
    const names = Object.values(parties).map(([name]) => name);
    const ours = new Set(
      (await rowsOf(side))
        .filter((row) => names.some((name) => same(name, row.name)))
        .map((row) => row.id),
    );
    let expected = 0;
    let paid = 0;
    for (const row of await rowsOf(type)) {
      if (['draft', 'review', 'returned', 'cancelled'].includes(row.status))
        continue;
      const slip = await call(`/dtv/cash/owed?type=${type}&id=${row.id}`);
      if (!ours.has(slip.party)) continue;
      expected += slip.owed;
      paid += slip.paid;
      const name = row.referenceNo || row.number;
      // Phiếu chốt đơn có thể lệch vài đồng làm tròn.
      if (Math.abs(slip.total - Number(row.totalAmount)) > 10)
        problems.push(
          `${name}: phiếu ${vnd(row.totalAmount)}, công nợ ghi ${vnd(slip.total)}`,
        );
      if (full.has(row.referenceNo) && slip.owed > 1)
        problems.push(`${name}: phải trả đủ mà còn nợ ${vnd(slip.owed)}`);
    }
    const real = (await call(path))[list]
      .filter((row) => names.some((name) => same(name, row.name)))
      .reduce((sum, row) => sum + Number((row.own ?? row).debt), 0);
    const title = side === 'customer' ? 'Phải thu' : 'Phải trả';
    console.log(
      `${title} của dữ liệu mẫu: ${vnd(real)}; cộng phần còn nợ của từng phiếu: ${vnd(expected)} (đã trả ${vnd(paid)})`,
    );
    if (Math.abs(real - expected) > 1)
      problems.push(`${title} không khớp phiếu.`);
  }
  if (problems.length)
    throw new Error(`Đếm không khớp:\n${problems.join('\n')}`);
  console.log('Đếm khớp, không tồn âm.');
}

// ------------------------------------------------------------------------------------------------------------------ chạy

/** Khu vực của khách mẫu đang trống. Tra đủ mã trước rồi mới ghi, để không dừng giữa chừng. */
async function seedTerritories(countOnly) {
  const rows = await rowsOf('customer');
  const empty = [];
  let found = 0;
  for (const [name, , address] of Object.values(CUSTOMERS)) {
    const row = rows.find((one) => same(one.name, name));
    if (!row) continue;
    found += 1;
    if (!row.territory)
      empty.push([row.id, await territoryOf(address), name, address]);
  }
  for (const [id, territory, name, address] of empty) {
    if (!countOnly)
      await call(
        `/documents/customer/records/${id}`,
        { values: { territory } },
        'PATCH',
      );
    console.log(`${name}: ${provinceOf(address)}`);
  }
  console.log(
    `${countOnly ? 'Sẽ điền' : 'Đã điền'} khu vực cho ${empty.length} khách mẫu (có ${found} trên ${Object.keys(CUSTOMERS).length} khách mẫu trong app).`,
  );
}

async function main() {
  const events = plan();
  const planned = check(events);
  if (flags.has('--tinh')) {
    console.log(`Kế hoạch đúng: ${events.length} việc.`);
    for (const [code, qty] of Object.entries(planned))
      console.log(`${nameOf(code).padEnd(44)}${qty}`);
    return;
  }
  const { DTV_SEED_EMAIL: email, DTV_SEED_PASSWORD: password } = process.env;
  if (!base || !email || !password)
    throw new Error('Cần DTV_SEED_URL, DTV_SEED_EMAIL và DTV_SEED_PASSWORD.');
  const staffPassword = process.env.DTV_SEED_STAFF_PASSWORD;
  if (flags.has('--vaitro') && !staffPassword)
    throw new Error(
      '--vaitro cần DTV_SEED_STAFF_PASSWORD, mật khẩu chung của sáu tài khoản mẫu.',
    );
  await signInAs(email, password);
  if (flags.has('--vaitro')) {
    if (!flags.has('--dem')) await seedStaff(staffPassword);
    console.log('Vừa tạo:', JSON.stringify(made));
    await checkStaff(staffPassword);
    return;
  }
  if (flags.has('--khuvuc')) {
    await seedTerritories(flags.has('--dem'));
    return;
  }
  if (flags.has('--crm')) {
    if (!flags.has('--dem')) await seedCrm();
    console.log('Vừa tạo:', JSON.stringify(made));
    await tallyCrm();
    return;
  }
  if (flags.has('--may')) {
    if (!flags.has('--dem')) await seedMachines();
    console.log('Vừa tạo:', JSON.stringify(made));
    return;
  }
  if (flags.has('--kcs')) {
    if (!flags.has('--dem')) await seedQuality();
    console.log('Vừa tạo:', JSON.stringify(made));
    return;
  }
  if (flags.has('--thuchi')) {
    if (!flags.has('--dem')) await seedCash();
    console.log('Vừa tạo:', JSON.stringify(made));
    const { funds } = await call(`/dtv/cash/book?from=${day(0)}&to=${day(0)}`);
    for (const fund of funds)
      console.log(
        `${fund.name ?? 'Tiền mặt'}: tồn đầu ${fund.opening}, thu ${fund.in}, chi ${fund.out}, tồn cuối ${fund.closing}`,
      );
    return;
  }
  if (!flags.has('--dem')) {
    const orders = await rowsOf('salesOrder');
    if (orders.length && !flags.has('--them'))
      throw new Error(
        `App đã có ${orders.length} đơn hàng nên không đổ dữ liệu mẫu. Chắc chắn muốn thêm thì chạy với --them.`,
      );
    await seed(events);
    await seedCrm();
    await seedMachines();
    await seedQuality();
    await seedCash();
    console.log('Vừa tạo:', JSON.stringify(made));
  }
  await tallyCrm();
  await tally(events, planned);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
