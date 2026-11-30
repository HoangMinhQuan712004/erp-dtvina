/** add-e1: the small fields ERPNext's masters have (include in gross, priority and estimated cost, the container flag and coordinates, the symbol and common code of a unit, the number format of a currency). */

export const catalogFields = {
  includeInGross: 'Tính vào lãi gộp',
  priority: 'Ưu tiên',
  estimatedCosting: 'Chi phí ước tính',
  isContainer: 'Là thùng chứa',
  latitude: 'Vĩ độ',
  longitude: 'Kinh độ',
  symbol: 'Ký hiệu',
  commonCode: 'Mã chung',
};

export const catalogOptions = {
  priority: {
    low: 'Thấp',
    medium: 'Trung bình',
    high: 'Cao',
  },
};

export const currencyFields = {
  numberFormat: 'Định dạng số',
};

/** The formats are the same text in every language. */
export const currencyOptions = {
  numberFormat: {
    commaDot2: '#,###.##',
    dotComma2: '#.###,##',
    spaceDot2: '# ###.##',
    spaceComma2: '# ###,##',
    apostropheDot2: "#'###.##",
    commaSpaceDot2: '#, ###.##',
    indian: '#,##,###.##',
    commaDot3: '#,###.###',
    dot0: '#.###',
    comma0: '#,###',
  },
};

/** The Actions menu of an account's form (account.js). */
export const accountActions = {
  menu: 'Thao tác',
  merge: 'Gộp tài khoản',
  rename: 'Cập nhật tên / số tài khoản',
  toGroup: 'Chuyển thành nhóm',
  toLedger: 'Chuyển thành không phải nhóm',
  failed: 'Không thực hiện được. Hãy thử lại.',
  mergeTitle: 'Gộp vào tài khoản đã có',
  mergeAction: 'Gộp',
  mergeText:
    '{{account}} sẽ mất đi và tài khoản bạn chọn thay chỗ, cùng các bút toán và tài khoản con. Không hoàn tác được.',
  into: 'Tài khoản giữ lại',
  noun: 'tài khoản',
  intoRequired: 'Hãy chọn tài khoản để gộp vào.',
  merged: 'Đã gộp tài khoản.',
  renameTitle: 'Cập nhật số / tên tài khoản',
  renameAction: 'Cập nhật',
  accountName: 'Tên tài khoản',
  accountNumber: 'Số tài khoản',
  nameRequired: 'Hãy nhập tên tài khoản.',
  renamed: 'Đã cập nhật tài khoản.',
  convertedToGroup: 'Tài khoản đã thành nhóm.',
  convertedToLedger: 'Tài khoản không còn là nhóm.',
};
