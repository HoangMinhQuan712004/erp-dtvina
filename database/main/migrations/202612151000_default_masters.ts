import {
  defineMigration,
  type MigrationDefinition,
  type QueryAdapter,
} from '@nocobase/db';

/**
 * The default masters ERPNext installs with a company and the app dropped, plus the Vietnamese lists ERPNext lacks
 * (docs/design/du-lieu-mac-dinh.md, parts 2 and 4; owner's go-ahead 2026-12-15). For a company already declared (its chart of
 * accounts loaded) it adds: units of measure (ERPNext's 239 and the Vietnamese ones), the item, customer and supplier groups,
 * the territories (Việt Nam, the rest of the world, the 34 provinces of Nghị quyết 202/2025/QH15), the banks, the payment terms
 * and their templates, the warehouses, the standard price lists, the modes of payment (with the accounts of the company's chart)
 * and the 12 departments as top-level organisation units. A company not yet declared gets the same when it is declared
 * (server/accounting/setup.ts), so a new installation is not filled before its setup.
 *
 * Only rows missing by name are added; a row a person made or edited is never touched. Each row has a fixed id
 * (`default-<kind>-<slug>`) so `down` removes exactly the rows this made, and only those nothing refers to yet; a department keeps
 * its code as id, so `down` removes one only when its code and title are still the ones made here. The conversion factors
 * between units have no table yet and are not installed. Self-contained: the data and the code below are copies of
 * server/catalogs/default-masters/ as of this migration; nothing is imported.
 */


const UOM_CATEGORY_NAMES: readonly string[] = ['Dòng điện', 'Diện tích', 'Điện tích', 'Chiều dài', 'Áp suất', 'Thể tích', 'Năng lượng', 'Công suất', 'Khối lượng', 'Nhiệt độ', 'Mật độ', 'Tần số và bước sóng', 'Thời gian', 'Lực', 'Tốc độ', 'Cảm ứng từ', 'Nông nghiệp'];

