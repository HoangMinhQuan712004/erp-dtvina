/**
 * The records the default masters install (docs/design/du-lieu-mac-dinh.md). Names are Vietnamese, as ERPNext installs its
 * fixtures through `_()`. Sources:
 * - Units: a short list of 55 (owner 2026-12-15, not ERPNext's 239): measures by their standard symbol per Nghị định 86/2012/NĐ-CP,
 *   and the counting units; see `UNITS` and `UNIT_SOURCES`.
 * - Groups, territories, price lists, modes of payment, warehouses, departments: ERPNext `install_fixtures.py`
 *   (`get_preset_records`, `install_defaults`) and `company.py` (`create_default_warehouses`, `create_default_departments`).
 * - Banks: https://api.vietqr.io/v2/banks, fetched 2026-12-15 (VietQR / Napas member list), without the e-wallets and the
 *   digital brands of other banks. `fullName` and `bin` have no column in `banks` yet (see the rule in accounting.md).
 * - Provinces: Nghị quyết 202/2025/QH15 of 12/6/2025 (rearranging provincial units), Điều 1, from its full Vietnamese text as
 *   published on https://hoatieu.vn/phap-luat/nghi-quyet-202-2025-qh15-233976 (read 2026-12-15) and cross-checked with the English
 *   translation on https://static3.luatvietnam.vn/uploaded/vietlawfile/2025/6/202_2025_qh15_130625135937.pdf, and checked again on
 *   2026-12-15 against the full Vietnamese text on luatvietnam.vn (34 of 34). Each name is the one
 *   the khoản gives after "tỉnh"/"thành phố" ("Thành phố Hồ Chí Minh" keeps "Thành phố": it is the proper name), listed with that khoản in `PROVINCES`; khoản 1 to 23 name the new units, khoản 24
 *   names the 11 units left as they were. 34 units: 28 provinces, 6 cities.
 * A migration copies this file whole (migrations are self-contained), so edit both together.
 */

export const UOM_CATEGORY_NAMES: readonly string[] = [
  'Dòng điện',
  'Diện tích',
  'Điện tích',
  'Chiều dài',
  'Áp suất',
  'Thể tích',
  'Năng lượng',
  'Công suất',
  'Khối lượng',
  'Nhiệt độ',
  'Mật độ',
  'Tần số và bước sóng',
  'Thời gian',
  'Lực',
  'Tốc độ',
  'Cảm ứng từ',
  'Nông nghiệp',
];

/**
 * The units of the default list (owner 2026-12-15: "sao nhiều cái lại thế?", "xentimet phải là cm chứ"): the 55 a Vietnamese
 * business writes on an invoice or a stock slip, not the 239 of ERPNext. A unit of measure is named by its standard symbol (the
 * name shown is the symbol); the full name stays in the search words, so typing "xentimét" finds cm. Counting units are not
 * measures, so they are capitalised and have no category.
 *
 * Symbols and names follow Nghị định 86/2012/NĐ-CP of 19/10/2012 (read in full on luatvietnam.vn, 2026-12-15; no amending decree
 * of its Phụ lục found) and its Appendix V (symbols lower case, "L" the one capital for lít; "tên và ký hiệu cùng một kiểu"):
 * see `UNIT_SOURCES`. Whole-number flag: 1 for things counted, 0 for things that can be cut.
 *
 * name, category, symbol, CEFACT common code, whole numbers only, search words.
 */
