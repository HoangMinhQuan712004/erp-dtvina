/** Các danh mục dùng chung mà ERPNext và Frappe có: ngôn ngữ, quốc gia, phân khúc thị trường, ngành, nhóm đơn vị tính, đầu thư,
 * tiêu đề in, điều khoản và điều kiện (lệnh chủ app 2026-12-01), cùng các ô in ấn của hai hoá đơn. */

export const catalogTypes = {
  language: 'Ngôn ngữ',
  country: 'Quốc gia',
  marketSegment: 'Phân khúc thị trường',
  industryType: 'Ngành',
  batch: 'Lô',
  uomCategory: 'Nhóm đơn vị tính',
  letterHead: 'Đầu thư',
  printHeading: 'Tiêu đề in',
  termsAndConditions: 'Điều khoản và điều kiện',
  company: 'Công ty',
};

export const catalogScreens = {
  language: {
    title: 'Ngôn ngữ in',
    description:
      'Ngôn ngữ in chứng từ cho từng khách hàng, nhà cung cấp. Không đổi ngôn ngữ của phần mềm.',
    new: 'Thêm ngôn ngữ in',
    newTitle: 'Ngôn ngữ in mới',
    emptyTitle: 'Chưa có ngôn ngữ nào',
    emptyText: 'Thêm ngôn ngữ để chọn ở khách hàng, nhà cung cấp và hoá đơn.',
  },
  country: {
    title: 'Quốc gia',
    description: 'Các quốc gia của địa chỉ, nhà cung cấp và công ty.',
    new: 'Thêm quốc gia',
    newTitle: 'Quốc gia mới',
    emptyTitle: 'Chưa có quốc gia nào',
    emptyText: 'Thêm quốc gia để chọn ở nhà cung cấp và công ty.',
  },
  marketSegment: {
    title: 'Phân khúc thị trường',
    description: 'Phần thị trường mà một khách hàng thuộc về.',
    new: 'Thêm phân khúc thị trường',
    newTitle: 'Phân khúc thị trường mới',
    emptyTitle: 'Chưa có phân khúc thị trường nào',
    emptyText: 'Thêm phân khúc thị trường để phân loại khách hàng.',
  },
  industryType: {
    title: 'Ngành',
    description: 'Ngành nghề kinh doanh của khách hàng.',
    new: 'Thêm ngành',
    newTitle: 'Ngành mới',
    emptyTitle: 'Chưa có ngành nào',
    emptyText: 'Thêm ngành để phân loại khách hàng.',
  },
  batch: {
    title: 'Lô',
    description:
      'Các lô của mặt hàng, do phiếu nhập kho tạo ra; mỗi lô có một giá.',
    new: 'Thêm lô',
    newTitle: 'Lô mới',
    emptyTitle: 'Chưa có lô nào',
    emptyText: 'Lô được tạo khi nhập kho một mặt hàng quản lý theo lô.',
  },
  uomCategory: {
    title: 'Nhóm đơn vị tính',
    description: 'Nhóm các đơn vị tính, ví dụ chiều dài hay khối lượng.',
    new: 'Thêm nhóm đơn vị tính',
    newTitle: 'Nhóm đơn vị tính mới',
    emptyTitle: 'Chưa có nhóm đơn vị tính nào',
    emptyText: 'Thêm nhóm để gộp các đơn vị tính.',
  },
  letterHead: {
    title: 'Đầu thư',
    description: 'Phần đầu và cuối trang in trên hoá đơn: một ảnh hoặc HTML.',
    new: 'Thêm đầu thư',
    newTitle: 'Đầu thư mới',
    emptyTitle: 'Chưa có đầu thư nào',
    emptyText:
      'Thêm đầu thư để in biểu trưng và địa chỉ công ty trên chứng từ.',
  },
  printHeading: {
    title: 'Tiêu đề in',
    description: 'Tiêu đề in trên chứng từ thay cho tiêu đề mặc định.',
    new: 'Thêm tiêu đề in',
    newTitle: 'Tiêu đề in mới',
    emptyTitle: 'Chưa có tiêu đề in nào',
    emptyText: 'Thêm tiêu đề in để chọn ở hoá đơn.',
  },
  termsAndConditions: {
    title: 'Điều khoản và điều kiện',
    description: 'Điều khoản mẫu, được điền vào hoá đơn khi chọn.',
    new: 'Thêm điều khoản',
    newTitle: 'Điều khoản và điều kiện mới',
    emptyTitle: 'Chưa có điều khoản nào',
    emptyText: 'Thêm điều khoản để chọn ở hoá đơn.',
  },
};

export const catalogFields = {
  languageName: 'Tên ngôn ngữ',
  flag: 'Cờ',
  basedOn: 'Dựa trên',
  dateFormat: 'Định dạng ngày',
  timeFormat: 'Định dạng giờ',
  firstDayOfTheWeek: 'Ngày đầu tuần',
  countryCode: 'Mã quốc gia',
  timeZones: 'Múi giờ',
  letterHeadFor: 'Đầu thư dùng cho',
  source: 'Phần đầu làm từ',
  footerSource: 'Phần cuối làm từ',
  align: 'Căn phần đầu',
  image: 'Ảnh phần đầu',
  imageWidth: 'Chiều rộng ảnh',
  imageHeight: 'Chiều cao ảnh',
  content: 'HTML phần đầu',
  customCss: 'CSS phần đầu',
  headerScript: 'Mã script phần đầu',
  footerAlign: 'Căn phần cuối',
  footerImage: 'Ảnh phần cuối',
  footerImageWidth: 'Chiều rộng ảnh',
  footerImageHeight: 'Chiều cao ảnh',
  footer: 'HTML phần cuối',
  footerScript: 'Mã script phần cuối',
  selling: 'Bán hàng',
  buying: 'Mua hàng',
  terms: 'Nội dung điều khoản',
  copyAttachmentsToTransaction: 'Chép tệp đính kèm sang hoá đơn',
  category: 'Nhóm',
  language: 'Ngôn ngữ',
  marketSegment: 'Phân khúc thị trường',
  industry: 'Ngành',
  country: 'Quốc gia',
};

