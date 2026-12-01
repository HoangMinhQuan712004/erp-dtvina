import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The records the app creates itself carry Vietnamese names, as ERPNext installs its fixtures through `_()` in the language of the
 * system (`install_fixtures.py`): the countries (`country-<code>`), the industry types, the unit-of-measure categories and the market
 * segments of `202612010310_catalog_masters`, and the name and description of the standard dunning letter print template.
 *
 * Only a record still carrying the name the seed gave it is renamed, so a record a person renamed or made is never touched. A country
 * keeps its id (companies, suppliers and customers link to the id); its code (which is its name, as the seed sets it) and its search
 * text follow the new name, and the old English name stays searchable. `down` gives the English names back to the records that still
 * carry the Vietnamese ones. Self-contained: nothing is imported.
 */
const COUNTRIES: readonly (readonly [string, string, string, string])[] = [["country-af","Afghanistan","Afghanistan","AF"],["country-al","Albania","Albania","AL"],["country-dz","Algeria","Algérie","DZ"],["country-as","American Samoa","Samoa thuộc Mỹ","AS"],["country-ad","Andorra","Andorra","AD"],["country-ao","Angola","Angola","AO"],["country-ai","Anguilla","Anguilla","AI"],["country-aq","Antarctica","Châu Nam Cực","AQ"],["country-ag","Antigua and Barbuda","Antigua và Barbuda","AG"],["country-ar","Argentina","Argentina","AR"],["country-am","Armenia","Armenia","AM"],["country-aw","Aruba","Aruba","AW"],["country-au","Australia","Úc","AU"],["country-at","Austria","Áo","AT"],["country-az","Azerbaijan","Azerbaijan","AZ"],["country-bs","Bahamas","Bahamas","BS"],["country-bh","Bahrain","Bahrain","BH"],["country-bd","Bangladesh","Bangladesh","BD"],["country-bb","Barbados","Barbados","BB"],["country-by","Belarus","Belarus","BY"],["country-be","Belgium","Bỉ","BE"],["country-bz","Belize","Belize","BZ"],["country-bj","Benin","Benin","BJ"],["country-bm","Bermuda","Bermuda","BM"],["country-bt","Bhutan","Bhutan","BT"],["country-bo","Bolivia, Plurinational State of","Bolivia","BO"],["country-bq","Bonaire, Sint Eustatius and Saba","Bonaire, Sint Eustatius và Saba","BQ"],["country-ba","Bosnia and Herzegovina","Bosnia và Herzegovina","BA"],["country-bw","Botswana","Botswana","BW"],["country-bv","Bouvet Island","Đảo Bouvet","BV"],["country-br","Brazil","Brazil","BR"],["country-io","British Indian Ocean Territory","Lãnh thổ Ấn Độ Dương thuộc Anh","IO"],["country-bn","Brunei Darussalam","Brunei","BN"],["country-bg","Bulgaria","Bulgaria","BG"],["country-bf","Burkina Faso","Burkina Faso","BF"],["country-bi","Burundi","Burundi","BI"],["country-kh","Cambodia","Campuchia","KH"],["country-cm","Cameroon","Cameroon","CM"],["country-ca","Canada","Canada","CA"],["country-cv","Cape Verde","Cabo Verde","CV"],["country-ky","Cayman Islands","Quần đảo Cayman","KY"],["country-cf","Central African Republic","Cộng hoà Trung Phi","CF"],["country-td","Chad","Chad","TD"],["country-cl","Chile","Chile","CL"],["country-cn","China","Trung Quốc","CN"],["country-cx","Christmas Island","Đảo Christmas","CX"],["country-cc","Cocos (Keeling) Islands","Quần đảo Cocos (Keeling)","CC"],["country-co","Colombia","Colombia","CO"],["country-km","Comoros","Comoros","KM"],["country-cg","Congo","Cộng hoà Congo","CG"],["country-cd","Congo, The Democratic Republic of the","Cộng hoà Dân chủ Congo","CD"],["country-ck","Cook Islands","Quần đảo Cook","CK"],["country-cr","Costa Rica","Costa Rica","CR"],["country-hr","Croatia","Croatia","HR"],["country-cu","Cuba","Cuba","CU"],["country-cw","Curaçao","Curaçao","CW"],["country-cy","Cyprus","Síp","CY"],["country-cz","Czech Republic","Cộng hoà Séc","CZ"],["country-dk","Denmark","Đan Mạch","DK"],["country-dj","Djibouti","Djibouti","DJ"],["country-dm","Dominica","Dominica","DM"],["country-do","Dominican Republic","Cộng hoà Dominica","DO"],["country-ec","Ecuador","Ecuador","EC"],["country-eg","Egypt","Ai Cập","EG"],["country-sv","El Salvador","El Salvador","SV"],["country-gq","Equatorial Guinea","Guinea Xích Đạo","GQ"],["country-er","Eritrea","Eritrea","ER"],["country-ee","Estonia","Estonia","EE"],["country-et","Ethiopia","Ethiopia","ET"],["country-fk","Falkland Islands (Malvinas)","Quần đảo Falkland (Malvinas)","FK"],["country-fo","Faroe Islands","Quần đảo Faroe","FO"],["country-fj","Fiji","Fiji","FJ"],["country-fi","Finland","Phần Lan","FI"],["country-fr","France","Pháp","FR"],["country-gf","French Guiana","Guiana thuộc Pháp","GF"],["country-pf","French Polynesia","Polynésie thuộc Pháp","PF"],["country-tf","French Southern Territories","Lãnh thổ phía Nam thuộc Pháp","TF"],["country-ga","Gabon","Gabon","GA"],["country-gm","Gambia","Gambia","GM"],["country-ge","Georgia","Georgia","GE"],["country-de","Germany","Đức","DE"],["country-gh","Ghana","Ghana","GH"],["country-gi","Gibraltar","Gibraltar","GI"],["country-gr","Greece","Hy Lạp","GR"],["country-gl","Greenland","Greenland","GL"],["country-gd","Grenada","Grenada","GD"],["country-gp","Guadeloupe","Guadeloupe","GP"],["country-gu","Guam","Guam","GU"],["country-gt","Guatemala","Guatemala","GT"],["country-gg","Guernsey","Guernsey","GG"],["country-gn","Guinea","Guinea","GN"],["country-gw","Guinea-Bissau","Guinea-Bissau","GW"],["country-gy","Guyana","Guyana","GY"],["country-ht","Haiti","Haiti","HT"],["country-hm","Heard Island and McDonald Islands","Đảo Heard và quần đảo McDonald","HM"],["country-va","Holy See (Vatican City State)","Vatican","VA"],["country-hn","Honduras","Honduras","HN"],["country-hk","Hong Kong","Hồng Kông","HK"],["country-hu","Hungary","Hungary","HU"],["country-is","Iceland","Iceland","IS"],["country-in","India","Ấn Độ","IN"],["country-id","Indonesia","Indonesia","ID"],["country-ir","Iran","Iran","IR"],["country-iq","Iraq","Iraq","IQ"],["country-ie","Ireland","Ireland","IE"],["country-im","Isle of Man","Đảo Man","IM"],["country-il","Israel","Israel","IL"],["country-it","Italy","Ý","IT"],["country-ci","Ivory Coast","Bờ Biển Ngà","CI"],["country-jm","Jamaica","Jamaica","JM"],["country-jp","Japan","Nhật Bản","JP"],["country-je","Jersey","Jersey","JE"],["country-jo","Jordan","Jordan","JO"],["country-kz","Kazakhstan","Kazakhstan","KZ"],["country-ke","Kenya","Kenya","KE"],["country-ki","Kiribati","Kiribati","KI"],["country-kp","Korea, Democratic Peoples Republic of","Triều Tiên","KP"],["country-kr","Korea, Republic of","Hàn Quốc","KR"],["country-kw","Kuwait","Kuwait","KW"],["country-kg","Kyrgyzstan","Kyrgyzstan","KG"],["country-la","Lao Peoples Democratic Republic","Lào","LA"],["country-lv","Latvia","Latvia","LV"],["country-lb","Lebanon","Liban","LB"],["country-ls","Lesotho","Lesotho","LS"],["country-lr","Liberia","Liberia","LR"],["country-ly","Libya","Libya","LY"],["country-li","Liechtenstein","Liechtenstein","LI"],["country-lt","Lithuania","Lithuania","LT"],["country-lu","Luxembourg","Luxembourg","LU"],["country-mo","Macao","Ma Cao","MO"],["country-mk","Macedonia","Bắc Macedonia","MK"],["country-mg","Madagascar","Madagascar","MG"],["country-mw","Malawi","Malawi","MW"],["country-my","Malaysia","Malaysia","MY"],["country-mv","Maldives","Maldives","MV"],["country-ml","Mali","Mali","ML"],["country-mt","Malta","Malta","MT"],["country-mh","Marshall Islands","Quần đảo Marshall","MH"],["country-mq","Martinique","Martinique","MQ"],["country-mr","Mauritania","Mauritania","MR"],["country-mu","Mauritius","Mauritius","MU"],["country-yt","Mayotte","Mayotte","YT"],["country-mx","Mexico","Mexico","MX"],["country-fm","Micronesia, Federated States of","Micronesia","FM"],["country-md","Moldova, Republic of","Moldova","MD"],["country-mc","Monaco","Monaco","MC"],["country-mn","Mongolia","Mông Cổ","MN"],["country-me","Montenegro","Montenegro","ME"],["country-ms","Montserrat","Montserrat","MS"],["country-ma","Morocco","Maroc","MA"],["country-mz","Mozambique","Mozambique","MZ"],["country-mm","Myanmar","Myanmar","MM"],["country-na","Namibia","Namibia","NA"],["country-nr","Nauru","Nauru","NR"],["country-np","Nepal","Nepal","NP"],["country-nl","Netherlands","Hà Lan","NL"],["country-nc","New Caledonia","New Caledonia","NC"],["country-nz","New Zealand","New Zealand","NZ"],["country-ni","Nicaragua","Nicaragua","NI"],["country-ne","Niger","Niger","NE"],["country-ng","Nigeria","Nigeria","NG"],["country-nu","Niue","Niue","NU"],["country-nf","Norfolk Island","Đảo Norfolk","NF"],["country-mp","Northern Mariana Islands","Quần đảo Bắc Mariana","MP"],["country-no","Norway","Na Uy","NO"],["country-om","Oman","Oman","OM"],["country-pk","Pakistan","Pakistan","PK"],["country-pw","Palau","Palau","PW"],["country-ps","Palestinian Territory, Occupied","Lãnh thổ Palestine","PS"],["country-pa","Panama","Panama","PA"],["country-pg","Papua New Guinea","Papua New Guinea","PG"],["country-py","Paraguay","Paraguay","PY"],["country-pe","Peru","Peru","PE"],["country-ph","Philippines","Philippines","PH"],["country-pn","Pitcairn","Quần đảo Pitcairn","PN"],["country-pl","Poland","Ba Lan","PL"],["country-pt","Portugal","Bồ Đào Nha","PT"],["country-pr","Puerto Rico","Puerto Rico","PR"],["country-qa","Qatar","Qatar","QA"],["country-ro","Romania","Romania","RO"],["country-ru","Russian Federation","Nga","RU"],["country-rw","Rwanda","Rwanda","RW"],["country-re","Réunion","Réunion","RE"],["country-bl","Saint Barthélemy","Saint Barthélemy","BL"],["country-sh","Saint Helena, Ascension and Tristan da Cunha","Saint Helena, Ascension và Tristan da Cunha","SH"],["country-kn","Saint Kitts and Nevis","Saint Kitts và Nevis","KN"],["country-lc","Saint Lucia","Saint Lucia","LC"],["country-mf","Saint Martin (French part)","Saint Martin (thuộc Pháp)","MF"],["country-pm","Saint Pierre and Miquelon","Saint Pierre và Miquelon","PM"],["country-vc","Saint Vincent and the Grenadines","Saint Vincent và Grenadines","VC"],["country-ws","Samoa","Samoa","WS"],["country-sm","San Marino","San Marino","SM"],["country-st","Sao Tome and Principe","São Tomé và Príncipe","ST"],["country-sa","Saudi Arabia","Ả Rập Xê Út","SA"],["country-sn","Senegal","Sénégal","SN"],["country-rs","Serbia","Serbia","RS"],["country-sc","Seychelles","Seychelles","SC"],["country-sl","Sierra Leone","Sierra Leone","SL"],["country-sg","Singapore","Singapore","SG"],["country-sx","Sint Maarten (Dutch part)","Sint Maarten (thuộc Hà Lan)","SX"],["country-sk","Slovakia","Slovakia","SK"],["country-si","Slovenia","Slovenia","SI"],["country-sb","Solomon Islands","Quần đảo Solomon","SB"],["country-so","Somalia","Somalia","SO"],["country-za","South Africa","Nam Phi","ZA"],["country-gs","South Georgia and the South Sandwich Islands","Nam Georgia và quần đảo Nam Sandwich","GS"],["country-ss","South Sudan","Nam Sudan","SS"],["country-es","Spain","Tây Ban Nha","ES"],["country-lk","Sri Lanka","Sri Lanka","LK"],["country-sd","Sudan","Sudan","SD"],["country-sr","Suriname","Suriname","SR"],["country-sj","Svalbard and Jan Mayen","Svalbard và Jan Mayen","SJ"],["country-sz","Swaziland","Eswatini","SZ"],["country-se","Sweden","Thuỵ Điển","SE"],["country-ch","Switzerland","Thuỵ Sĩ","CH"],["country-sy","Syria","Syria","SY"],["country-tw","Taiwan","Đài Loan","TW"],["country-tj","Tajikistan","Tajikistan","TJ"],["country-tz","Tanzania","Tanzania","TZ"],["country-th","Thailand","Thái Lan","TH"],["country-tl","Timor-Leste","Timor-Leste","TL"],["country-tg","Togo","Togo","TG"],["country-tk","Tokelau","Tokelau","TK"],["country-to","Tonga","Tonga","TO"],["country-tt","Trinidad and Tobago","Trinidad và Tobago","TT"],["country-tn","Tunisia","Tunisia","TN"],["country-tm","Turkmenistan","Turkmenistan","TM"],["country-tc","Turks and Caicos Islands","Quần đảo Turks và Caicos","TC"],["country-tv","Tuvalu","Tuvalu","TV"],["country-tr","Türkiye","Thổ Nhĩ Kỳ","TR"],["country-ug","Uganda","Uganda","UG"],["country-ua","Ukraine","Ukraina","UA"],["country-ae","United Arab Emirates","Các Tiểu vương quốc Ả Rập Thống nhất","AE"],["country-gb","United Kingdom","Anh","GB"],["country-us","United States","Hoa Kỳ","US"],["country-um","United States Minor Outlying Islands","Các tiểu đảo xa của Hoa Kỳ","UM"],["country-uy","Uruguay","Uruguay","UY"],["country-uz","Uzbekistan","Uzbekistan","UZ"],["country-vu","Vanuatu","Vanuatu","VU"],["country-ve","Venezuela, Bolivarian Republic of","Venezuela","VE"],["country-vn","Vietnam","Việt Nam","VN"],["country-vg","Virgin Islands, British","Quần đảo Virgin thuộc Anh","VG"],["country-vi","Virgin Islands, U.S.","Quần đảo Virgin thuộc Mỹ","VI"],["country-wf","Wallis and Futuna","Wallis và Futuna","WF"],["country-eh","Western Sahara","Tây Sahara","EH"],["country-ye","Yemen","Yemen","YE"],["country-zm","Zambia","Zambia","ZM"],["country-xk","Kosovo","Kosovo","XK"],["country-zw","Zimbabwe","Zimbabwe","ZW"],["country-ax","Åland Islands","Quần đảo Åland","AX"]];
const INDUSTRIES: readonly (readonly [string, string])[] = [["Accounting","Kế toán"],["Advertising","Quảng cáo"],["Aerospace","Hàng không vũ trụ"],["Agriculture","Nông nghiệp"],["Airline","Hàng không"],["Apparel & Accessories","May mặc và phụ kiện"],["Automotive","Ô tô"],["Banking","Ngân hàng"],["Biotechnology","Công nghệ sinh học"],["Broadcasting","Phát thanh truyền hình"],["Brokerage","Môi giới"],["Chemical","Hoá chất"],["Computer","Máy tính"],["Consulting","Tư vấn"],["Consumer Products","Hàng tiêu dùng"],["Cosmetics","Mỹ phẩm"],["Defense","Quốc phòng"],["Department Stores","Cửa hàng bách hoá"],["Education","Giáo dục"],["Electronics","Điện tử"],["Energy","Năng lượng"],["Entertainment & Leisure","Giải trí và nghỉ dưỡng"],["Executive Search","Tuyển dụng cấp cao"],["Financial Services","Dịch vụ tài chính"],["Food, Beverage & Tobacco","Thực phẩm, đồ uống và thuốc lá"],["Grocery","Tạp hoá"],["Health Care","Chăm sóc sức khoẻ"],["Internet Publishing","Xuất bản trực tuyến"],["Investment Banking","Ngân hàng đầu tư"],["Legal","Pháp lý"],["Manufacturing","Sản xuất"],["Motion Picture & Video","Phim và video"],["Music","Âm nhạc"],["Newspaper Publishers","Báo chí"],["Online Auctions","Đấu giá trực tuyến"],["Pension Funds","Quỹ hưu trí"],["Pharmaceuticals","Dược phẩm"],["Private Equity","Vốn cổ phần tư nhân"],["Publishing","Xuất bản"],["Real Estate","Bất động sản"],["Retail & Wholesale","Bán lẻ và bán buôn"],["Securities & Commodity Exchanges","Sở giao dịch chứng khoán và hàng hoá"],["Service","Dịch vụ"],["Soap & Detergent","Xà phòng và chất tẩy rửa"],["Software","Phần mềm"],["Sports","Thể thao"],["Technology","Công nghệ"],["Telecommunications","Viễn thông"],["Television","Truyền hình"],["Transportation","Vận tải"],["Venture Capital","Đầu tư mạo hiểm"]];
const UOM_CATEGORIES: readonly (readonly [string, string])[] = [["Electric Current","Dòng điện"],["Area","Diện tích"],["Electrical Charge","Điện tích"],["Length","Chiều dài"],["Pressure","Áp suất"],["Volume","Thể tích"],["Energy","Năng lượng"],["Power","Công suất"],["Mass","Khối lượng"],["Temperature","Nhiệt độ"],["Density","Mật độ"],["Frequency and Wavelength","Tần số và bước sóng"],["Time","Thời gian"],["Force","Lực"],["Speed","Tốc độ"],["Magnetic Induction","Cảm ứng từ"],["Agriculture","Nông nghiệp"]];
const MARKET_SEGMENTS: readonly (readonly [string, string])[] = [["Lower Income","Thu nhập thấp"],["Middle Income","Thu nhập trung bình"],["Upper Income","Thu nhập cao"]];
const LETTER_ENGLISH = {
  name: 'Thư nhắc nợ (Dunning Letter)',
  description:
    'Print format "Dunning Letter" của ERPNext: khách và địa chỉ, loại nhắc nợ, số và ngày, nội dung thư, các khoản quá hạn, bốn tổng và lời kết.',
};
const LETTER_VIETNAMESE = {
  name: 'Thư nhắc nợ',
  description:
    'Mẫu in thư nhắc nợ: khách và địa chỉ, loại nhắc nợ, số và ngày, nội dung thư, các khoản quá hạn, bốn tổng và lời kết.',
};