export const UNITS: readonly (readonly [
  string,
  string | null,
  string,
  string,
  0 | 1,
  string,
])[] = [
  // Khối lượng
  ['kg', 'Khối lượng', 'kg', 'KGM', 0, 'kilôgam kilogram ký cân'],
  ['g', 'Khối lượng', 'g', 'GRM', 0, 'gam gram'],
  ['mg', 'Khối lượng', 'mg', 'MGM', 0, 'miligam milligram'],
  ['tấn', 'Khối lượng', 't', 'TNE', 0, 'tấn ton'],
  ['tạ', 'Khối lượng', '', '', 0, 'tạ 100 kg'],
  ['yến', 'Khối lượng', '', '', 0, 'yến 10 kg'],
  ['lạng', 'Khối lượng', '', '', 0, 'lạng 100 g'],
  ['lượng', 'Khối lượng', '', '', 0, 'lượng cây vàng bạc'],
  ['chỉ', 'Khối lượng', '', '', 0, 'chỉ đồng cân vàng bạc'],
  // Chiều dài
  ['m', 'Chiều dài', 'm', 'MTR', 0, 'mét met'],
  ['cm', 'Chiều dài', 'cm', 'CMT', 0, 'xentimét xentimet centimet'],
  ['mm', 'Chiều dài', 'mm', 'MMT', 0, 'milimét milimet'],
  ['km', 'Chiều dài', 'km', 'KMT', 0, 'kilômét kilomet'],
  // Diện tích
  ['m²', 'Diện tích', 'm²', 'MTK', 0, 'mét vuông met vuong m2'],
  ['cm²', 'Diện tích', 'cm²', 'CMK', 0, 'xentimét vuông cm2'],
  ['km²', 'Diện tích', 'km²', 'KMK', 0, 'kilômét vuông km2'],
  ['ha', 'Diện tích', 'ha', 'HEC', 0, 'héc-ta hécta hecta'],
  // Thể tích
  ['L', 'Thể tích', 'L', 'LTR', 0, 'lít lit liter'],
  ['mL', 'Thể tích', 'mL', 'MLT', 0, 'mililít mililit'],
  ['m³', 'Thể tích', 'm³', 'MTQ', 0, 'mét khối met khoi m3 khối'],
  // Thời gian
  ['giờ', 'Thời gian', 'h', 'HUR', 0, 'giờ hour'],
  ['phút', 'Thời gian', 'min', 'MIN', 0, 'phút minute'],
  ['giây', 'Thời gian', 's', 'SEC', 0, 'giây second'],
  ['ngày', 'Thời gian', 'd', 'DAY', 0, 'ngày day'],
  ['tuần', 'Thời gian', '', 'WEE', 0, 'tuần week'],
  ['tháng', 'Thời gian', '', 'MON', 0, 'tháng month'],
  ['năm', 'Thời gian', '', 'ANN', 0, 'năm year'],
  // Năng lượng điện
  ['kW • h', 'Năng lượng', 'kW • h', 'KWH', 0, 'kilôoát giờ kilowatt giờ kwh số điện'],
  // Đơn vị đếm (không thuộc luật đo lường)
  ['Cái', null, '', 'C62', 1, ''],
  ['Chiếc', null, '', '', 1, ''],
  ['Bộ', null, '', 'SX', 1, ''],
  ['Đôi', null, '', '', 1, ''],
  ['Hộp', null, '', 'BX', 1, ''],
  ['Thùng', null, '', '', 1, ''],
  ['Bao', null, '', '', 1, ''],
  ['Kiện', null, '', '', 1, ''],
  ['Gói', null, '', '', 1, ''],
  ['Túi', null, '', '', 1, ''],
  ['Cuộn', null, '', '', 1, ''],
  ['Tấm', null, '', '', 1, ''],
  ['Cây', null, '', '', 1, ''],
  ['Chai', null, '', '', 1, ''],
  ['Lon', null, '', '', 1, ''],
  ['Can', null, '', '', 1, ''],
  ['Lốc', null, '', '', 1, ''],
  ['Ram', null, '', '', 1, ''],
  ['Viên', null, '', '', 1, ''],
  ['Vỉ', null, '', '', 1, ''],
  ['Ống', null, '', '', 1, ''],
  ['Tờ', null, '', '', 1, ''],
  ['Quyển', null, '', '', 1, ''],
  ['Lần', null, '', '', 1, ''],
  ['Chuyến', null, '', '', 1, ''],
  ['Người', null, '', '', 1, ''],
  ['Công', null, '', '', 0, 'ngày công'],
];

