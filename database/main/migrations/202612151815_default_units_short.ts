import {
  defineMigration,
  type MigrationDefinition,
  type QueryAdapter,
} from '@nocobase/db';

/**
 * The default units of measure, cut from ERPNext's 239 to the 55 a Vietnamese business writes, and named by their standard symbol
 * (owner 2026-12-15: "sao nhiều cái lại thế?", "xentimet phải là cm chứ"). Symbols follow Nghị định 86/2012/NĐ-CP (Phụ lục I, III, IV,
 * V; Luật đo lường Điều 8 khoản 3). `202612151000_default_masters` stays as it ran. In order, for a company that has default units:
 * 1. renames the rows made by that migration that the new list keeps (Xentimét to cm, Kg to kg, Mét vuông to m²...), only when
 *    the name is still the one it made, and no other row already has the new name;
 * 2. deletes the rows it made that the new list drops, only when the name is still its own and no table refers to the row
 *    (`USES`); a unit a person made (an id not starting `default-uom-`) is never touched;
 * 3. adds the units of the list that are missing.
 * `down` puts the old names back, removes the units this added (when unused), and adds back the units it deleted. Self-contained:
 * the data are copies of server/catalogs/default-masters/data.ts and of the old list; nothing is imported.
 */

/** name, category, symbol, CEFACT common code, whole numbers only: the list `202612151000_default_masters` installed. */
const OLD_UNITS: readonly (readonly [string, string | null, string, string, 0 | 1])[] = [['Abampe', 'Dòng điện', '', '', 0], ['Acre', 'Diện tích', '', '', 0], ['Acre (Mỹ)', 'Diện tích', '', '', 0], ['Ampe', 'Dòng điện', '', '', 0], ['Ampe giờ', 'Điện tích', '', '', 0], ['Ampe phút', 'Điện tích', '', '', 0], ['Ampe giây', 'Điện tích', '', '', 0], ['Are', 'Diện tích', '', '', 0], ['Diện tích', null, '', '', 0], ['Arshin', 'Chiều dài', '', '', 0], ['Atmôtphe', 'Áp suất', '', '', 0], ['Bar', 'Áp suất', '', '', 0], ['Barleycorn', 'Chiều dài', '', '', 0], ['Barrel (dầu)', 'Thể tích', '', '', 0], ['Barrel (bia)', 'Thể tích', '', '', 0], ['Biot', 'Dòng điện', '', '', 0], ['Hộp', null, '', 'BX', 1], ['Btu (IT)', 'Năng lượng', '', '', 0], ['Btu (trung bình)', 'Năng lượng', '', '', 0], ['Btu (nhiệt hoá)', 'Năng lượng', '', '', 0], ['Btu/giờ', 'Công suất', '', '', 0], ['Btu/phút', 'Công suất', '', '', 0], ['Btu/giây', 'Công suất', '', '', 0], ['Bushel (Anh)', 'Thể tích', '', '', 0], ['Bushel (Mỹ, khô)', 'Thể tích', '', '', 0], ['Caballería', 'Diện tích', '', '', 0], ['Cable', 'Chiều dài', '', '', 0], ['Cable (Anh)', 'Chiều dài', '', '', 0], ['Cable (Mỹ)', 'Chiều dài', '', '', 0], ['Calibre', 'Chiều dài', '', '', 0], ['Calo (thực phẩm)', 'Năng lượng', '', '', 0], ['Calo (IT)', 'Năng lượng', '', '', 0], ['Calo (trung bình)', 'Năng lượng', '', '', 0], ['Calo (nhiệt hoá)', 'Năng lượng', '', '', 0], ['Calo/giây', 'Công suất', '', '', 0], ['Carat', 'Khối lượng', '', '', 0], ['Độ C', 'Nhiệt độ', '', '', 0], ['Cental', 'Khối lượng', '', '', 0], ['Centiare', 'Diện tích', '', '', 0], ['Xentigam/lít', 'Mật độ', '', '', 0], ['Xentilít', 'Thể tích', '', '', 0], ['Xentimét', 'Chiều dài', 'cm', 'CMT', 0], ['Chain (khảo sát Mỹ)', 'Chiều dài', 'ch (US survey)', 'M49', 0], ['Culông', 'Điện tích', '', '', 0], ['Xentimét khối', 'Thể tích', '', '', 0], ['Đềximét khối', 'Thể tích', '', '', 0], ['Foot khối', 'Thể tích', 'ft³', 'FTQ', 0], ['Inch khối', 'Thể tích', 'in³', 'INQ', 0], ['Mét khối', 'Thể tích', 'm³', 'MTQ', 0], ['Milimét khối', 'Thể tích', '', '', 0], ['Yard khối', 'Thể tích', '', '', 0], ['Cup', 'Thể tích', '', '', 0], ['Chu kỳ/giây', 'Tần số và bước sóng', '', '', 0], ['Ngày', 'Thời gian', 'd', 'DAY', 0], ['Đềxigam/lít', 'Mật độ', '', '', 0], ['Đềxilít', 'Thể tích', '', '', 0], ['Đềximét', 'Chiều dài', 'dm', 'DMT', 0], ['Đềcagam/lít', 'Mật độ', '', '', 0], ['Dram', 'Khối lượng', '', '', 0], ['Dyne', 'Lực', '', '', 0], ['Đơn vị điện từ của điện tích (EMU)', 'Điện tích', '', '', 0], ['Đơn vị điện từ của dòng điện (EMU)', 'Dòng điện', '', '', 0], ['Ell (Anh)', 'Chiều dài', '', '', 0], ['Em (Pica)', 'Chiều dài', '', '', 0], ['Erg', 'Năng lượng', '', '', 0], ['Độ F', 'Nhiệt độ', '', '', 0], ['Faraday', 'Điện tích', '', '', 0], ['Fathom', 'Chiều dài', '', '', 0], ['Ounce chất lỏng (Anh)', 'Thể tích', '', '', 0], ['Ounce chất lỏng (Mỹ)', 'Thể tích', '', '', 0], ['Foot', 'Chiều dài', 'ft', 'FOT', 0], ['Foot cột nước', 'Áp suất', '', '', 0], ['Foot/phút', 'Tốc độ', '', '', 0], ['Foot/giây', 'Tốc độ', '', '', 0], ['Furlong', 'Chiều dài', 'fur', 'M50', 0], ['Gallon (Anh)', 'Thể tích', '', '', 0], ['Gallon khô (Mỹ)', 'Thể tích', '', '', 0], ['Gallon lỏng (Mỹ)', 'Thể tích', '', '', 0], ['Gamma', 'Cảm ứng từ', '', '', 0], ['Gauss', 'Cảm ứng từ', '', '', 0], ['Grain', 'Khối lượng', '', '', 0], ['Grain/foot khối', 'Mật độ', '', '', 0], ['Grain/gallon (Anh)', 'Mật độ', '', '', 0], ['Grain/gallon (Mỹ)', 'Mật độ', '', '', 0], ['Gam', 'Khối lượng', 'g', 'GRM', 0], ['Gam-lực', 'Lực', '', '', 0], ['Gam/xentimét khối', 'Mật độ', '', '', 0], ['Gam/mét khối', 'Mật độ', 'g/m³', 'A93', 0], ['Gam/milimét khối', 'Mật độ', '', '', 0], ['Gam/lít', 'Mật độ', 'g/l', 'GL', 0], ['Hand', 'Chiều dài', '', '', 0], ['Héc-ta', 'Diện tích', '', '', 0], ['Héctôgam/lít', 'Mật độ', '', '', 0], ['Héctômét', 'Chiều dài', '', '', 0], ['Héctôpascal', 'Áp suất', '', '', 0], ['Héc', 'Tần số và bước sóng', '', '', 0], ['Mã lực', 'Công suất', '', '', 0], ['Mã lực giờ', 'Năng lượng', '', '', 0], ['Giờ', 'Thời gian', '', 'HUR', 0], ['Hundredweight (Anh)', 'Khối lượng', '', '', 0], ['Hundredweight (Mỹ)', 'Khối lượng', '', '', 0], ['Inch cột nước', 'Áp suất', '', '', 0], ['Inch', 'Chiều dài', '', '', 0], ['Inch pound-lực', 'Năng lượng', '', '', 0], ['Inch/phút', 'Tốc độ', '', '', 0], ['Inch/giây', 'Tốc độ', '', '', 0], ['Inch thuỷ ngân', 'Áp suất', '', '', 0], ['Jun', 'Năng lượng', '', '', 0], ['Jun/mét', 'Lực', '', '', 0], ['Kelvin', 'Nhiệt độ', '', '', 0], ['Kg', 'Khối lượng', '', '', 0], ['Kiloampe', 'Dòng điện', '', '', 0], ['Kilôcalo', 'Năng lượng', '', '', 0], ['Kilôculông', 'Điện tích', '', '', 0], ['Kilôgam-lực', 'Lực', '', '', 0], ['Kilôgam/xentimét khối', 'Mật độ', '', '', 0], ['Kilôgam/mét khối', 'Mật độ', '', '', 0], ['Kilôgam/lít', 'Mật độ', '', '', 0], ['Kilôhéc', 'Tần số và bước sóng', '', '', 0], ['Kilôjun', 'Năng lượng', '', '', 0], ['Kilômét', 'Chiều dài', 'km', 'KMT', 0], ['Km/giờ', 'Tốc độ', 'km/h', 'KMH', 0], ['Kilôpascal', 'Áp suất', '', '', 0], ['Kilopond', 'Lực', '', '', 0], ['Kilôpound-lực', 'Lực', '', '', 0], ['Kilôoát', 'Công suất', '', '', 0], ['Kilôoát giờ', 'Năng lượng', '', '', 0], ['Kip', 'Khối lượng', '', '', 0], ['Knot', 'Tốc độ', '', '', 0], ['Link', 'Chiều dài', '', '', 0], ['Lít', 'Thể tích', 'l', 'LTR', 0], ['Lít-atmôtphe', 'Năng lượng', '', '', 0], ['Mêgaculông', 'Điện tích', '', '', 0], ['Mêgagam/lít', 'Mật độ', '', '', 0], ['Mêgahéc', 'Tần số và bước sóng', '', '', 0], ['Mêgajun', 'Năng lượng', 'MJ', '3B', 0], ['Mêgaoát', 'Công suất', '', '', 0], ['Mét', 'Chiều dài', '', 'MTR', 0], ['Mét cột nước', 'Áp suất', '', '', 0], ['Mét/giây', 'Tốc độ', 'm/s', 'MTS', 0], ['Micrôbar', 'Áp suất', 'µbar', 'B85', 0], ['Micrôgam', 'Khối lượng', 'µg', 'MC', 0], ['Micrôgam/lít', 'Mật độ', 'µg/l', 'H29', 0], ['Micrômét', 'Chiều dài', 'µm', '4H', 0], ['Micrôgiây', 'Thời gian', 'µs', 'B98', 0], ['Dặm', 'Chiều dài', 'mile', 'SMI', 0], ['Hải lý', 'Chiều dài', 'n mile', 'NMI', 0], ['Dặm/giờ', 'Tốc độ', 'mile/h', 'HM', 0], ['Dặm/phút', 'Tốc độ', 'mi/min', 'M57', 0], ['Dặm/giây', 'Tốc độ', 'mi/s', 'M58', 0], ['Milibar', 'Áp suất', 'mbar', 'MBR', 0], ['Miliampe', 'Dòng điện', '', '', 0], ['Miliculông', 'Điện tích', '', '', 0], ['Miligam', 'Khối lượng', '', '', 0], ['Miligam/xentimét khối', 'Mật độ', '', '', 0], ['Miligam/mét khối', 'Mật độ', '', '', 0], ['Miligam/milimét khối', 'Mật độ', '', '', 0], ['Miligam/lít', 'Mật độ', '', '', 0], ['Milihéc', 'Tần số và bước sóng', '', '', 0], ['Mililít', 'Thể tích', 'ml', 'MLT', 0], ['Milimét', 'Chiều dài', '', '', 0], ['Milimét thuỷ ngân', 'Áp suất', '', '', 0], ['Milimét cột nước', 'Áp suất', '', '', 0], ['Miligiây', 'Thời gian', '', '', 0], ['Phút', 'Thời gian', '', 'MIN', 0], ['Nanoculông', 'Điện tích', '', '', 0], ['Nanôgam/lít', 'Mật độ', '', '', 0], ['Nanôhéc', 'Tần số và bước sóng', '', '', 0], ['Nanômét', 'Chiều dài', '', '', 0], ['Nanôgiây', 'Thời gian', '', '', 0], ['Niutơn', 'Lực', '', '', 0], ['Cái', null, '', 'C62', 1], ['Ounce', 'Khối lượng', '', '', 0], ['Ounce-lực', 'Lực', '', '', 0], ['Ounce/foot khối', 'Mật độ', '', '', 0], ['Ounce/inch khối', 'Mật độ', '', '', 0], ['Ounce/gallon (Anh)', 'Mật độ', '', '', 0], ['Ounce/gallon (Mỹ)', 'Mật độ', '', '', 0], ['Đôi', null, '', '', 1], ['Phần triệu', 'Nông nghiệp', '', '', 0], ['Pascal', 'Áp suất', '', '', 0], ['Peck (Anh)', null, 'pk (UK)', 'L43', 0], ['Peck (Mỹ)', null, 'pk (US)', 'G23', 0], ['Phần trăm', 'Nông nghiệp', '', '', 0], ['Pint (Anh)', 'Thể tích', 'pt (UK)', 'PTI', 0], ['Pint (Mỹ)', null, 'pt (US)', 'PT', 0], ['Pint khô (Mỹ)', 'Thể tích', 'pt (US dry)', 'L61', 0], ['Pint lỏng (Mỹ)', 'Thể tích', '', '', 0], ['Pond', 'Lực', '', '', 0], ['Pood', 'Khối lượng', '', '', 0], ['Pound', 'Khối lượng', 'lb', 'LBR', 0], ['Pound-lực', 'Lực', '', '', 0], ['Pound/foot khối', 'Mật độ', '', '', 0], ['Pound/inch khối', 'Mật độ', '', '', 0], ['Pound/yard khối', 'Mật độ', '', '', 0], ['Pound/gallon (Anh)', 'Mật độ', '', '', 0], ['Pound/gallon (Mỹ)', 'Mật độ', '', '', 0], ['Poundal', 'Lực', '', '', 0], ['Psi/1000 foot', 'Mật độ', '', '', 0], ['Quart (Anh)', 'Thể tích', '', '', 0], ['Quart khô (Mỹ)', 'Thể tích', '', '', 0], ['Quart lỏng (Mỹ)', 'Thể tích', '', '', 0], ['Tạ', 'Khối lượng', '', '', 0], ['Rod', 'Chiều dài', '', '', 0], ['Sazhen', 'Chiều dài', '', '', 0], ['Giây', 'Thời gian', '', 'SEC', 0], ['Bộ', null, '', 'SX', 1], ['Slug', 'Khối lượng', '', '', 0], ['Slug/foot khối', 'Mật độ', '', '', 0], ['Xentimét vuông', 'Diện tích', 'cm²', 'CMK', 0], ['Foot vuông', 'Diện tích', 'ft²', 'FTK', 0], ['Inch vuông', 'Diện tích', 'in²', 'INK', 0], ['Kilômét vuông', 'Diện tích', 'km²', 'KMK', 0], ['Mét vuông', 'Diện tích', 'm²', 'MTK', 0], ['Dặm vuông', 'Diện tích', 'mi²', 'MIK', 0], ['Yard vuông', 'Diện tích', 'yd²', 'YDK', 0], ['Stone', 'Khối lượng', '', '', 0], ['Muỗng canh (Mỹ)', 'Thể tích', '', '', 0], ['Muỗng cà phê', 'Thể tích', '', '', 0], ['Atmôtphe kỹ thuật', 'Áp suất', '', '', 0], ['Tesla', 'Cảm ứng từ', '', '', 0], ['Tấn dài/yard khối', 'Mật độ', '', '', 0], ['Tấn ngắn/yard khối', 'Mật độ', '', '', 0], ['Tấn-lực (Anh)', 'Lực', '', '', 0], ['Tấn-lực (Mỹ)', 'Lực', '', '', 0], ['Tấn', 'Khối lượng', 't', 'TNE', 0], ['Tấn-lực (hệ mét)', 'Lực', '', '', 0], ['Torr', 'Áp suất', '', '', 0], ['Đơn vị', null, '', 'C62', 1], ['Vara', 'Chiều dài', '', '', 0], ['Versta', 'Chiều dài', '', '', 0], ['Vôn-ampe', 'Công suất', '', '', 0], ['Oát', 'Công suất', '', '', 0], ['Oát giờ', 'Năng lượng', '', '', 0], ['Bước sóng tính bằng gigamét', 'Tần số và bước sóng', '', '', 0], ['Bước sóng tính bằng kilômét', 'Tần số và bước sóng', '', '', 0], ['Bước sóng tính bằng mêgamét', 'Tần số và bước sóng', '', '', 0], ['Tuần', 'Thời gian', 'wk', 'WEE', 0], ['Yard', 'Chiều dài', 'yd', 'YRD', 0], ['Chiếc', null, '', '', 1], ['Thùng', null, '', '', 1], ['Bao', null, '', '', 1], ['Kiện', null, '', '', 1], ['Cuộn', null, '', '', 1], ['Tấm', null, '', '', 1], ['Cây', null, '', '', 1], ['Chai', null, '', '', 1], ['Lon', null, '', '', 1], ['Gói', null, '', '', 1], ['Lạng', null, '', '', 0]];

