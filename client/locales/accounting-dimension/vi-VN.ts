/** Chữ tiếng Việt của B11: chiều kế toán, bộ lọc chiều, phân bổ trung tâm chi phí và dự án; bản tiếng Anh ở `en-US.ts`. */

export const errors = {
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE:
    'Không lập chiều kế toán từ danh mục này được. Chọn một danh mục không thuộc sổ sách.',
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE_USED:
    'Danh mục này đã là một chiều kế toán.',
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE_LOCKED:
    'Danh mục của chiều kế toán không đổi được sau khi đã tạo.',
  ACCOUNTING_DIMENSION_DEFAULTS_ONE:
    'Chỉ được một dòng mặc định: ứng dụng có một công ty.',
  ACCOUNTING_DIMENSION_DEFAULT_VALUE:
    'Giá trị mặc định không phải một bản ghi của danh mục của chiều.',
  ACCOUNTING_DIMENSION_OFFSETTING_ACCOUNT_REQUIRED:
    'Chọn tài khoản đối ứng để tự ghi bút toán cân bằng.',
  ACCOUNTING_DIMENSION_NO_FREE_SLOT:
    'Năm chỗ của chiều kế toán đã dùng hết, kể cả chiều đã tắt: chiều giữ chỗ của nó cho các bút toán đã ghi.',
  ACCOUNTING_DIMENSION_SLOT_LOCKED:
    'Chỗ của chiều do hệ thống cấp và không đổi được.',
  ACCOUNTING_DIMENSION_IN_USE:
    'Chiều này đã có bút toán trong sổ cái. Hãy tắt nó thay vì xoá.',
  ACCOUNTING_DIMENSION_FORBIDDEN: 'Bạn không được sửa chiều kế toán.',
  ACCOUNTING_DIMENSION_VALUE_UNKNOWN:
    'Giá trị này không phải một bản ghi của chiều.',
  ACCOUNTING_DIMENSION_FILTER_DIMENSION:
    'Chọn Trung tâm chi phí, Dự án hoặc một chiều kế toán.',
  ACCOUNTING_DIMENSION_FILTER_ACCOUNT_USED:
    'Tài khoản này đã nằm trong một bộ lọc khác của cùng chiều.',
  ACCOUNTING_DIMENSION_REQUIRED_PL:
    'Bút toán thu nhập hoặc chi phí phải có giá trị cho chiều này.',
  ACCOUNTING_DIMENSION_REQUIRED_BS:
    'Bút toán tài sản, nợ phải trả hoặc vốn chủ sở hữu phải có giá trị cho chiều này.',
  ACCOUNTING_DIMENSION_MANDATORY_ACCOUNT:
    'Một bộ lọc bắt buộc chiều này cho tài khoản này. Hãy điền.',
  ACCOUNTING_DIMENSION_VALUE_NOT_ALLOWED:
    'Một bộ lọc không cho dùng giá trị này của chiều với tài khoản này.',
  ACCOUNTING_CCA_PERCENTAGE: 'Mỗi tỷ lệ phải lớn hơn 0 và tối đa 100.',
  ACCOUNTING_CCA_PERCENTAGE_TOTAL: 'Các tỷ lệ phải cộng đúng 100.',
  ACCOUNTING_CCA_VALID_FROM:
    'Ngày hiệu lực phải sau bút toán cuối cùng của trung tâm chi phí chính.',
  ACCOUNTING_CCA_DUPLICATE:
    'Đã có một bản phân bổ được duyệt cùng trung tâm chính và cùng ngày bắt đầu.',
  ACCOUNTING_CCA_COST_CENTER_GROUP:
    'Không phân bổ cho nhóm được. Chọn trung tâm chi phí có ghi sổ.',
  ACCOUNTING_CCA_COST_CENTER_DISABLED: 'Trung tâm chi phí này đã ngừng dùng.',
  ACCOUNTING_CCA_MAIN_IN_CHILDREN:
    'Trung tâm chính không được nằm trong danh sách trung tâm nhận phân bổ.',
  ACCOUNTING_CCA_MAIN_IS_CHILD:
    'Trung tâm này đã là một phần nhận của một bản phân bổ được duyệt khác.',
  ACCOUNTING_CCA_CHILD_IS_MAIN:
    'Một trung tâm trong danh sách là trung tâm chính của một bản phân bổ được duyệt khác.',
  ACCOUNTING_CCA_FORBIDDEN: 'Bạn không được sửa phân bổ trung tâm chi phí.',
  ACCOUNTING_PROJECT_DATES:
    'Ngày kết thúc dự kiến không được trước ngày bắt đầu dự kiến.',
};

