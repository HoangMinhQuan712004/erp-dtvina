/** Chữ giao diện của U-B17: ngoại tệ, tỷ giá, đánh giá lại, sổ tài chính, bảo lãnh; xem `en-US.ts`. */

/** Danh sách và hộp thêm của ba danh mục (`catalogs.<khoá>`). */
export const catalogWords = {
  currency: {
    title: 'Tiền tệ',
    description: 'Các tiền tệ của sổ sách. Bật tiền tệ nào thì mới lập được chứng từ bằng tiền đó.',
    new: 'Thêm tiền tệ',
    newTitle: 'Tiền tệ mới',
    emptyTitle: 'Chưa có tiền tệ nào',
    emptyText: 'Thêm tiền tệ để lập chứng từ bằng ngoại tệ.',
  },
  currencyExchange: {
    title: 'Tỷ giá',
    description: 'Tỷ giá của một cặp tiền theo ngày. Chứng từ ngoại tệ lấy tỷ giá gần nhất không muộn hơn ngày của chứng từ.',
    new: 'Thêm tỷ giá',
    newTitle: 'Tỷ giá mới',
    emptyTitle: 'Chưa có tỷ giá nào',
    emptyText: 'Thêm tỷ giá cho cặp tiền và ngày để chứng từ ngoại tệ tự điền.',
  },
  financeBook: {
    title: 'Sổ tài chính',
    description: 'Tên các sổ ghi bút toán riêng, để báo cáo lọc theo sổ.',
    new: 'Thêm sổ tài chính',
    newTitle: 'Sổ tài chính mới',
    emptyTitle: 'Chưa có sổ tài chính nào',
    emptyText: 'Thêm sổ khi cần ghi riêng một nhóm bút toán.',
  },
};

/** Tab Tỷ giá của Cài đặt hệ thống › Kế toán (`accounting.fx`). */
export const fx = {
  tab: 'Tỷ giá',
  footerIndex: 'Nguồn ngoài mặc định tắt: tỷ giá nhập tay ở danh mục Tỷ giá.',
  on: 'Bật',
  off: 'Tắt',
  keySet: 'Đã đặt',
  source: { short: 'Nguồn tỷ giá', title: 'Nguồn tỷ giá', description: 'Nơi lấy tỷ giá khi ngày đó chưa có tỷ giá nào được lưu. Tỷ giá nhập tay luôn được giữ.' },
  labels: {enabled: 'Dùng nguồn tỷ giá ngoài', serviceProvider: 'Nhà cung cấp', apiEndpoint: 'Địa chỉ', accessKey: 'Khoá truy cập', reqParams: 'Tham số gửi đi', resultKey: 'Đường lấy kết quả'},
  hints: {
    enabled: 'Tắt thì thiếu tỷ giá là báo lỗi và người lập chứng từ tự nhập tỷ giá.',
    serviceProvider: 'Chọn nhà cung cấp có sẵn hoặc Tự khai báo.',
    apiEndpoint: 'Do nhà cung cấp quy định.',
    apiEndpointCustom: 'Địa chỉ https trả về tỷ giá. Dùng {transaction_date}, {from_currency}, {to_currency} cho ngày và cặp tiền.',
    accessKey: 'Nhà cung cấp này cần khoá truy cập.',
    accessKeySet: 'Đã có khoá; nhập khoá mới nếu muốn đổi.',
    reqParams: 'Do nhà cung cấp quy định.',
    reqParamsCustom: 'Mỗi dòng một tham số, dạng khoá = giá trị. Dùng {from_currency}, {to_currency}, {transaction_date}.',
    resultKey: 'Do nhà cung cấp quy định.',
    resultKeyCustom: 'Mỗi dòng một khoá, từ ngoài vào trong, dẫn tới tỷ giá trong kết quả.',
  },
  providers: {'frankfurter.dev': 'frankfurter.dev', 'exchangerate.host': 'exchangerate.host', 'frankfurter.dev - v2': 'frankfurter.dev v2', 'Custom': 'Tự khai báo'},
  fetch: {
    label: 'Lấy theo yêu cầu',
    hint: 'Lấy tỷ giá hôm nay cho mỗi tiền tệ đang bật. Tỷ giá đã nhập tay được giữ.',
    hintOff: 'Bật nguồn tỷ giá ngoài và lưu trước, rồi mới lấy được.',
    button: 'Lấy tỷ giá ngay',
    result: 'Đã ghi {{written}} tỷ giá, giữ {{skipped}} tỷ giá đã có, {{failed}} lần lấy lỗi.',
    resultOff: 'Nguồn tỷ giá đang tắt nên chưa lấy gì. Bật nguồn và lưu trước.',
    failed: 'Không lấy được tỷ giá. Thử lại sau.',
  },
  runs: {
    short: 'Lần lấy gần đây',
    title: 'Lần lấy gần đây',
    description: 'Các lần hệ thống lấy tỷ giá theo ngày và cặp tiền, mới nhất trước.',
    day: 'Ngày',
    pair: 'Cặp tiền',
    status: 'Kết quả',
    reason: 'Lý do',
    empty: 'Chưa có lần lấy nào.',
    states: {pending: 'Đang chờ', done: 'Xong', failed: 'Lỗi'},
  },
};