/** name, category, symbol, CEFACT common code, whole numbers only. */
const UNITS: readonly (readonly [string, string | null, string, string, 0 | 1])[] = [['Abampe', 'Dòng điện', '', '', 0], ['Acre', 'Diện tích', '', '', 0], ['Acre (Mỹ)', 'Diện tích', '', '', 0], ['Ampe', 'Dòng điện', '', '', 0], ['Ampe giờ', 'Điện tích', '', '', 0], ['Ampe phút', 'Điện tích', '', '', 0], ['Ampe giây', 'Điện tích', '', '', 0], ['Are', 'Diện tích', '', '', 0], ['Diện tích', null, '', '', 0], ['Arshin', 'Chiều dài', '', '', 0], ['Atmôtphe', 'Áp suất', '', '', 0], ['Bar', 'Áp suất', '', '', 0], ['Barleycorn', 'Chiều dài', '', '', 0], ['Barrel (dầu)', 'Thể tích', '', '', 0], ['Barrel (bia)', 'Thể tích', '', '', 0], ['Biot', 'Dòng điện', '', '', 0], ['Hộp', null, '', 'BX', 1], ['Btu (IT)', 'Năng lượng', '', '', 0], ['Btu (trung bình)', 'Năng lượng', '', '', 0], ['Btu (nhiệt hoá)', 'Năng lượng', '', '', 0], ['Btu/giờ', 'Công suất', '', '', 0], ['Btu/phút', 'Công suất', '', '', 0], ['Btu/giây', 'Công suất', '', '', 0], ['Bushel (Anh)', 'Thể tích', '', '', 0], ['Bushel (Mỹ, khô)', 'Thể tích', '', '', 0], ['Caballería', 'Diện tích', '', '', 0], ['Cable', 'Chiều dài', '', '', 0], ['Cable (Anh)', 'Chiều dài', '', '', 0], ['Cable (Mỹ)', 'Chiều dài', '', '', 0], ['Calibre', 'Chiều dài', '', '', 0], ['Calo (thực phẩm)', 'Năng lượng', '', '', 0], ['Calo (IT)', 'Năng lượng', '', '', 0], ['Calo (trung bình)', 'Năng lượng', '', '', 0], ['Calo (nhiệt hoá)', 'Năng lượng', '', '', 0], ['Calo/giây', 'Công suất', '', '', 0], ['Carat', 'Khối lượng', '', '', 0], ['Độ C', 'Nhiệt độ', '', '', 0], ['Cental', 'Khối lượng', '', '', 0], ['Centiare', 'Diện tích', '', '', 0], ['Xentigam/lít', 'Mật độ', '', '', 0], ['Xentilít', 'Thể tích', '', '', 0], ['Xentimét', 'Chiều dài', 'cm', 'CMT', 0], ['Chain (khảo sát Mỹ)', 'Chiều dài', 'ch (US survey)', 'M49', 0], ['Culông', 'Điện tích', '', '', 0], ['Xentimét khối', 'Thể tích', '', '', 0], ['Đềximét khối', 'Thể tích', '', '', 0], ['Foot khối', 'Thể tích', 'ft³', 'FTQ', 0], ['Inch khối', 'Thể tích', 'in³', 'INQ', 0], ['Mét khối', 'Thể tích', 'm³', 'MTQ', 0], ['Milimét khối', 'Thể tích', '', '', 0], ['Yard khối', 'Thể tích', '', '', 0], ['Cup', 'Thể tích', '', '', 0], ['Chu kỳ/giây', 'Tần số và bước sóng', '', '', 0], ['Ngày', 'Thời gian', 'd', 'DAY', 0], ['Đềxigam/lít', 'Mật độ', '', '', 0], ['Đềxilít', 'Thể tích', '', '', 0], ['Đềximét', 'Chiều dài', 'dm', 'DMT', 0], ['Đềcagam/lít', 'Mật độ', '', '', 0], ['Dram', 'Khối lượng', '', '', 0], ['Dyne', 'Lực', '', '', 0], ['Đơn vị điện từ của điện tích (EMU)', 'Điện tích', '', '', 0], ['Đơn vị điện từ của dòng điện (EMU)', 'Dòng điện', '', '', 0], ['Ell (Anh)', 'Chiều dài', '', '', 0], ['Em (Pica)', 'Chiều dài', '', '', 0], ['Erg', 'Năng lượng', '', '', 0], ['Độ F', 'Nhiệt độ', '', '', 0], ['Faraday', 'Điện tích', '', '', 0], ['Fathom', 'Chiều dài', '', '', 0], ['Ounce chất lỏng (Anh)', 'Thể tích', '', '', 0], ['Ounce chất lỏng (Mỹ)', 'Thể tích', '', '', 0], ['Foot', 'Chiều dài', 'ft', 'FOT', 0], ['Foot cột nước', 'Áp suất', '', '', 0], ['Foot/phút', 'Tốc độ', '', '', 0], ['Foot/giây', 'Tốc độ', '', '', 0], ['Furlong', 'Chiều dài', 'fur', 'M50', 0], ['Gallon (Anh)', 'Thể tích', '', '', 0], ['Gallon khô (Mỹ)', 'Thể tích', '', '', 0], ['Gallon lỏng (Mỹ)', 'Thể tích', '', '', 0], ['Gamma', 'Cảm ứng từ', '', '', 0], ['Gauss', 'Cảm ứng từ', '', '', 0], ['Grain', 'Khối lượng', '', '', 0], ['Grain/foot khối', 'Mật độ', '', '', 0], ['Grain/gallon (Anh)', 'Mật độ', '', '', 0], ['Grain/gallon (Mỹ)', 'Mật độ', '', '', 0], ['Gam', 'Khối lượng', 'g', 'GRM', 0], ['Gam-lực', 'Lực', '', '', 0], ['Gam/xentimét khối', 'Mật độ', '', '', 0], ['Gam/mét khối', 'Mật độ', 'g/m³', 'A93', 0], ['Gam/milimét khối', 'Mật độ', '', '', 0], ['Gam/lít', 'Mật độ', 'g/l', 'GL', 0], ['Hand', 'Chiều dài', '', '', 0], ['Héc-ta', 'Diện tích', '', '', 0], ['Héctôgam/lít', 'Mật độ', '', '', 0], ['Héctômét', 'Chiều dài', '', '', 0], ['Héctôpascal', 'Áp suất', '', '', 0], ['Héc', 'Tần số và bước sóng', '', '', 0], ['Mã lực', 'Công suất', '', '', 0], ['Mã lực giờ', 'Năng lượng', '', '', 0], ['Giờ', 'Thời gian', '', 'HUR', 0], ['Hundredweight (Anh)', 'Khối lượng', '', '', 0], ['Hundredweight (Mỹ)', 'Khối lượng', '', '', 0], ['Inch cột nước', 'Áp suất', '', '', 0], ['Inch', 'Chiều dài', '', '', 0], ['Inch pound-lực', 'Năng lượng', '', '', 0], ['Inch/phút', 'Tốc độ', '', '', 0], ['Inch/giây', 'Tốc độ', '', '', 0], ['Inch thuỷ ngân', 'Áp suất', '', '', 0], ['Jun', 'Năng lượng', '', '', 0], ['Jun/mét', 'Lực', '', '', 0], ['Kelvin', 'Nhiệt độ', '', '', 0], ['Kg', 'Khối lượng', '', '', 0], ['Kiloampe', 'Dòng điện', '', '', 0], ['Kilôcalo', 'Năng lượng', '', '', 0], ['Kilôculông', 'Điện tích', '', '', 0], ['Kilôgam-lực', 'Lực', '', '', 0], ['Kilôgam/xentimét khối', 'Mật độ', '', '', 0], ['Kilôgam/mét khối', 'Mật độ', '', '', 0], ['Kilôgam/lít', 'Mật độ', '', '', 0], ['Kilôhéc', 'Tần số và bước sóng', '', '', 0], ['Kilôjun', 'Năng lượng', '', '', 0], ['Kilômét', 'Chiều dài', 'km', 'KMT', 0], ['Km/giờ', 'Tốc độ', 'km/h', 'KMH', 0], ['Kilôpascal', 'Áp suất', '', '', 0], ['Kilopond', 'Lực', '', '', 0], ['Kilôpound-lực', 'Lực', '', '', 0], ['Kilôoát', 'Công suất', '', '', 0], ['Kilôoát giờ', 'Năng lượng', '', '', 0], ['Kip', 'Khối lượng', '', '', 0], ['Knot', 'Tốc độ', '', '', 0], ['Link', 'Chiều dài', '', '', 0], ['Lít', 'Thể tích', 'l', 'LTR', 0], ['Lít-atmôtphe', 'Năng lượng', '', '', 0], ['Mêgaculông', 'Điện tích', '', '', 0], ['Mêgagam/lít', 'Mật độ', '', '', 0], ['Mêgahéc', 'Tần số và bước sóng', '', '', 0], ['Mêgajun', 'Năng lượng', 'MJ', '3B', 0], ['Mêgaoát', 'Công suất', '', '', 0], ['Mét', 'Chiều dài', '', 'MTR', 0], ['Mét cột nước', 'Áp suất', '', '', 0], ['Mét/giây', 'Tốc độ', 'm/s', 'MTS', 0], ['Micrôbar', 'Áp suất', 'µbar', 'B85', 0], ['Micrôgam', 'Khối lượng', 'µg', 'MC', 0], ['Micrôgam/lít', 'Mật độ', 'µg/l', 'H29', 0], ['Micrômét', 'Chiều dài', 'µm', '4H', 0], ['Micrôgiây', 'Thời gian', 'µs', 'B98', 0], ['Dặm', 'Chiều dài', 'mile', 'SMI', 0], ['Hải lý', 'Chiều dài', 'n mile', 'NMI', 0], ['Dặm/giờ', 'Tốc độ', 'mile/h', 'HM', 0], ['Dặm/phút', 'Tốc độ', 'mi/min', 'M57', 0], ['Dặm/giây', 'Tốc độ', 'mi/s', 'M58', 0], ['Milibar', 'Áp suất', 'mbar', 'MBR', 0], ['Miliampe', 'Dòng điện', '', '', 0], ['Miliculông', 'Điện tích', '', '', 0], ['Miligam', 'Khối lượng', '', '', 0], ['Miligam/xentimét khối', 'Mật độ', '', '', 0], ['Miligam/mét khối', 'Mật độ', '', '', 0], ['Miligam/milimét khối', 'Mật độ', '', '', 0], ['Miligam/lít', 'Mật độ', '', '', 0], ['Milihéc', 'Tần số và bước sóng', '', '', 0], ['Mililít', 'Thể tích', 'ml', 'MLT', 0], ['Milimét', 'Chiều dài', '', '', 0], ['Milimét thuỷ ngân', 'Áp suất', '', '', 0], ['Milimét cột nước', 'Áp suất', '', '', 0], ['Miligiây', 'Thời gian', '', '', 0], ['Phút', 'Thời gian', '', 'MIN', 0], ['Nanoculông', 'Điện tích', '', '', 0], ['Nanôgam/lít', 'Mật độ', '', '', 0], ['Nanôhéc', 'Tần số và bước sóng', '', '', 0], ['Nanômét', 'Chiều dài', '', '', 0], ['Nanôgiây', 'Thời gian', '', '', 0], ['Niutơn', 'Lực', '', '', 0], ['Cái', null, '', 'C62', 1], ['Ounce', 'Khối lượng', '', '', 0], ['Ounce-lực', 'Lực', '', '', 0], ['Ounce/foot khối', 'Mật độ', '', '', 0], ['Ounce/inch khối', 'Mật độ', '', '', 0], ['Ounce/gallon (Anh)', 'Mật độ', '', '', 0], ['Ounce/gallon (Mỹ)', 'Mật độ', '', '', 0], ['Đôi', null, '', '', 1], ['Phần triệu', 'Nông nghiệp', '', '', 0], ['Pascal', 'Áp suất', '', '', 0], ['Peck (Anh)', null, 'pk (UK)', 'L43', 0], ['Peck (Mỹ)', null, 'pk (US)', 'G23', 0], ['Phần trăm', 'Nông nghiệp', '', '', 0], ['Pint (Anh)', 'Thể tích', 'pt (UK)', 'PTI', 0], ['Pint (Mỹ)', null, 'pt (US)', 'PT', 0], ['Pint khô (Mỹ)', 'Thể tích', 'pt (US dry)', 'L61', 0], ['Pint lỏng (Mỹ)', 'Thể tích', '', '', 0], ['Pond', 'Lực', '', '', 0], ['Pood', 'Khối lượng', '', '', 0], ['Pound', 'Khối lượng', 'lb', 'LBR', 0], ['Pound-lực', 'Lực', '', '', 0], ['Pound/foot khối', 'Mật độ', '', '', 0], ['Pound/inch khối', 'Mật độ', '', '', 0], ['Pound/yard khối', 'Mật độ', '', '', 0], ['Pound/gallon (Anh)', 'Mật độ', '', '', 0], ['Pound/gallon (Mỹ)', 'Mật độ', '', '', 0], ['Poundal', 'Lực', '', '', 0], ['Psi/1000 foot', 'Mật độ', '', '', 0], ['Quart (Anh)', 'Thể tích', '', '', 0], ['Quart khô (Mỹ)', 'Thể tích', '', '', 0], ['Quart lỏng (Mỹ)', 'Thể tích', '', '', 0], ['Tạ', 'Khối lượng', '', '', 0], ['Rod', 'Chiều dài', '', '', 0], ['Sazhen', 'Chiều dài', '', '', 0], ['Giây', 'Thời gian', '', 'SEC', 0], ['Bộ', null, '', 'SX', 1], ['Slug', 'Khối lượng', '', '', 0], ['Slug/foot khối', 'Mật độ', '', '', 0], ['Xentimét vuông', 'Diện tích', 'cm²', 'CMK', 0], ['Foot vuông', 'Diện tích', 'ft²', 'FTK', 0], ['Inch vuông', 'Diện tích', 'in²', 'INK', 0], ['Kilômét vuông', 'Diện tích', 'km²', 'KMK', 0], ['Mét vuông', 'Diện tích', 'm²', 'MTK', 0], ['Dặm vuông', 'Diện tích', 'mi²', 'MIK', 0], ['Yard vuông', 'Diện tích', 'yd²', 'YDK', 0], ['Stone', 'Khối lượng', '', '', 0], ['Muỗng canh (Mỹ)', 'Thể tích', '', '', 0], ['Muỗng cà phê', 'Thể tích', '', '', 0], ['Atmôtphe kỹ thuật', 'Áp suất', '', '', 0], ['Tesla', 'Cảm ứng từ', '', '', 0], ['Tấn dài/yard khối', 'Mật độ', '', '', 0], ['Tấn ngắn/yard khối', 'Mật độ', '', '', 0], ['Tấn-lực (Anh)', 'Lực', '', '', 0], ['Tấn-lực (Mỹ)', 'Lực', '', '', 0], ['Tấn', 'Khối lượng', 't', 'TNE', 0], ['Tấn-lực (hệ mét)', 'Lực', '', '', 0], ['Torr', 'Áp suất', '', '', 0], ['Đơn vị', null, '', 'C62', 1], ['Vara', 'Chiều dài', '', '', 0], ['Versta', 'Chiều dài', '', '', 0], ['Vôn-ampe', 'Công suất', '', '', 0], ['Oát', 'Công suất', '', '', 0], ['Oát giờ', 'Năng lượng', '', '', 0], ['Bước sóng tính bằng gigamét', 'Tần số và bước sóng', '', '', 0], ['Bước sóng tính bằng kilômét', 'Tần số và bước sóng', '', '', 0], ['Bước sóng tính bằng mêgamét', 'Tần số và bước sóng', '', '', 0], ['Tuần', 'Thời gian', 'wk', 'WEE', 0], ['Yard', 'Chiều dài', 'yd', 'YRD', 0], ['Chiếc', null, '', '', 1], ['Thùng', null, '', '', 1], ['Bao', null, '', '', 1], ['Kiện', null, '', '', 1], ['Cuộn', null, '', '', 1], ['Tấm', null, '', '', 1], ['Cây', null, '', '', 1], ['Chai', null, '', '', 1], ['Lon', null, '', '', 1], ['Gói', null, '', '', 1], ['Lạng', null, '', '', 0]];