/** The search text of the catalogs: lower case, no accents, "đ" as "d". */
const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

const searchOf = (name: string, ...more: string[]): string =>
  `|${[name, name, ...more].map(normal).join('|')}|`;

const migration: MigrationDefinition = defineMigration({
  name: '202612020100_vietnamese_default_names',
  async up({ query }) {
    for (const [id, english, vietnamese, code] of COUNTRIES)
      await query
        .updateTable('countries')
        .set({
          name: vietnamese,
          code: vietnamese.slice(0, 100),
          searchText: searchOf(vietnamese, code, english),
        })
        .where('id', '=', id)
        .where('name', '=', english)
        .execute();
    const byName: readonly (readonly [string, readonly (readonly [string, string])[]])[] = [
      ['industryTypes', INDUSTRIES],
      ['uomCategories', UOM_CATEGORIES],
      ['marketSegments', MARKET_SEGMENTS],
    ];
    for (const [table, names] of byName)
      for (const [english, vietnamese] of names)
        await query
          .updateTable(table as 'industryTypes')
          .set({
            name: vietnamese,
            code: vietnamese.slice(0, 100),
            searchText: searchOf(vietnamese, english),
          })
          .where('name', '=', english)
          .execute();
    await query
      .updateTable('printTemplates')
      .set(LETTER_VIETNAMESE)
      .where('seedKey', '=', 'dunning.letter')
      .where('name', '=', LETTER_ENGLISH.name)
      .execute();
  },
  async down({ query }) {
    for (const [id, english, vietnamese, code] of COUNTRIES)
      await query
        .updateTable('countries')
        .set({
          name: english,
          code: english.slice(0, 100),
          searchText: searchOf(english, code),
        })
        .where('id', '=', id)
        .where('name', '=', vietnamese)
        .execute();
    const byName: readonly (readonly [string, readonly (readonly [string, string])[]])[] = [
      ['industryTypes', INDUSTRIES],
      ['uomCategories', UOM_CATEGORIES],
      ['marketSegments', MARKET_SEGMENTS],
    ];
    for (const [table, names] of byName)
      for (const [english, vietnamese] of names)
        await query
          .updateTable(table as 'industryTypes')
          .set({
            name: english,
            code: english.slice(0, 100),
            searchText: searchOf(english),
          })
          .where('name', '=', vietnamese)
          .execute();
    await query
      .updateTable('printTemplates')
      .set(LETTER_ENGLISH)
      .where('seedKey', '=', 'dunning.letter')
      .where('name', '=', LETTER_VIETNAMESE.name)
      .execute();
  },
});

export default migration;