/** Ô tiền tệ và tỷ giá của chứng từ. */
export const invoiceFx = {
  rateSub: 'Số {{to}} cho 1 {{from}}',
  baseTotal: 'Quy đổi ra tiền công ty',
};

/** Chứng từ thanh toán ngoại tệ: phiếu lãi lỗ tỷ giá và nút chạy lại. */
export const payFx = {
  baseAmount: {
    receive: 'Số tiền thu (tiền công ty)',
    pay: 'Số tiền chi (tiền công ty)',
    internalTransfer: 'Số tiền chuyển (tiền công ty)',
  },
  journals: 'Lãi lỗ tỷ giá',
  notBooked: 'Chưa lập được phiếu lãi lỗ tỷ giá cho chứng từ này.',
  retry: 'Chạy lại',
  retryFailed: 'Chưa lập được phiếu lãi lỗ tỷ giá. Kiểm tra tài khoản lãi lỗ tỷ giá ở cài đặt công ty rồi chạy lại.',
};

/** Màn Đánh giá lại tỷ giá (`accounting.revaluation`). */
export const revaluation = {
  new: 'Thêm phiếu đánh giá lại',
  newTitle: 'Phiếu đánh giá lại tỷ giá mới',
  created: 'Đã tạo phiếu đánh giá lại',
  createFailed: 'Chưa tạo được phiếu đánh giá lại',
  infoTab: 'Thông tin',
  cancelNote: 'Huỷ phiếu đánh giá lại không huỷ các phiếu kế toán đã lập từ phiếu này.',
  getEntries: 'Lấy dòng',
  noRows: 'Bấm Lấy dòng để lấy các tài khoản ngoại tệ có chênh lệch tỷ giá đến ngày này.',
  allowanceHint: 'Lỗ làm tròn tối đa chấp nhận được, từ 0 đến dưới 1.',
  makeJournals: 'Tạo phiếu kế toán',
  reverse: 'Đảo',
  journals: 'Phiếu kế toán',
  failed: 'Chưa làm được. Thử lại sau.',
  save: 'Lưu nháp',
  saveApprove: 'Lưu và duyệt',
  col: {
    balance: 'Số dư',
    currentRate: 'Tỷ giá cũ',
    newRate: 'Tỷ giá mới',
    gainLoss: 'Lãi lỗ',
  },
};

/** Màn Bảo lãnh ngân hàng (`accounting.guaranteeScreen`). */
export const guaranteeScreen = {
  new: 'Thêm bảo lãnh',
  newTitle: 'Bảo lãnh ngân hàng mới',
  created: 'Đã tạo bảo lãnh',
  createFailed: 'Chưa tạo được bảo lãnh',
  infoTab: 'Thông tin',
  cancelNote: 'Huỷ bảo lãnh không ảnh hưởng sổ sách vì bảo lãnh không ghi sổ.',
  bank: 'Ngân hàng',
  margin: 'Ký quỹ và phí',
  save: 'Lưu nháp',
  saveApprove: 'Lưu và duyệt',
};