export const catalogOptions = {
  dateFormat: {
    yearMonthDayDash: 'yyyy-mm-dd',
    dayMonthYearDash: 'dd-mm-yyyy',
    dayMonthYearSlash: 'dd/mm/yyyy',
    dayMonthYearDot: 'dd.mm.yyyy',
    monthDayYearSlash: 'mm/dd/yyyy',
    monthDayYearDash: 'mm-dd-yyyy',
  },
  timeFormat: {
    hoursMinutesSeconds: 'HH:mm:ss',
    hoursMinutes: 'HH:mm',
  },
  firstDayOfTheWeek: {
    sunday: 'Chủ nhật',
    monday: 'Thứ hai',
    tuesday: 'Thứ ba',
    wednesday: 'Thứ tư',
    thursday: 'Thứ năm',
    friday: 'Thứ sáu',
    saturday: 'Thứ bảy',
  },
  letterHeadFor: { docType: 'Chứng từ', report: 'Báo cáo' },
  source: { image: 'Một ảnh', html: 'HTML' },
  footerSource: { image: 'Một ảnh', html: 'HTML' },
  align: { left: 'Trái', right: 'Phải', center: 'Giữa' },
  footerAlign: { left: 'Trái', right: 'Phải', center: 'Giữa' },
};

export const catalogGroups = {
  accountingLocale: 'In ấn và ngôn ngữ',
};

export const catalogHints = {
  itemFixedAssetLocked:
    'Tài sản cố định không quản lý tồn kho. Muốn dùng, đổi Loại thành Dịch vụ rồi chọn nhóm tài sản.',
  financialNoteForm:
    'Để trống để lập thuyết minh năm. Chọn B09a-DN để lập thuyết minh giữa niên độ của một quý.',
  fiscalYearBasis:
    'Doanh nghiệp siêu nhỏ lập bộ báo cáo riêng. Tiêu chí xác định: Điều 5 Nghị định 80/2021/NĐ-CP.',
  accountOriginalTerm:
    'Số tháng từ ngày đầu tư hoặc ngày phát sinh chi phí đến ngày đến hạn. Chỉ cần cho khoản tương đương tiền (từ 3 tháng trở xuống) và chi phí chờ phân bổ.',
  accountProvisionFor:
    'Số hiệu tài khoản tài sản mà khoản dự phòng này lập cho, ví dụ 2281. Dự phòng đi theo tài sản đó vào dòng ngắn hạn hoặc dài hạn.',
  accountCashFlowRole:
    'Chọn dòng của báo cáo lưu chuyển tiền tệ mà tiền chi qua tài khoản này thuộc về: lãi vay, đầu tư hoặc tài chính.',
  accountRestricted:
    'Tiền hoặc khoản gửi mà công ty không được tự do sử dụng. Số dư chuyển từ dòng tiền sang tài sản ngắn hạn khác.',
  accountLiability:
    'Cổ phiếu ưu đãi mà bên phát hành bắt buộc phải mua lại: là nợ phải trả, không phải vốn chủ sở hữu.',
  languageCode: 'Mã ngôn ngữ, ví dụ vi hay en-US. Đây là tên của bản ghi.',
  termsTitle: 'Tiêu đề của điều khoản, hiện ra khi chọn.',
};

export const formGroups = {
  formats: 'Định dạng',
  letterHeader: 'Phần đầu',
  letterFooter: 'Phần cuối',
};

export const formImage = {
  none: 'Chưa có ảnh',
  pick: 'Chọn ảnh',
  change: 'Đổi ảnh',
  remove: 'Bỏ ảnh',
  notImage: 'Tệp phải là ảnh PNG, JPEG, WebP hoặc GIF.',
  tooBig: 'Ảnh lớn hơn 300 KB.',
};

export const errors = {
  ACCOUNTING_LANGUAGE_CODE:
    'Mã ngôn ngữ gồm chữ cái, có thể có dấu gạch ngang hoặc gạch dưới, ví dụ vi hay en-US.',
  ACCOUNTING_COUNTRY_CODE:
    'Mã quốc gia phải là mã ISO 3166 gồm hai chữ cái của một quốc gia.',
  ACCOUNTING_LETTER_HEAD_DISABLED_DEFAULT:
    'Đầu thư đã tắt không thể là đầu thư mặc định.',
  ACCOUNTING_TERMS_NO_MODULE:
    'Điều khoản đang dùng phải áp cho Bán hàng, Mua hàng hoặc cả hai.',
  ACCOUNTING_TERMS_TEMPLATE:
    'Điều khoản có phần app không điền được: chỉ hỗ trợ tên ô đặt giữa hai dấu ngoặc nhọn đôi.',
  ACCOUNTING_TERMS_DISABLED: 'Điều khoản {{name}} đã tắt.',
  ACCOUNTING_TERMS_NOT_APPLICABLE:
    'Điều khoản {{name}} không áp dụng cho loại chứng từ này.',
};

export const invoiceFields = {
  tcName: 'Điều khoản và điều kiện',
  terms: 'Nội dung điều khoản',
  letterHead: 'Đầu thư',
  groupSameItems: 'Gộp mặt hàng giống nhau khi in',
  selectPrintHeading: 'Tiêu đề in',
  language: 'Ngôn ngữ in',
};

export const invoiceMessages = {
  printTitle: 'In ấn và điều khoản',
};
