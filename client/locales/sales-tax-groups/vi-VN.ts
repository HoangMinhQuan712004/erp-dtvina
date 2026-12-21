/** Bán hàng đợt 6: nhóm ngành tính thuế (Điều 12 khoản 2 Luật GTGT) và địa điểm kinh doanh. */

export const types = {
  taxIndustryGroup: 'Nhóm ngành tính thuế',
  businessLocation: 'Địa điểm kinh doanh',
};

export const common = {
  taxIndustryGroup: 'Nhóm ngành tính thuế',
  businessLocation: 'Địa điểm kinh doanh',
};

export const catalogs = {
  taxIndustryGroup: {
    title: 'Nhóm ngành tính thuế',
    description:
      'Bốn nhóm ngành của Điều 12 khoản 2 Luật Thuế GTGT và tỷ lệ % tính thuế của từng nhóm theo ngày áp dụng.',
    new: 'Thêm nhóm ngành',
    newTitle: 'Nhóm ngành mới',
    emptyTitle: 'Chưa có nhóm ngành nào',
    emptyText: 'Bốn nhóm của luật được tạo sẵn khi cài đặt.',
  },
  businessLocation: {
    title: 'Địa điểm kinh doanh',
    description:
      'Nơi bán hàng của công ty: trụ sở, chi nhánh, cửa hàng. Hoá đơn bán ghi địa điểm nơi bán.',
    new: 'Thêm địa điểm',
    newTitle: 'Địa điểm mới',
    emptyTitle: 'Chưa có địa điểm nào',
    emptyText: 'Thêm địa điểm để ghi trên hoá đơn bán.',
    codeHint:
      'Chưa có văn bản quy định dạng mã này, nên ô để tự do. Nhập đúng mã hệ thống hoá đơn điện tử cấp cho địa điểm.',
  },
};

export const fields = {
  taxIndustryGroup: 'Nhóm ngành tính thuế',
  taxKind: 'Loại thuế',
  taxIndustryRate: 'Tỷ lệ (%)',
  effectiveFrom: 'Áp dụng từ',
  province: 'Tỉnh, thành',
  isHead: 'Là trụ sở chính',
  tcEinvoiceCode: 'Mã địa điểm trên hoá đơn điện tử',
  openedOn: 'Ngày mở',
  closedOn: 'Ngày đóng',
};

export const lines = {
  taxRates: 'Tỷ lệ theo ngày áp dụng',
};

export const options = {
  taxKind: {
    vat: 'Thuế GTGT',
    pit: 'Thuế thu nhập cá nhân',
  },
};

export const groups = {
  salesSetup: 'Thiết lập',
};

export const errors = {
  SALES_LOCATION_ONE_HEAD:
    'Chỉ có một trụ sở chính. Không thêm trụ sở thứ hai, và không xoá, tắt hay bỏ dấu trụ sở duy nhất.',
  SALES_LOCATION_CLOSED:
    'Địa điểm {{location}} không hoạt động vào ngày hoá đơn.',
  SALES_TAX_GROUP_REQUIRED:
    '{{item}}: hoá đơn không tách thuế cần chọn nhóm ngành tính thuế.',
  SALES_TAX_RATE_DUPLICATE:
    'Loại thuế này đã có một tỷ lệ áp dụng từ ngày đó.',
};