/**
 * Where each measure's name and symbol come from, as it reads in Nghị định 86/2012/NĐ-CP (and Luật đo lường 04/2011/QH13 for the
 * seven base units). Units outside the legal list are marked so: a trade or calendar habit, kept because invoices still use it.
 */
export const UNIT_SOURCES: Readonly<Record<string, string>> = {
  'kg': 'Luật đo lường Điều 8 khoản 3 điểm b: kilôgam, kg (đơn vị cơ bản)',
  'g': 'Phụ lục II điểm 4: ước, bội thập phân của đơn vị đo khối lượng được thiết lập với gam (g)',
  'mg': 'Phụ lục II điểm 2 và 4: tiền tố mili (m), 10^-3, ghép với gam',
  'tấn': 'Phụ lục III mục 4: tấn, t, 1 t = 1 000 kg',
  'tạ': 'Ngoài đơn vị đo pháp định: đơn vị dân gian, 1 tạ = 100 kg',
  'yến': 'Ngoài đơn vị đo pháp định: đơn vị dân gian, 1 yến = 10 kg',
  'lạng': 'Ngoài đơn vị đo pháp định: đơn vị dân gian trong buôn bán, 1 lạng = 100 g',
  'lượng': 'Phụ lục IV mục 5: lượng, 1 lượng = 37,5 g, chỉ dùng đo vàng, bạc (đơn vị đo theo tập quán trong nước)',
  'chỉ': 'Phụ lục IV mục 5: đồng cân (chỉ), 1 đồng cân = 3,75 g, chỉ dùng đo vàng, bạc (đơn vị đo theo tập quán trong nước)',
  'm': 'Luật đo lường Điều 8 khoản 3 điểm a: mét, m (đơn vị cơ bản)',
  'cm': 'Phụ lục II: tiền tố centi (c), 10^-2, trên mét',
  'mm': 'Phụ lục II: tiền tố mili (m), 10^-3, trên mét',
  'km': 'Phụ lục II: tiền tố kilô (k), 10^3, trên mét',
  'm²': 'Phụ lục I mục 1.3: diện tích, mét vuông, m2 (đọc m²)',
  'cm²': 'Phụ lục I mục 1.3 với Phụ lục II: centi trên mét vuông (cm²)',
  'km²': 'Phụ lục I mục 1.3 với Phụ lục II: kilô trên mét vuông (km²)',
  'ha': 'Phụ lục IV mục 1: hécta, ha, 1 ha = 10 000 m2, chỉ dùng đo diện tích ruộng đất',
  'L': 'Phụ lục III mục 2: lít, L hoặc l, 1 L = 1 dm3; Phụ lục V mục 3: ký hiệu viết hoa "L"',
  'mL': 'Phụ lục III mục 2 (lít được lập ước thập phân theo Phụ lục II): mililít, mL',
  'm³': 'Phụ lục I mục 1.4: thể tích (dung tích), mét khối, m3 (đọc m³)',
  'giờ': 'Phụ lục III mục 3: giờ, h, 1 h = 60 min = 3 600 s',
  'phút': 'Phụ lục III mục 3: phút, min, 1 min = 60 s',
  'giây': 'Luật đo lường Điều 8 khoản 3 điểm c: giây, s (đơn vị cơ bản)',
  'ngày': 'Phụ lục III mục 3: ngày, d, 1 d = 24 h = 86 400 s',
  'tuần': 'Ngoài đơn vị đo pháp định: đơn vị lịch, 1 tuần = 7 ngày',
  'tháng': 'Ngoài đơn vị đo pháp định: đơn vị lịch, số ngày không cố định',
  'năm': 'Ngoài đơn vị đo pháp định: đơn vị lịch, số ngày không cố định',
  'kW • h': 'Phụ lục III mục 6: oát giờ, W.h, 1 W • h = 3 600 J, được lập bội thập phân theo Phụ lục II (kilô, k); Phụ lục V mục 5: ký hiệu dạng tích dùng dấu chấm giữa dòng (•) cách một dấu cách mỗi bên, nên viết "kW • h", không viết liền "kWh"',
};