/** name, category, symbol, CEFACT common code, whole numbers only, search words: the new list. */
const NEW_UNITS: readonly (readonly [string, string | null, string, string, 0 | 1, string])[] = [
  ['kg', 'Khối lượng', 'kg', 'KGM', 0, 'kilôgam kilogram ký cân'],
  ['g', 'Khối lượng', 'g', 'GRM', 0, 'gam gram'],
  ['mg', 'Khối lượng', 'mg', 'MGM', 0, 'miligam milligram'],
  ['tấn', 'Khối lượng', 't', 'TNE', 0, 'tấn ton'],
  ['tạ', 'Khối lượng', '', '', 0, 'tạ 100 kg'],
  ['yến', 'Khối lượng', '', '', 0, 'yến 10 kg'],
  ['lạng', 'Khối lượng', '', '', 0, 'lạng 100 g'],
  ['lượng', 'Khối lượng', '', '', 0, 'lượng cây vàng bạc'],
  ['chỉ', 'Khối lượng', '', '', 0, 'chỉ đồng cân vàng bạc'],
  ['m', 'Chiều dài', 'm', 'MTR', 0, 'mét met'],
  ['cm', 'Chiều dài', 'cm', 'CMT', 0, 'xentimét xentimet centimet'],
  ['mm', 'Chiều dài', 'mm', 'MMT', 0, 'milimét milimet'],
  ['km', 'Chiều dài', 'km', 'KMT', 0, 'kilômét kilomet'],
  ['m²', 'Diện tích', 'm²', 'MTK', 0, 'mét vuông met vuong m2'],
  ['cm²', 'Diện tích', 'cm²', 'CMK', 0, 'xentimét vuông cm2'],
  ['km²', 'Diện tích', 'km²', 'KMK', 0, 'kilômét vuông km2'],
  ['ha', 'Diện tích', 'ha', 'HEC', 0, 'héc-ta hécta hecta'],
  ['L', 'Thể tích', 'L', 'LTR', 0, 'lít lit liter'],
  ['mL', 'Thể tích', 'mL', 'MLT', 0, 'mililít mililit'],
  ['m³', 'Thể tích', 'm³', 'MTQ', 0, 'mét khối met khoi m3 khối'],
  ['giờ', 'Thời gian', 'h', 'HUR', 0, 'giờ hour'],
  ['phút', 'Thời gian', 'min', 'MIN', 0, 'phút minute'],
  ['giây', 'Thời gian', 's', 'SEC', 0, 'giây second'],
  ['ngày', 'Thời gian', 'd', 'DAY', 0, 'ngày day'],
  ['tuần', 'Thời gian', '', 'WEE', 0, 'tuần week'],
  ['tháng', 'Thời gian', '', 'MON', 0, 'tháng month'],
  ['năm', 'Thời gian', '', 'ANN', 0, 'năm year'],
  ['kW • h', 'Năng lượng', 'kW • h', 'KWH', 0, 'kilôoát giờ kilowatt giờ kwh số điện'],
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

/** The old name of a unit the new list keeps under a symbol. */
const RENAMES: readonly (readonly [string, string])[] = [
  ['Kg', 'kg'],
  ['Gam', 'g'],
  ['Miligam', 'mg'],
  ['Tấn', 'tấn'],
  ['Tạ', 'tạ'],
  ['Lạng', 'lạng'],
  ['Mét', 'm'],
  ['Xentimét', 'cm'],
  ['Milimét', 'mm'],
  ['Kilômét', 'km'],
  ['Mét vuông', 'm²'],
  ['Xentimét vuông', 'cm²'],
  ['Kilômét vuông', 'km²'],
  ['Héc-ta', 'ha'],
  ['Lít', 'L'],
  ['Mililít', 'mL'],
  ['Mét khối', 'm³'],
  ['Giờ', 'giờ'],
  ['Phút', 'phút'],
  ['Giây', 'giây'],
  ['Ngày', 'ngày'],
  ['Tuần', 'tuần'],
  ['Kilôoát giờ', 'kW • h'],
];

const UOM_CATEGORY_NAMES: readonly string[] = ['Dòng điện', 'Diện tích', 'Điện tích', 'Chiều dài', 'Áp suất', 'Thể tích', 'Năng lượng', 'Công suất', 'Khối lượng', 'Nhiệt độ', 'Mật độ', 'Tần số và bước sóng', 'Thời gian', 'Lực', 'Tốc độ', 'Cảm ứng từ', 'Nông nghiệp'];

/** Where a unit is named: [table, column] (the tables have no foreign key; the same list as `202612151000_default_masters`). */
const USES: readonly (readonly [string, string])[] = [
  ['assetCapitalizationServiceItems', 'uom'],
  ['items', 'uom'],
  ['purchaseInvoiceItems', 'stockUom'],
  ['purchaseInvoiceItems', 'uom'],
  ['salesInvoiceItems', 'stockUom'],
  ['salesInvoiceItems', 'uom'],
  ['stockSettings', 'stockUom'],
];

const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

/** The slug of a name; "m²" and "m³" keep their digit so they do not take the id of "m". */
const slug = (text: string): string =>
  normal(text)
    .replace(/²/gu, '2')
    .replace(/³/gu, '3')
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');

const unitId = (name: string): string => `default-uom-${slug(name)}`.slice(0, 64);

const searchOf = (name: string, extra: readonly string[]): string =>
  `|${[name, name, ...extra].map(normal).join('|')}|`;

interface UnitRow {
  readonly id: string;
  readonly name: string;
  readonly code: string | null;
  readonly symbol: string | null;
  readonly commonCode: string | null;
}

const columns = ['id', 'name', 'code', 'symbol', 'commonCode'];

const orNull = (text: string): string | null => (text === '' ? null : text);

/** Whether a stored value is the one this migration expects: an empty text is stored as null. */
const same = (stored: string | null, expected: string): boolean =>
  (stored ?? '') === expected;

async function unitRows(query: QueryAdapter): Promise<UnitRow[]> {
  const rows = await query.selectFrom('uoms').select(columns).execute<UnitRow>();
  return rows.filter((row) => row.id.startsWith('default-uom-'));
}

/** The ids of `ids` that a table names. */
async function usedUnits(query: QueryAdapter, ids: readonly string[]): Promise<Set<string>> {
  const used = new Set<string>();
  for (let from = 0; from < ids.length; from += 200) {
    const slice = ids.slice(from, from + 200);
    for (const [table, column] of USES) {
      const found = await query.selectFrom(table).select(column).where(column, 'in', slice).execute<Record<string, string>>();
      for (const row of found) used.add(row[column]);
    }
  }
  return used;
}

async function categoryIds(query: QueryAdapter, now: Date): Promise<Map<string, string>> {
  const rows = await query.selectFrom('uomCategories').select(['id', 'name']).execute<{ id: string; name: string }>();
  const ids = new Map(rows.map((row) => [row.name, row.id]));
  for (const name of UOM_CATEGORY_NAMES) {
    if (ids.has(name)) continue;
    const id = `default-uomcat-${slug(name)}`.slice(0, 64);
    await query
      .insertInto('uomCategories')
      .values({ id, code: name.slice(0, 100), active: true, name, searchText: searchOf(name, []), createdAt: now, updatedAt: now })
      .execute();
    ids.set(name, id);
  }
  return ids;
}

async function insertUnit(
  query: QueryAdapter,
  categories: Map<string, string>,
  unit: readonly [string, string | null, string, string, 0 | 1, string?],
  now: Date,
): Promise<void> {
  const [name, category, symbol, commonCode, whole, words] = unit;
  await query
    .insertInto('uoms')
    .values({
      id: unitId(name),
      code: name.slice(0, 100),
      active: true,
      name,
      searchText: searchOf(name, words === undefined ? [symbol, commonCode] : [symbol, commonCode, words]),
      createdAt: now,
      updatedAt: now,
      wholeNumber: whole === 1,
      symbol: orNull(symbol),
      commonCode: orNull(commonCode),
      description: null,
      category: category ? (categories.get(category) ?? null) : null,
    })
    .execute();
}

const oldByName = new Map(OLD_UNITS.map((unit) => [unit[0], unit]));
const newByName = new Map(NEW_UNITS.map((unit) => [unit[0], unit]));

/** The id a unit of the new list has in a company that already had the old list. */
const keptId = (newName: string): string => {
  const renamed = RENAMES.find(([, to]) => to === newName);
  return unitId(renamed ? renamed[0] : newName);
};

/** Renames one row; `from` is what it holds now, `to` what it takes. Only the fields still equal to `from`'s are changed. */
async function rename(
  query: QueryAdapter,
  row: UnitRow,
  from: readonly [string, string | null, string, string, 0 | 1, string?],
  to: readonly [string, string | null, string, string, 0 | 1, string?],
  now: Date,
): Promise<void> {
  const values: Record<string, unknown> = {
    name: to[0],
    // The old list's search text has no search words: build it exactly as it did.
    searchText: searchOf(to[0], to[5] === undefined ? [to[2], to[3]] : [to[2], to[3], to[5]]),
    updatedAt: now,
  };
  if (row.code === from[0]) values.code = to[0].slice(0, 100);
  if (same(row.symbol, from[2])) values.symbol = orNull(to[2]);
  if (same(row.commonCode, from[3])) values.commonCode = orNull(to[3]);
  await query.updateTable('uoms').set(values).where('id', '=', row.id).execute();
}

const migration: MigrationDefinition = defineMigration({
  name: '202612151815_default_units_short',
  async up({ query }) {
    const now = new Date();
    let rows = await unitRows(query);
    // A company with no default unit (not declared yet) gets the list when it is declared.
    if (!rows.length) return;
    const everyName = new Set((await query.selectFrom('uoms').select('name').execute<{ name: string }>()).map((row) => row.name));

    // 1. Renames.
    for (const [oldName, newName] of RENAMES) {
      const row = rows.find((candidate) => candidate.id === unitId(oldName));
      if (!row || row.name !== oldName || everyName.has(newName)) continue;
      await rename(query, row, oldByName.get(oldName) as (typeof OLD_UNITS)[number], newByName.get(newName) as (typeof NEW_UNITS)[number], now);
      everyName.delete(oldName);
      everyName.add(newName);
    }

    // 2. Deletes: a default unit the new list drops, still with the name it was made with, that nothing refers to.
    rows = await unitRows(query);
    const kept = new Set(NEW_UNITS.map((unit) => keptId(unit[0])));
    const drop = rows.filter((row) => {
      const was = OLD_UNITS.find((unit) => unitId(unit[0]) === row.id);
      return was !== undefined && was[0] === row.name && !kept.has(row.id);
    });
    const used = await usedUnits(query, drop.map((row) => row.id));
    const free = drop.filter((row) => !used.has(row.id)).map((row) => row.id);
    for (let from = 0; from < free.length; from += 200)
      await query.deleteFrom('uoms').where('id', 'in', free.slice(from, from + 200)).execute();

    // 3. Adds.
    const have = new Set((await query.selectFrom('uoms').select(['id', 'name']).execute<{ id: string; name: string }>()).flatMap((row) => [row.name, `id:${row.id}`]));
    const categories = await categoryIds(query, now);
    for (const unit of NEW_UNITS) {
      if (have.has(unit[0]) || have.has(`id:${unitId(unit[0])}`)) continue;
      await insertUnit(query, categories, unit, now);
    }
  },
  async down({ query }) {
    const now = new Date();
    if (!(await unitRows(query)).length) return;
    const everyName = new Set((await query.selectFrom('uoms').select('name').execute<{ name: string }>()).map((row) => row.name));

    // Names back (only a row still holding the new name, and no row already holding the old one).
    let rows = await unitRows(query);
    for (const [oldName, newName] of RENAMES) {
      const row = rows.find((candidate) => candidate.id === unitId(oldName));
      if (!row || row.name !== newName || everyName.has(oldName)) continue;
      await rename(query, row, newByName.get(newName) as (typeof NEW_UNITS)[number], oldByName.get(oldName) as (typeof OLD_UNITS)[number], now);
      everyName.delete(newName);
      everyName.add(oldName);
    }

    // The units this added, when nothing refers to them and they are still as made.
    rows = await unitRows(query);
    const mine = rows.filter((row) => newByName.has(row.name) && !oldByName.has(row.name) && row.id === unitId(row.name));
    const used = await usedUnits(query, mine.map((row) => row.id));
    const free = mine.filter((row) => !used.has(row.id)).map((row) => row.id);
    for (let from = 0; from < free.length; from += 200)
      await query.deleteFrom('uoms').where('id', 'in', free.slice(from, from + 200)).execute();

    // The units it deleted.
    const have = new Set((await query.selectFrom('uoms').select(['id', 'name']).execute<{ id: string; name: string }>()).flatMap((row) => [row.name, `id:${row.id}`]));
    const categories = await categoryIds(query, now);
    for (const unit of OLD_UNITS) {
      if (have.has(unit[0]) || have.has(`id:${unitId(unit[0])}`)) continue;
      await insertUnit(query, categories, unit, now);
    }
  },
});

export default migration;