export const catalogTypes = {
  project: 'Dự án',
  accountingDimension: 'Chiều kế toán',
  accountingDimensionFilter: 'Bộ lọc chiều kế toán',
};
export const catalogFields = {
  status: 'Tình trạng',
  expectedStartDate: 'Ngày bắt đầu dự kiến',
  expectedEndDate: 'Ngày kết thúc dự kiến',
  notes: 'Ghi chú',
  slot: 'Chỗ',
  accountingDimension: 'Chiều',
  fieldname: 'Trường',
  allowOrRestrict: 'Cho phép hay hạn chế',
  applyRestrictionOnValues: 'Áp dụng cho các giá trị bên dưới',
  defaultDimension: 'Giá trị mặc định',
  mandatoryForBs: 'Bắt buộc với tài khoản bảng cân đối',
  mandatoryForPl: 'Bắt buộc với tài khoản thu nhập và chi phí',
  automaticallyPostBalancingAccountingEntry: 'Tự ghi bút toán cân bằng',
  offsettingAccount: 'Tài khoản đối ứng',
  filterAccount: 'Tài khoản',
  isMandatory: 'Bắt buộc',
  dimensionValue: 'Giá trị',
};
export const catalogLines = {
  dimensionDefaults: 'Mặc định',
  dimensionFilterAccounts: 'Tài khoản áp dụng',
  dimensionFilterValues: 'Giá trị',
};
export const catalogOptions = {
  status: {
    open: 'Đang mở',
    onHold: 'Tạm dừng',
    completed: 'Đã xong',
    cancelled: 'Đã huỷ',
  },
  allowOrRestrict: { allow: 'Chỉ cho phép', restrict: 'Hạn chế' },
};

export const dimension = {
  source: {
    placeholder: 'Chọn danh mục',
    none: 'Chưa có danh mục để chọn',
    loading: 'Đang tải',
    valuePlaceholder: 'Chọn giá trị',
    needDimension: 'Chọn chiều trước',
  },
  fold: {
    title: 'Chiều kế toán',
    none: 'Chưa chọn',
    fromHead: 'Theo phần đầu',
  },
  fields: {
    dimension1: 'Chiều 1',
    dimension2: 'Chiều 2',
    dimension3: 'Chiều 3',
    dimension4: 'Chiều 4',
    dimension5: 'Chiều 5',
    project: 'Dự án',
  },
};

export const costCenterAllocation = {
  title: 'Phân bổ trung tâm chi phí',
  fields: {
    mainCostCenter: 'Trung tâm chi phí chính',
    validFrom: 'Có hiệu lực từ',
    costCenter: 'Trung tâm chi phí',
    percentage: 'Tỷ lệ',
  },
  screen: {
    createFailed: 'Chưa lưu được phân bổ.',
    created: 'Đã lưu phân bổ {{number}}.',
    save: 'Lưu',
    saveApprove: 'Lưu và duyệt',
    infoTab: 'Thông tin',
    cancelNote: 'Huỷ phân bổ này thì các chứng từ ghi sau không còn được chia theo nó; sổ đã ghi không đổi.',
    later: 'Phân bổ {{allocation}} bắt đầu từ {{from}} cho cùng trung tâm chi phí chính, nên phân bổ này chỉ áp dụng đến ngày trước đó.',
    totalOk: 'Tổng {{total}}%',
    totalOff: 'Tổng {{total}}%, còn lệch {{rest}}%. Tổng phải bằng 100%.',
    totalHint: 'Tổng các dòng phải bằng 100%.',
    new: 'Thêm phân bổ',
    newTitle: 'Phân bổ trung tâm chi phí mới',
  },
  lines: { allocationPercentages: 'Phân bổ' },
};

/** `catalogs.<key>`: the texts of the three catalog screens. */
export const catalogScreens = {
  project: {
    title: 'Dự án',
    description:
      'Dự án để gắn vào chứng từ và xem lãi lỗ theo từng dự án.',
    new: 'Thêm dự án',
    newTitle: 'Dự án mới',
    emptyTitle: 'Chưa có dự án',
    emptyText: 'Thêm dự án để gắn vào hoá đơn, chứng từ thanh toán và phiếu kế toán.',
  },
  accountingDimension: {
    title: 'Chiều kế toán',
    description:
      'Một chiều ngoài tài khoản và trung tâm chi phí (phòng ban, khu vực, kênh bán…) ghi trên chứng từ và lọc được báo cáo. Có tối đa 5 chiều.',
    new: 'Thêm chiều',
    newTitle: 'Chiều kế toán mới',
    emptyTitle: 'Chưa có chiều kế toán',
    emptyText: 'Thêm chiều đầu tiên, rồi bật chiều kế toán trong Cài đặt kế toán.',
  },
  accountingDimensionFilter: {
    title: 'Bộ lọc chiều kế toán',
    description:
      'Giới hạn giá trị của một chiều theo tài khoản: chỉ cho phép hoặc cấm một số giá trị, hoặc bắt buộc phải chọn chiều.',
    new: 'Thêm bộ lọc',
    newTitle: 'Bộ lọc chiều mới',
    emptyTitle: 'Chưa có bộ lọc chiều',
    emptyText: 'Thêm bộ lọc để giới hạn giá trị của một chiều ở những tài khoản nhất định.',
  },
};

export const catalogGroups = { accountingDimensions: 'Chiều kế toán' };