/**
 * The common table of conversions (`uomConversions`) as category, from, to, factor ("1 from = factor to"), exact by definition: the
 * legal values of NĐ 86/2012/NĐ-CP, or the decimal prefix (storage/ui-workflow/mua-hang/quy-doi-don-vi.md lists each pair's source).
 * Every pair of a category is named, because a factor is looked up one step only. Month and year have none (their length is not
 * fixed). Yến (10 kg) and lạng (100 g) are folk units outside the decree, loaded by decision of 2026-12-17.
 */
export const UNIT_CONVERSIONS: readonly (readonly [string, string, string, number])[] = [
  ['Khối lượng', 'tấn', 'tạ', 10],
  ['Khối lượng', 'tấn', 'kg', 1000],
  ['Khối lượng', 'tấn', 'g', 1000000],
  ['Khối lượng', 'tấn', 'mg', 1000000000],
  ['Khối lượng', 'tạ', 'kg', 100],
  ['Khối lượng', 'tạ', 'g', 100000],
  ['Khối lượng', 'tạ', 'mg', 100000000],
  ['Khối lượng', 'tấn', 'yến', 100],
  ['Khối lượng', 'tấn', 'lạng', 10000],
  ['Khối lượng', 'tạ', 'yến', 10],
  ['Khối lượng', 'tạ', 'lạng', 1000],
  ['Khối lượng', 'yến', 'kg', 10],
  ['Khối lượng', 'yến', 'lạng', 100],
  ['Khối lượng', 'yến', 'g', 10000],
  ['Khối lượng', 'yến', 'mg', 10000000],
  ['Khối lượng', 'kg', 'lạng', 10],
  ['Khối lượng', 'lạng', 'g', 100],
  ['Khối lượng', 'lạng', 'mg', 100000],
  ['Khối lượng', 'kg', 'g', 1000],
  ['Khối lượng', 'kg', 'mg', 1000000],
  ['Khối lượng', 'g', 'mg', 1000],
  ['Khối lượng', 'lượng', 'chỉ', 10],
  ['Khối lượng', 'lượng', 'kg', 0.0375],
  ['Khối lượng', 'lượng', 'g', 37.5],
  ['Khối lượng', 'lượng', 'mg', 37500],
  ['Khối lượng', 'chỉ', 'kg', 0.00375],
  ['Khối lượng', 'chỉ', 'g', 3.75],
  ['Khối lượng', 'chỉ', 'mg', 3750],
  ['Chiều dài', 'km', 'm', 1000],
  ['Chiều dài', 'km', 'cm', 100000],
  ['Chiều dài', 'km', 'mm', 1000000],
  ['Chiều dài', 'm', 'cm', 100],
  ['Chiều dài', 'm', 'mm', 1000],
  ['Chiều dài', 'cm', 'mm', 10],
  ['Diện tích', 'km²', 'ha', 100],
  ['Diện tích', 'km²', 'm²', 1000000],
  ['Diện tích', 'km²', 'cm²', 10000000000],
  ['Diện tích', 'ha', 'm²', 10000],
  ['Diện tích', 'ha', 'cm²', 100000000],
  ['Diện tích', 'm²', 'cm²', 10000],
  ['Thể tích', 'm³', 'L', 1000],
  ['Thể tích', 'm³', 'mL', 1000000],
  ['Thể tích', 'L', 'mL', 1000],
  ['Thời gian', 'tuần', 'ngày', 7],
  ['Thời gian', 'tuần', 'giờ', 168],
  ['Thời gian', 'tuần', 'phút', 10080],
  ['Thời gian', 'tuần', 'giây', 604800],
  ['Thời gian', 'ngày', 'giờ', 24],
  ['Thời gian', 'ngày', 'phút', 1440],
  ['Thời gian', 'ngày', 'giây', 86400],
  ['Thời gian', 'giờ', 'phút', 60],
  ['Thời gian', 'giờ', 'giây', 3600],
  ['Thời gian', 'phút', 'giây', 60],
];