/** short name (the record's name), full name, SWIFT, Napas BIN. */
const BANKS: readonly (readonly [string, string, string, string])[] = [['VietinBank', 'Ngân hàng TMCP Công thương Việt Nam', 'ICBVVNVX', '970415'], ['Vietcombank', 'Ngân hàng TMCP Ngoại Thương Việt Nam', 'BFTVVNVX', '970436'], ['BIDV', 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam', 'BIDVVNVX', '970418'], ['Agribank', 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam', 'VBAAVNVX', '970405'], ['OCB', 'Ngân hàng TMCP Phương Đông', 'ORCOVNVX', '970448'], ['MBBank', 'Ngân hàng TMCP Quân đội', 'MSCBVNVX', '970422'], ['Techcombank', 'Ngân hàng TMCP Kỹ thương Việt Nam', 'VTCBVNVX', '970407'], ['ACB', 'Ngân hàng TMCP Á Châu', 'ASCBVNVX', '970416'], ['VPBank', 'Ngân hàng TMCP Việt Nam Thịnh Vượng', 'VPBKVNVX', '970432'], ['TPBank', 'Ngân hàng TMCP Tiên Phong', 'TPBVVNVX', '970423'], ['Sacombank', 'Ngân hàng TMCP Sài Gòn Tài Lộc', 'SGTTVNVX', '970403'], ['HDBank', 'Ngân hàng TMCP Phát triển Thành phố Hồ Chí Minh', 'HDBCVNVX', '970437'], ['VietCapitalBank', 'Ngân hàng TMCP Bản Việt', 'VCBCVNVX', '970454'], ['SCB', 'Ngân hàng TMCP Sài Gòn', 'SACLVNVX', '970429'], ['VIB', 'Ngân hàng TMCP Quốc tế Việt Nam', 'VNIBVNVX', '970441'], ['SHB', 'Ngân hàng TMCP Sài Gòn - Hà Nội', 'SHBAVNVX', '970443'], ['Eximbank', 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam', 'EBVIVNVX', '970431'], ['MSB', 'Ngân hàng TMCP Hàng Hải', 'MCOBVNVX', '970426'], ['SaigonBank', 'Ngân hàng TMCP Sài Gòn Công Thương', 'SBITVNVX', '970400'], ['BacABank', 'Ngân hàng TMCP Bắc Á', 'NASCVNVX', '970409'], ['PVcomBank', 'Ngân hàng TMCP Đại Chúng Việt Nam', 'WBVNVNVX', '970412'], ['MBV', 'Ngân hàng TNHH MTV Việt Nam Hiện Đại', 'OCBKUS3M', '970414'], ['NCB', 'Ngân hàng TMCP Quốc Dân', 'NVBAVNVX', '970419'], ['ShinhanBank', 'Ngân hàng TNHH MTV Shinhan Việt Nam', 'SHBKVNVX', '970424'], ['ABBANK', 'Ngân hàng TMCP An Bình', 'ABBKVNVX', '970425'], ['VietABank', 'Ngân hàng TMCP Việt Á', 'VNACVNVX', '970427'], ['NamABank', 'Ngân hàng TMCP Nam Á', 'NAMAVNVX', '970428'], ['PGBank', 'Ngân hàng TMCP Thịnh vượng và Phát triển', 'PGBLVNVX', '970430'], ['VietBank', 'Ngân hàng TMCP Việt Nam Thương Tín', 'VNTTVNVX', '970433'], ['BaoVietBank', 'Ngân hàng TMCP Bảo Việt', 'BVBVVNVX', '970438'], ['SeABank', 'Ngân hàng TMCP Đông Nam Á', 'SEAVVNVX', '970440'], ['COOPBANK', 'Ngân hàng Hợp tác xã Việt Nam', '', '970446'], ['LPBank', 'Ngân hàng TMCP Lộc Phát Việt Nam', 'LVBKVNVX', '970449'], ['KienLongBank', 'Ngân hàng TMCP Kiên Long', 'KLBKVNVX', '970452'], ['KBank', 'Ngân hàng Đại chúng TNHH Kasikornbank', 'KASIVNVX', '668888'], ['KEBHANAHN', 'Ngân hàng KEB Hana – Chi nhánh Hà Nội', '', '970467'], ['CUBHCM', 'Ngân hàng Cathay United Bank – Chi nhánh Hồ Chí Minh', '', '168999'], ['KEBHanaHCM', 'Ngân hàng KEB Hana – Chi nhánh Thành phố Hồ Chí Minh', '', '970466'], ['VBSP', 'Ngân hàng Chính sách Xã hội', '', '999888'], ['ICBC', 'Ngân hàng Công thương Trung Quốc – Chi nhánh thành phố Hà Nội', '', '963669'], ['ESUN', 'Ngân hàng Thương mại TNHH E.SUN – Chi nhánh Đồng Nai (ESUNBANK)', '', '963686'], ['BSP', 'Ngân hàng SinoPac - Chi nhánh Thành phố Hồ Chí Minh', '', '970465'], ['BOCHK', 'Ngân hàng Bank of China (Hong Kong) Limited – Chi nhánh Hồ Chí Minh', '', '963688'], ['BNP HN', 'Ngân hàng BNP Paribas – Chi nhánh Hà Nội', '', '963668'], ['BIDC', 'Ngân hàng Đầu Tư Và Phát Triển Campuchia - Chi nhánh Hà Nội', '', '555666'], ['BNP HCM', 'Ngân hàng BNP Paribas – Chi nhánh Thành phố Hồ Chí Minh', '', '963666'], ['IndovinaBank', 'Ngân hàng TNHH Indovina', '', '970434'], ['CBBank', 'Ngân hàng Thương mại trách nhiệm hữu hạn một thành viên Ngoại thương Công nghệ số (Vietcombank Neo Limited)', 'GTBAVNVX', '970444'], ['CIMB', 'Ngân hàng TNHH MTV CIMB Việt Nam', 'CIBBVNVN', '422589'], ['DBSBank', 'DBS Bank Ltd - Chi nhánh Thành phố Hồ Chí Minh', 'DBSSVNVX', '796500'], ['GPBank', 'Ngân hàng Thương mại TNHH MTV Dầu Khí Toàn Cầu', 'GBNKVNVX', '970408'], ['HongLeong', 'Ngân hàng TNHH MTV Hong Leong Việt Nam', 'HLBBVNVX', '970442'], ['HSBC', 'Ngân hàng TNHH MTV HSBC (Việt Nam)', 'HSBCVNVX', '458761'], ['IBKHN', 'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh Hà Nội', '', '970455'], ['IBKHCM', 'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh TP. Hồ Chí Minh', '', '970456'], ['Citibank', 'Ngân hàng Citibank, N.A. - Chi nhánh Hà Nội', '', '533948'], ['Nonghyup', 'Ngân hàng Nonghyup - Chi nhánh Hà Nội', '', '801011'], ['PublicBank', 'Ngân hàng TNHH MTV Public Việt Nam', 'VIDPVNVX', '970439'], ['StandardChartered', 'Ngân hàng TNHH MTV Standard Chartered Bank Việt Nam', 'SCBLVNVX', '970410'], ['UnitedOverseas', 'Ngân hàng United Overseas - Chi nhánh TP. Hồ Chí Minh', '', '970458'], ['VRB', 'Ngân hàng Liên doanh Việt - Nga', '', '970421'], ['Woori', 'Ngân hàng TNHH MTV Woori Việt Nam', '', '970457'], ['KookminHN', 'Ngân hàng Kookmin - Chi nhánh Hà Nội', '', '970462'], ['KookminHCM', 'Ngân hàng Kookmin - Chi nhánh Thành phố Hồ Chí Minh', '', '970463']];

/** The 34 provincial units, without the prefix "Tỉnh" or "Thành phố" (as an address and the existing territories name them). */
const PROVINCES: readonly (readonly [string, string])[] = [['Hà Nội', 'Điều 1 khoản 24'], ['Hải Phòng', 'Điều 1 khoản 7'], ['Huế', 'Điều 1 khoản 24'], ['Đà Nẵng', 'Điều 1 khoản 10'], ['Cần Thơ', 'Điều 1 khoản 19'], ['Thành phố Hồ Chí Minh', 'Điều 1 khoản 16'], ['Tuyên Quang', 'Điều 1 khoản 1'], ['Lào Cai', 'Điều 1 khoản 2'], ['Thái Nguyên', 'Điều 1 khoản 3'], ['Phú Thọ', 'Điều 1 khoản 4'], ['Bắc Ninh', 'Điều 1 khoản 5'], ['Hưng Yên', 'Điều 1 khoản 6'], ['Ninh Bình', 'Điều 1 khoản 8'], ['Quảng Trị', 'Điều 1 khoản 9'], ['Quảng Ngãi', 'Điều 1 khoản 11'], ['Gia Lai', 'Điều 1 khoản 12'], ['Khánh Hòa', 'Điều 1 khoản 13'], ['Lâm Đồng', 'Điều 1 khoản 14'], ['Đắk Lắk', 'Điều 1 khoản 15'], ['Đồng Nai', 'Điều 1 khoản 17'], ['Tây Ninh', 'Điều 1 khoản 18'], ['Vĩnh Long', 'Điều 1 khoản 20'], ['Đồng Tháp', 'Điều 1 khoản 21'], ['Cà Mau', 'Điều 1 khoản 22'], ['An Giang', 'Điều 1 khoản 23'], ['Cao Bằng', 'Điều 1 khoản 24'], ['Lạng Sơn', 'Điều 1 khoản 24'], ['Lai Châu', 'Điều 1 khoản 24'], ['Điện Biên', 'Điều 1 khoản 24'], ['Sơn La', 'Điều 1 khoản 24'], ['Thanh Hóa', 'Điều 1 khoản 24'], ['Nghệ An', 'Điều 1 khoản 24'], ['Hà Tĩnh', 'Điều 1 khoản 24'], ['Quảng Ninh', 'Điều 1 khoản 24']];


type InstallCount = Readonly<Record<string, number>>;

const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

/** Whether a row of that name, or the default row of that kind and name, is already there. */
const taken = (have: Map<string, string>, kind: string, name: string): boolean =>
  have.has(name) || have.has(`id:${defaultId(kind, name)}`);

const slug = (text: string): string =>
  normal(text)
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');

/** The fixed id of a default row. */
const defaultId = (kind: string, name: string): string =>
  `default-${kind}-${slug(name)}`.slice(0, 64);

interface NamedRow {
  readonly id: string;
  readonly name: string;
}

async function existingNames(
  query: QueryAdapter,
  table: string,
): Promise<Map<string, string>> {
  const rows = await query
    .selectFrom(table)
    .select(['id', 'name'])
    .execute<NamedRow>();
  const have = new Map(rows.map((row) => [row.name, row.id]));
  // The id is taken too: a person may have renamed a default row, which keeps its id.
  for (const row of rows) have.set(`id:${row.id}`, row.id);
  return have;
}

function catalogRow(
  kind: string,
  name: string,
  search: readonly string[],
  now: Date,
): Record<string, unknown> {
  return {
    id: defaultId(kind, name),
    code: name.slice(0, 100),
    active: true,
    name,
    searchText: `|${[name, name, ...search].map(normal).join('|')}|`,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * `rebuild_tree` (nestedset.py 193 to 249) over the rows of one tree table: numbers `lft` and `rgt` depth first, the roots and the
 * children in their present `lft` order (a row just made carries a large temporary `lft`, so it follows its brothers). Only the
 * rows whose numbers change are written.
 */
async function renumber(
  query: QueryAdapter,
  table: string,
  parentColumn: string,
): Promise<void> {
  const rows = await query
    .selectFrom(table)
    .select(['id', parentColumn, 'lft', 'rgt'])
    .execute<Record<string, unknown>>();
  const children = new Map<string | null, Record<string, unknown>[]>();
  for (const row of rows) {
    const parent = (row[parentColumn] as string | null) ?? null;
    const list = children.get(parent) ?? [];
    list.push(row);
    children.set(parent, list);
  }
  for (const list of children.values())
    list.sort((a, b) => Number(a.lft) - Number(b.lft));
  let counter = 1;
  const writes: { id: string; lft: number; rgt: number }[] = [];
  const walk = (parent: string | null): void => {
    for (const row of children.get(parent) ?? []) {
      const lft = counter;
      counter += 1;
      walk(row.id as string);
      writes.push({ id: row.id as string, lft, rgt: counter });
      counter += 1;
    }
  };
  walk(null);
  const before = new Map(rows.map((row) => [row.id as string, row]));
  for (const write of writes) {
    const row = before.get(write.id);
    if (Number(row?.lft) === write.lft && Number(row?.rgt) === write.rgt)
      continue;
    await query
      .updateTable(table)
      .set({ lft: write.lft, rgt: write.rgt })
      .where('id', '=', write.id)
      .execute();
  }
}

interface TreeSpec {
  readonly table: string;
  readonly kind: string;
  readonly parent: string;
}

/**
 * Adds leaves under the node named `parentName` (the root, or a group made earlier), then renumbers the tree. Does nothing
 * when the parent is missing (nothing to hang them from). A parent that was a leaf becomes a group.
 */
async function addLeaves(
  query: QueryAdapter,
  spec: TreeSpec,
  parentName: string,
  names: readonly string[],
  now: Date,
): Promise<number> {
  const have = await existingNames(query, spec.table);
  const parentId = have.get(parentName);
  if (!parentId) return 0;
  let added = 0;
  for (const name of names) {
    if (taken(have, spec.kind, name)) continue;
    await query
      .insertInto(spec.table)
      .values({
        ...catalogRow(spec.kind, name, [], now),
        isGroup: false,
        [spec.parent]: parentId,
        oldParent: parentId,
        // A temporary place after the brothers; `renumber` gives the real numbers.
        lft: 1_000_000 + added,
        rgt: 1_000_001 + added,
      })
      .execute();
    have.set(name, defaultId(spec.kind, name));
    added += 1;
  }
  if (added) {
    await query
      .updateTable(spec.table)
      .set({ isGroup: true })
      .where('id', '=', parentId)
      .execute();
    await renumber(query, spec.table, spec.parent);
  }
  return added;
}

const ITEM_GROUPS = [
  'Sản phẩm', // Products
  'Nguyên vật liệu', // Raw Material
  'Dịch vụ', // Services
  'Bán thành phẩm', // Sub Assemblies
  'Vật tư tiêu hao', // Consumable
];
const CUSTOMER_GROUPS = [
  'Cá nhân', // Individual
  'Thương mại', // Commercial
  'Phi lợi nhuận', // Non Profit
  'Cơ quan nhà nước', // Government
];
const SUPPLIER_GROUPS = [
  'Dịch vụ', // Services
  'Trong nước', // Local
  'Nguyên vật liệu', // Raw Material
  'Điện', // Electrical
  'Phần cứng', // Hardware
  'Dược phẩm', // Pharmaceutical
  'Nhà phân phối', // Distributor
];
const WAREHOUSES = [
  'Kho chung', // Stores
  'Kho sản xuất dở dang', // Work In Progress
  'Kho thành phẩm', // Finished Goods
  'Kho hàng đang chuyển', // Goods In Transit (type Transit: the app's warehouse has no type column)
];
const MODES_OF_PAYMENT: readonly (readonly [string, 'cash' | 'bank'])[] = [
  ['Tiền mặt', 'cash'], // Cash
  ['Thẻ tín dụng', 'bank'], // Credit Card
  ['Chuyển khoản', 'bank'], // Wire Transfer
  ['Hối phiếu ngân hàng', 'bank'], // Bank Draft
];
const PRICE_LISTS: readonly (readonly [string, boolean, boolean])[] = [
  ['Bảng giá mua chuẩn', true, false], // Standard Buying
  ['Bảng giá bán chuẩn', false, true], // Standard Selling
];
/** name, based on, days, months (`payment_term.json`: "Day(s) after invoice date" and "Month(s) after the end of the invoice month"). */
const PAYMENT_TERMS: readonly (readonly [string, string, number, number])[] = [
  ['Thanh toán ngay', 'daysAfterInvoiceDate', 0, 0],
  ['15 ngày', 'daysAfterInvoiceDate', 15, 0],
  ['30 ngày', 'daysAfterInvoiceDate', 30, 0],
  ['45 ngày', 'daysAfterInvoiceDate', 45, 0],
  ['Cuối tháng', 'monthsAfterEndOfInvoiceMonth', 0, 0],
];
/** id, title: the 12 departments of `create_default_departments`. */
const DEPARTMENTS: readonly (readonly [string, string])[] = [
  ['KT', 'Phòng Kế toán'], // Accounts
  ['MKT', 'Phòng Marketing'], // Marketing
  ['KD', 'Phòng Kinh doanh'], // Sales
  ['MH', 'Phòng Mua hàng'], // Purchase
  ['DH', 'Phòng Điều hành'], // Operations
  ['SX', 'Phòng Sản xuất'], // Production
  ['GN', 'Phòng Giao nhận'], // Dispatch
  ['CSKH', 'Phòng Chăm sóc khách hàng'], // Customer Service
  ['NS', 'Phòng Hành chính Nhân sự'], // Human Resources
  ['BGD', 'Ban giám đốc'], // Management
  ['QLCL', 'Phòng Quản lý chất lượng'], // Quality Management
  ['NCPT', 'Phòng Nghiên cứu và Phát triển'], // Research & Development
];

/** What does not depend on the company: units, the groups, the territories, the banks and the payment terms. */
async function installCommonMasters(
  query: QueryAdapter,
): Promise<InstallCount> {
  const now = new Date();
  const count: Record<string, number> = {};

  // Units, with their category (the categories come from `202612010310_catalog_masters`; one missing is made here).
  const categories = await existingNames(query, 'uomCategories');
  for (const name of UOM_CATEGORY_NAMES) {
    if (taken(categories, 'uomcat', name)) continue;
    const row = catalogRow('uomcat', name, [], now);
    await query.insertInto('uomCategories').values(row).execute();
    categories.set(name, row.id as string);
  }
  const units = await existingNames(query, 'uoms');
  count.uoms = 0;
  for (const [name, category, symbol, commonCode, whole] of UNITS) {
    if (taken(units, 'uom', name)) continue;
    await query
      .insertInto('uoms')
      .values({
        ...catalogRow('uom', name, [symbol, commonCode], now),
        wholeNumber: whole === 1,
        symbol: symbol || null,
        commonCode: commonCode || null,
        description: null,
        category: category ? (categories.get(category) ?? null) : null,
      })
      .execute();
    units.set(name, defaultId('uom', name));
    count.uoms += 1;
  }

  count.itemGroups = await addLeaves(
    query,
    { table: 'itemGroups', kind: 'itemgroup', parent: 'parentItemGroup' },
    'Tất cả nhóm hàng',
    ITEM_GROUPS,
    now,
  );
  count.customerGroups = await addLeaves(
    query,
    {
      table: 'customerGroups',
      kind: 'customergroup',
      parent: 'parentCustomerGroup',
    },
    'Tất cả nhóm khách hàng',
    CUSTOMER_GROUPS,
    now,
  );
  count.supplierGroups = await addLeaves(
    query,
    {
      table: 'supplierGroups',
      kind: 'suppliergroup',
      parent: 'parentSupplierGroup',
    },
    'Tất cả nhóm nhà cung cấp',
    SUPPLIER_GROUPS,
    now,
  );
  const territory: TreeSpec = {
    table: 'territories',
    kind: 'territory',
    parent: 'parentTerritory',
  };
  count.territories = await addLeaves(
    query,
    territory,
    'Tất cả khu vực',
    ['Việt Nam', 'Phần còn lại của thế giới'],
    now,
  );
  count.provinces = await addLeaves(
    query,
    territory,
    'Việt Nam',
    PROVINCES.map(([name]) => name),
    now,
  );

  // Banks: the short name is the record's name; the full name, SWIFT and Napas BIN are searchable (no column holds the first
  // and the last yet).
  const banks = await existingNames(query, 'banks');
  count.banks = 0;
  for (const [name, fullName, swift, bin] of BANKS) {
    if (taken(banks, 'bank', name)) continue;
    await query
      .insertInto('banks')
      .values({
        ...catalogRow('bank', name, [fullName, swift, bin], now),
        swiftNumber: swift || null,
        website: null,
      })
      .execute();
    count.banks += 1;
  }

  // Payment terms and one template of the same name for each (one row of 100 %).
  const terms = await existingNames(query, 'paymentTerms');
  const templates = await existingNames(query, 'paymentTermsTemplates');
  count.paymentTerms = 0;
  count.paymentTermsTemplates = 0;
  for (const [name, basedOn, days, months] of PAYMENT_TERMS) {
    const termId = terms.get(name) ?? defaultId('term', name);
    if (!taken(terms, 'term', name)) {
      await query
        .insertInto('paymentTerms')
        .values({
          ...catalogRow('term', name, [], now),
          invoicePortion: 100,
          dueDateBasedOn: basedOn,
          creditDays: days,
          creditMonths: months,
          description: null,
        })
        .execute();
      count.paymentTerms += 1;
    }
    if (taken(templates, 'termtpl', name)) continue;
    const templateId = defaultId('termtpl', name);
    await query
      .insertInto('paymentTermsTemplates')
      .values({
        ...catalogRow('termtpl', name, [], now),
        allocatePaymentBasedOnPaymentTerms: false,
      })
      .execute();
    await query
      .insertInto('paymentTermsTemplateDetails')
      .values({
        id: `${templateId}-1`.slice(0, 64),
        documentId: templateId,
        sort: 0,
        paymentTerm: termId,
        description: null,
        invoicePortion: 100,
        dueDateBasedOn: basedOn,
        creditDays: days,
        creditMonths: months,
      })
      .execute();
    count.paymentTermsTemplates += 1;
  }
  return count;
}

/**
 * What ERPNext makes when it makes a company (and the app has one from its first migration): the warehouses, the price lists, the
 * modes of payment and the departments. Run when the company is declared, and by the migration for a company already declared.
 */
async function installCompanyMasters(
  query: QueryAdapter,
): Promise<InstallCount> {
  const now = new Date();
  const count: Record<string, number> = {};
  count.warehouses = await addLeaves(
    query,
    { table: 'warehouses', kind: 'warehouse', parent: 'parentWarehouse' },
    'Tất cả kho',
    WAREHOUSES,
    now,
  );

  const lists = await existingNames(query, 'priceLists');
  count.priceLists = 0;
  for (const [name, buying, selling] of PRICE_LISTS) {
    if (taken(lists, 'pricelist', name)) continue;
    await query
      .insertInto('priceLists')
      .values({
        ...catalogRow('pricelist', name, [], now),
        buying,
        selling,
      })
      .execute();
    count.priceLists += 1;
  }

  const modes = await existingNames(query, 'modeOfPayments');
  count.modesOfPayment = 0;
  for (const [name, type] of MODES_OF_PAYMENT) {
    if (taken(modes, 'mode', name)) continue;
    await query
      .insertInto('modeOfPayments')
      .values({ ...catalogRow('mode', name, [], now), modeType: type })
      .execute();
    count.modesOfPayment += 1;
  }

  // Departments: top-level units (the organisation allows many roots and has no "All Departments" row). A unit of that title or
  // that code (codes are unique ignoring case) is left alone. No head, no member.
  const units = await query
    .selectFrom('orgUnits')
    .select(['id', 'title', 'sortOrder'])
    .execute<{ id: string; title: string; sortOrder: number }>();
  const titles = new Set(units.map((unit) => unit.title));
  const ids = new Set(units.map((unit) => unit.id.toLowerCase()));
  let sort = units.reduce((max, unit) => Math.max(max, Number(unit.sortOrder)), 0);
  count.departments = 0;
  for (const [id, title] of DEPARTMENTS) {
    if (titles.has(title) || ids.has(id.toLowerCase())) continue;
    sort += 1;
    await query
      .insertInto('orgUnits')
      .values({
        id,
        title,
        parentId: null,
        headId: null,
        sortOrder: sort,
        active: true,
        createdAt: now,
        updatedAt: now,
        tone: null,
      })
      .execute();
    count.departments += 1;
  }
  if (count.departments) {
    const state = (await query
      .selectFrom('orgState')
      .select(['version'])
      .where('id', '=', 1)
      .execute());
    if (state.length)
      await query
        .updateTable('orgState')
        .set({ version: Number(state[0].version) + 1 })
        .where('id', '=', 1)
        .execute();
  }
  return count;
}

/** Where a catalog row is named: [table, column]. `down` keeps a row any of these names (the tables have no foreign key). */
const USES: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
  'uoms': [
    [
      'assetCapitalizationServiceItems',
      'uom'
    ],
    [
      'items',
      'uom'
    ],
    [
      'purchaseInvoiceItems',
      'stockUom'
    ],
    [
      'purchaseInvoiceItems',
      'uom'
    ],
    [
      'salesInvoiceItems',
      'stockUom'
    ],
    [
      'salesInvoiceItems',
      'uom'
    ],
    [
      'stockSettings',
      'stockUom'
    ]
  ],
  'itemGroups': [
    [
      'itemGroups',
      'parentItemGroup'
    ],
    [
      'items',
      'itemGroup'
    ],
    [
      'purchaseInvoiceItems',
      'itemGroup'
    ],
    [
      'salesInvoiceItems',
      'itemGroup'
    ],
    [
      'stockSettings',
      'itemGroup'
    ],
    [
      'taxRules',
      'itemGroup'
    ]
  ],
  'customerGroups': [
    [
      'customerGroups',
      'parentCustomerGroup'
    ],
    [
      'customers',
      'customerGroup'
    ],
    [
      'salesInvoices',
      'customerGroup'
    ],
    [
      'sellingSettings',
      'customerGroup'
    ],
    [
      'taxRules',
      'customerGroup'
    ]
  ],
  'supplierGroups': [
    [
      'buyingSettings',
      'supplierGroup'
    ],
    [
      'purchaseInvoices',
      'supplierGroup'
    ],
    [
      'supplierGroups',
      'parentSupplierGroup'
    ],
    [
      'suppliers',
      'supplierGroup'
    ],
    [
      'taxRules',
      'supplierGroup'
    ]
  ],
  'territories': [
    [
      'customers',
      'territory'
    ],
    [
      'salesInvoices',
      'territory'
    ],
    [
      'sellingSettings',
      'territory'
    ],
    [
      'territories',
      'parentTerritory'
    ]
  ],
  'warehouses': [
    [
      'items',
      'defaultWarehouse'
    ],
    [
      'warehouses',
      'parentWarehouse'
    ]
  ],
  'modeOfPayments': [
    ['paymentTerms', 'modeOfPayment'],
    [
      'journalEntries',
      'modeOfPayment'
    ],
    [
      'overduePayments',
      'modeOfPayment'
    ],
    [
      'paymentEntries',
      'modeOfPayment'
    ],
    [
      'paymentRequests',
      'modeOfPayment'
    ],
    [
      'paymentTermsTemplateDetails',
      'modeOfPayment'
    ],
    [
      'purchaseInvoicePaymentSchedule',
      'modeOfPayment'
    ],
    [
      'purchaseInvoices',
      'modeOfPayment'
    ],
    [
      'salesInvoicePaymentSchedule',
      'modeOfPayment'
    ]
  ],
  'priceLists': [
    [
      'customers',
      'defaultPriceList'
    ],
    [
      'itemDefaultRows',
      'defaultPriceList'
    ],
    [
      'itemGroupDefaultRows',
      'defaultPriceList'
    ],
    [
      'subscriptionPlans',
      'priceList'
    ],
    [
      'suppliers',
      'defaultPriceList'
    ]
  ],
  'paymentTerms': [
    [
      'overduePayments',
      'paymentTerm'
    ],
    [
      'paymentEntryReferences',
      'paymentTerm'
    ],
    [
      'paymentReferences',
      'paymentTerm'
    ],
    [
      'paymentTermsTemplateDetails',
      'paymentTerm'
    ],
    [
      'purchaseInvoicePaymentSchedule',
      'paymentTerm'
    ],
    [
      'salesInvoicePaymentSchedule',
      'paymentTerm'
    ]
  ],
  'paymentTermsTemplates': [
    [
      'companies',
      'paymentTerms'
    ],
    [
      'customers',
      'paymentTerms'
    ],
    [
      'purchaseInvoices',
      'paymentTermsTemplate'
    ],
    [
      'salesInvoices',
      'paymentTermsTemplate'
    ],
    [
      'suppliers',
      'paymentTerms'
    ]
  ],
  'banks': [
    [
      'bankAccounts',
      'bank'
    ],
    [
      'bankGuarantees',
      'bank'
    ],
    [
      'paymentEntries',
      'bank'
    ],
    [
      'paymentRequests',
      'bank'
    ]
  ]
};

/** The accounts the company's chart gives the modes of payment (`<chart>.masters.json`, as of this migration). */
const MODE_ACCOUNTS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  vn_tt99_2025: { 'Tiền mặt': '111', 'Thẻ tín dụng': '112', 'Chuyển khoản': '112', 'Hối phiếu ngân hàng': '112' },
  vn_tt133_2016: { 'Tiền mặt': '1111', 'Thẻ tín dụng': '1121', 'Chuyển khoản': '1121', 'Hối phiếu ngân hàng': '1121' },
};

async function pointModesAtAccounts(query: QueryAdapter, chart: string): Promise<void> {
  const wanted = MODE_ACCOUNTS[chart];
  if (!wanted) return;
  for (const [name, number] of Object.entries(wanted)) {
    const account = (await query.selectFrom('accounts').select('id').where('accountNumber', '=', number).where('isGroup', '=', false).executeTakeFirst<{ id: string }>());
    const mode = (await query.selectFrom('modeOfPayments').select('id').where('name', '=', name).executeTakeFirst<{ id: string }>());
    if (!account || !mode) continue;
    const has = await query.selectFrom('modeOfPaymentAccounts').select('id').where('documentId', '=', mode.id).executeTakeFirst();
    if (has) continue;
    await query.insertInto('modeOfPaymentAccounts').values({ id: `${mode.id}-account`.slice(0, 64), documentId: mode.id, sort: 0, defaultAccount: account.id }).execute();
  }
}

const migration: MigrationDefinition = defineMigration({
  name: '202612151000_default_masters',
  async up({ query }) {
    const company = (await query.selectFrom('companies').select('chartOfAccounts').where('id', '=', 'main').executeTakeFirst<{ chartOfAccounts: string | null }>());
    if (!company?.chartOfAccounts) return;
    await installCommonMasters(query);
    await installCompanyMasters(query);
    await pointModesAtAccounts(query, company.chartOfAccounts);
  },
  async down({ query }) {
    // Rows with a fixed id, not named by anything, deepest first (a group is kept while a row of the same sweep still hangs from it).
    for (let round = 0; round < 4; round += 1) {
      for (const [table, uses] of Object.entries(USES)) {
        const rows = (await query.selectFrom(table).select('id').execute<{ id: string }>());
        const mine = rows.map((row) => row.id).filter((id) => id.startsWith('default-'));
        if (!mine.length) continue;
        const used = new Set<string>();
        for (const [useTable, column] of uses) {
          const found = (await query.selectFrom(useTable).select(column).where(column, 'in', mine).execute<Record<string, string>>());
          for (const row of found) used.add(row[column]);
        }
        const free = mine.filter((id) => !used.has(id));
        if (!free.length) continue;
        if (table === 'modeOfPayments') await query.deleteFrom('modeOfPaymentAccounts').where('documentId', 'in', free).execute();
        if (table === 'paymentTermsTemplates') await query.deleteFrom('paymentTermsTemplateDetails').where('documentId', 'in', free).execute();
        await query.deleteFrom(table).where('id', 'in', free).execute();
      }
    }
    for (const [table, parent] of [['itemGroups', 'parentItemGroup'], ['customerGroups', 'parentCustomerGroup'], ['supplierGroups', 'parentSupplierGroup'], ['territories', 'parentTerritory'], ['warehouses', 'parentWarehouse']] as const) {
      await renumber(query, table, parent);
      // A group left with no child goes back to a leaf only when this migration made it a group: not known, so groups stay groups.
    }
    // Departments: the code and the title are still the ones made here, and no unit, member, deputy or dispatcher hangs from it.
    for (const [id, title] of DEPARTMENTS) {
      const unit = await query.selectFrom('orgUnits').select('id').where('id', '=', id).where('title', '=', title).executeTakeFirst();
      if (!unit) continue;
      let used = false;
      for (const [table, column] of [['orgUnits', 'parentId'], ['orgMemberships', 'unitId'], ['orgUnitDeputies', 'unitId'], ['orgUnitDispatchers', 'unitId'], ['orgUnitAutoAssignees', 'unitId']] as const)
        if (await query.selectFrom(table).select(column).where(column, '=', id).executeTakeFirst()) used = true;
      if (!used) await query.deleteFrom('orgUnits').where('id', '=', id).execute();
    }
    const state = (await query.selectFrom('orgState').select(['version']).where('id', '=', 1).execute());
    if (state.length) await query.updateTable('orgState').set({ version: Number(state[0].version) + 1 }).where('id', '=', 1).execute();
  },
});

export default migration;