/** short name (the record's name), full name, SWIFT, Napas BIN. */
export const BANKS: readonly (readonly [string, string, string, string])[] = [
  ['VietinBank', 'Ngân hàng TMCP Công thương Việt Nam', 'ICBVVNVX', '970415'],
  ['Vietcombank', 'Ngân hàng TMCP Ngoại Thương Việt Nam', 'BFTVVNVX', '970436'],
  [
    'BIDV',
    'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam',
    'BIDVVNVX',
    '970418',
  ],
  [
    'Agribank',
    'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam',
    'VBAAVNVX',
    '970405',
  ],
  ['OCB', 'Ngân hàng TMCP Phương Đông', 'ORCOVNVX', '970448'],
  ['MBBank', 'Ngân hàng TMCP Quân đội', 'MSCBVNVX', '970422'],
  ['Techcombank', 'Ngân hàng TMCP Kỹ thương Việt Nam', 'VTCBVNVX', '970407'],
  ['ACB', 'Ngân hàng TMCP Á Châu', 'ASCBVNVX', '970416'],
  ['VPBank', 'Ngân hàng TMCP Việt Nam Thịnh Vượng', 'VPBKVNVX', '970432'],
  ['TPBank', 'Ngân hàng TMCP Tiên Phong', 'TPBVVNVX', '970423'],
  ['Sacombank', 'Ngân hàng TMCP Sài Gòn Tài Lộc', 'SGTTVNVX', '970403'],
  [
    'HDBank',
    'Ngân hàng TMCP Phát triển Thành phố Hồ Chí Minh',
    'HDBCVNVX',
    '970437',
  ],
  ['VietCapitalBank', 'Ngân hàng TMCP Bản Việt', 'VCBCVNVX', '970454'],
  ['SCB', 'Ngân hàng TMCP Sài Gòn', 'SACLVNVX', '970429'],
  ['VIB', 'Ngân hàng TMCP Quốc tế Việt Nam', 'VNIBVNVX', '970441'],
  ['SHB', 'Ngân hàng TMCP Sài Gòn - Hà Nội', 'SHBAVNVX', '970443'],
  ['Eximbank', 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam', 'EBVIVNVX', '970431'],
  ['MSB', 'Ngân hàng TMCP Hàng Hải', 'MCOBVNVX', '970426'],
  ['SaigonBank', 'Ngân hàng TMCP Sài Gòn Công Thương', 'SBITVNVX', '970400'],
  ['BacABank', 'Ngân hàng TMCP Bắc Á', 'NASCVNVX', '970409'],
  ['PVcomBank', 'Ngân hàng TMCP Đại Chúng Việt Nam', 'WBVNVNVX', '970412'],
  ['MBV', 'Ngân hàng TNHH MTV Việt Nam Hiện Đại', 'OCBKUS3M', '970414'],
  ['NCB', 'Ngân hàng TMCP Quốc Dân', 'NVBAVNVX', '970419'],
  ['ShinhanBank', 'Ngân hàng TNHH MTV Shinhan Việt Nam', 'SHBKVNVX', '970424'],
  ['ABBANK', 'Ngân hàng TMCP An Bình', 'ABBKVNVX', '970425'],
  ['VietABank', 'Ngân hàng TMCP Việt Á', 'VNACVNVX', '970427'],
  ['NamABank', 'Ngân hàng TMCP Nam Á', 'NAMAVNVX', '970428'],
  ['PGBank', 'Ngân hàng TMCP Thịnh vượng và Phát triển', 'PGBLVNVX', '970430'],
  ['VietBank', 'Ngân hàng TMCP Việt Nam Thương Tín', 'VNTTVNVX', '970433'],
  ['BaoVietBank', 'Ngân hàng TMCP Bảo Việt', 'BVBVVNVX', '970438'],
  ['SeABank', 'Ngân hàng TMCP Đông Nam Á', 'SEAVVNVX', '970440'],
  ['COOPBANK', 'Ngân hàng Hợp tác xã Việt Nam', '', '970446'],
  ['LPBank', 'Ngân hàng TMCP Lộc Phát Việt Nam', 'LVBKVNVX', '970449'],
  ['KienLongBank', 'Ngân hàng TMCP Kiên Long', 'KLBKVNVX', '970452'],
  ['KBank', 'Ngân hàng Đại chúng TNHH Kasikornbank', 'KASIVNVX', '668888'],
  ['KEBHANAHN', 'Ngân hàng KEB Hana – Chi nhánh Hà Nội', '', '970467'],
  [
    'CUBHCM',
    'Ngân hàng Cathay United Bank – Chi nhánh Hồ Chí Minh',
    '',
    '168999',
  ],
  [
    'KEBHanaHCM',
    'Ngân hàng KEB Hana – Chi nhánh Thành phố Hồ Chí Minh',
    '',
    '970466',
  ],
  ['VBSP', 'Ngân hàng Chính sách Xã hội', '', '999888'],
  [
    'ICBC',
    'Ngân hàng Công thương Trung Quốc – Chi nhánh thành phố Hà Nội',
    '',
    '963669',
  ],
  [
    'ESUN',
    'Ngân hàng Thương mại TNHH E.SUN – Chi nhánh Đồng Nai (ESUNBANK)',
    '',
    '963686',
  ],
  ['BSP', 'Ngân hàng SinoPac - Chi nhánh Thành phố Hồ Chí Minh', '', '970465'],
  [
    'BOCHK',
    'Ngân hàng Bank of China (Hong Kong) Limited – Chi nhánh Hồ Chí Minh',
    '',
    '963688',
  ],
  ['BNP HN', 'Ngân hàng BNP Paribas – Chi nhánh Hà Nội', '', '963668'],
  [
    'BIDC',
    'Ngân hàng Đầu Tư Và Phát Triển Campuchia - Chi nhánh Hà Nội',
    '',
    '555666',
  ],
  [
    'BNP HCM',
    'Ngân hàng BNP Paribas – Chi nhánh Thành phố Hồ Chí Minh',
    '',
    '963666',
  ],
  ['IndovinaBank', 'Ngân hàng TNHH Indovina', '', '970434'],
  [
    'CBBank',
    'Ngân hàng Thương mại trách nhiệm hữu hạn một thành viên Ngoại thương Công nghệ số (Vietcombank Neo Limited)',
    'GTBAVNVX',
    '970444',
  ],
  ['CIMB', 'Ngân hàng TNHH MTV CIMB Việt Nam', 'CIBBVNVN', '422589'],
  [
    'DBSBank',
    'DBS Bank Ltd - Chi nhánh Thành phố Hồ Chí Minh',
    'DBSSVNVX',
    '796500',
  ],
  [
    'GPBank',
    'Ngân hàng Thương mại TNHH MTV Dầu Khí Toàn Cầu',
    'GBNKVNVX',
    '970408',
  ],
  ['HongLeong', 'Ngân hàng TNHH MTV Hong Leong Việt Nam', 'HLBBVNVX', '970442'],
  ['HSBC', 'Ngân hàng TNHH MTV HSBC (Việt Nam)', 'HSBCVNVX', '458761'],
  ['IBKHN', 'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh Hà Nội', '', '970455'],
  [
    'IBKHCM',
    'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh TP. Hồ Chí Minh',
    '',
    '970456',
  ],
  ['Citibank', 'Ngân hàng Citibank, N.A. - Chi nhánh Hà Nội', '', '533948'],
  ['Nonghyup', 'Ngân hàng Nonghyup - Chi nhánh Hà Nội', '', '801011'],
  ['PublicBank', 'Ngân hàng TNHH MTV Public Việt Nam', 'VIDPVNVX', '970439'],
  [
    'StandardChartered',
    'Ngân hàng TNHH MTV Standard Chartered Bank Việt Nam',
    'SCBLVNVX',
    '970410',
  ],
  [
    'UnitedOverseas',
    'Ngân hàng United Overseas - Chi nhánh TP. Hồ Chí Minh',
    '',
    '970458',
  ],
  ['VRB', 'Ngân hàng Liên doanh Việt - Nga', '', '970421'],
  ['Woori', 'Ngân hàng TNHH MTV Woori Việt Nam', '', '970457'],
  ['KookminHN', 'Ngân hàng Kookmin - Chi nhánh Hà Nội', '', '970462'],
  [
    'KookminHCM',
    'Ngân hàng Kookmin - Chi nhánh Thành phố Hồ Chí Minh',
    '',
    '970463',
  ],
];

/** The 34 provincial units, without the prefix "Tỉnh" or "Thành phố" (as an address and the existing territories name them). */
export const PROVINCES: readonly (readonly [string, string])[] = [
  ['Hà Nội', 'Điều 1 khoản 24'],
  ['Hải Phòng', 'Điều 1 khoản 7'],
  ['Huế', 'Điều 1 khoản 24'],
  ['Đà Nẵng', 'Điều 1 khoản 10'],
  ['Cần Thơ', 'Điều 1 khoản 19'],
  ['Thành phố Hồ Chí Minh', 'Điều 1 khoản 16'],
  ['Tuyên Quang', 'Điều 1 khoản 1'],
  ['Lào Cai', 'Điều 1 khoản 2'],
  ['Thái Nguyên', 'Điều 1 khoản 3'],
  ['Phú Thọ', 'Điều 1 khoản 4'],
  ['Bắc Ninh', 'Điều 1 khoản 5'],
  ['Hưng Yên', 'Điều 1 khoản 6'],
  ['Ninh Bình', 'Điều 1 khoản 8'],
  ['Quảng Trị', 'Điều 1 khoản 9'],
  ['Quảng Ngãi', 'Điều 1 khoản 11'],
  ['Gia Lai', 'Điều 1 khoản 12'],
  ['Khánh Hòa', 'Điều 1 khoản 13'],
  ['Lâm Đồng', 'Điều 1 khoản 14'],
  ['Đắk Lắk', 'Điều 1 khoản 15'],
  ['Đồng Nai', 'Điều 1 khoản 17'],
  ['Tây Ninh', 'Điều 1 khoản 18'],
  ['Vĩnh Long', 'Điều 1 khoản 20'],
  ['Đồng Tháp', 'Điều 1 khoản 21'],
  ['Cà Mau', 'Điều 1 khoản 22'],
  ['An Giang', 'Điều 1 khoản 23'],
  ['Cao Bằng', 'Điều 1 khoản 24'],
  ['Lạng Sơn', 'Điều 1 khoản 24'],
  ['Lai Châu', 'Điều 1 khoản 24'],
  ['Điện Biên', 'Điều 1 khoản 24'],
  ['Sơn La', 'Điều 1 khoản 24'],
  ['Thanh Hóa', 'Điều 1 khoản 24'],
  ['Nghệ An', 'Điều 1 khoản 24'],
  ['Hà Tĩnh', 'Điều 1 khoản 24'],
  ['Quảng Ninh', 'Điều 1 khoản 24'],
];
