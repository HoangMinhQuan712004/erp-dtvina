/** Trang Cài đặt hệ thống: những chỗ đang kẹt hoặc còn thiếu (cai-dat-5-man-v2, 00), và tab Công ty. */
const settingsAttention = {
  unknown:
    'Chưa lấy được tình trạng các module, nên chưa biết chỗ nào cần xem.',
  retry: 'Thử lại',
  later: 'Để sau',
  more_one: 'và {{count}} việc khác ở dưới',
  more_other: 'và {{count}} việc khác ở dưới',
  calm: 'Không có chỗ nào cần xem.',
  stuck: {
    label: 'Đang kẹt việc',
    unit: {
      noHead_one:
        '{{count}} chứng từ đang chờ vì {{unit}} chưa có trưởng đơn vị',
      noHead_other:
        '{{count}} chứng từ đang chờ vì {{unit}} chưa có trưởng đơn vị',
      noReceiver_one:
        '{{count}} chứng từ đang chờ vì {{unit}} chưa có ai nhận việc',
      noReceiver_other:
        '{{count}} chứng từ đang chờ vì {{unit}} chưa có ai nhận việc',
      approverDisabled_one:
        '{{count}} chứng từ của {{unit}} đang chờ người duyệt đã bị tắt tài khoản',
      approverDisabled_other:
        '{{count}} chứng từ của {{unit}} đang chờ người duyệt đã bị tắt tài khoản',
    },
    generic: {
      noHead_one: '{{count}} chứng từ đang chờ vì thiếu trưởng đơn vị',
      noHead_other: '{{count}} chứng từ đang chờ vì thiếu trưởng đơn vị',
      noReceiver_one: '{{count}} chứng từ đang chờ vì chưa có ai nhận việc',
      noReceiver_other: '{{count}} chứng từ đang chờ vì chưa có ai nhận việc',
      approverDisabled_one:
        '{{count}} chứng từ đang chờ người duyệt đã bị tắt tài khoản',
      approverDisabled_other:
        '{{count}} chứng từ đang chờ người duyệt đã bị tắt tài khoản',
    },
    effect: {
      noHead:
        'Bước “Trưởng đơn vị” chưa có ai nhận. Đặt trưởng đơn vị thì chứng từ có người xử lý.',
      noReceiver:
        'Việc gửi tới đơn vị này chưa có ai nhận. Thêm người nhận hoặc đổi nơi gửi.',
      approverDisabled:
        'Tài khoản duyệt đã bị tắt nên chứng từ nằm yên. Đổi người duyệt hoặc uỷ quyền.',
    },
    others_one: 'Còn {{count}} đơn vị khác cũng đang kẹt.',
    others_other: 'Còn {{count}} đơn vị khác cũng đang kẹt.',
    button: { setHead: 'Đặt trưởng đơn vị', open: 'Mở đơn vị' },
  },
  company: {
    label: 'Còn thiếu',
    taxId: 'Mã số thuế',
    address: 'Địa chỉ',
    missingBoth: 'Thiếu mã số thuế và địa chỉ',
    missing: { taxId: 'Thiếu mã số thuế', address: 'Thiếu địa chỉ' },
    titleBoth: 'Chưa có mã số thuế và địa chỉ',
    title: { taxId: 'Chưa có mã số thuế', address: 'Chưa có địa chỉ' },
    effect:
      'Thiếu thông tin này thì hoá đơn bán hàng không phát hành được và tờ khai thuế GTGT không lập được.',
    effectPlain: 'Thiếu thông tin này thì đầu trang chứng từ in ra bị thiếu.',
    button: 'Điền thông tin',
  },
  fresh: {
    label: 'Bắt đầu từ đây',
    title: 'Điền tên thật, mã số thuế và địa chỉ của công ty',
    effect:
      'Ba thông tin này in trên mọi hoá đơn, phiếu thu chi và tờ khai thuế.',
    effectPlain: 'Ba thông tin này in ở đầu mọi chứng từ.',
  },
  noUnit: {
    say_one: '{{count}} người chưa được xếp vào đơn vị nào',
    say_other: '{{count}} người chưa được xếp vào đơn vị nào',
    button: 'Xếp đơn vị',
  },
  invitations: {
    say_one: '{{count}} lời mời đã hết hạn, chưa ai nhận',
    say_other: '{{count}} lời mời đã hết hạn, chưa ai nhận',
    button: 'Gửi lại',
  },
  push: {
    say_one: '{{count}} người chưa bật thông báo đẩy trên máy nào',
    say_other: '{{count}} người chưa bật thông báo đẩy trên máy nào',
    label: 'Việc nên làm trước',
    button: 'Gửi lời nhắc',
    view: 'Xem kênh gửi',
  },
  noUnits: { say: 'Chưa có đơn vị nào', button: 'Thêm đơn vị' },
  noRoles: { say: 'Chưa có vai trò cho công việc nào', button: 'Tạo vai trò' },
  onlyYou: { say: 'Mới có bạn', button: 'Thêm người' },
};

export const companyPage = {
  complete: 'Đủ thông tin để in trên chứng từ và lập tờ khai thuế.',
  fill: { taxId: 'Điền mã số thuế', address: 'Điền địa chỉ' },
  tabs: { info: 'Thông tin', log: 'Nhật ký' },
  printedWith: 'Chứng từ đang in với đầu thư {{name}}',
  noLetterHead: 'Chứng từ in với thông tin công ty ở trên',
  bar: {
    edited: 'Đã sửa {{name}}',
    editedMany: 'Đã sửa {{count}} ô',
    follows: 'Đầu trang bên phải đã đổi theo',
    failed: 'Chưa lưu được: sửa {{count}} ô có lỗi',
  },
  numbers: {
    numberFormat: 'Định dạng số',
    currencyPrecision: 'Số lẻ của tiền',
    floatPrecision: 'Số lẻ của số lượng, đơn giá',
    roundingMethod: 'Cách làm tròn',
    useNumberFormatFromCurrency: 'Theo định dạng của tiền tệ',
    follow: 'Theo định dạng số',
    on: 'Bật',
    off: 'Tắt',
  },
  changeLetterHead: 'Đổi đầu thư ở In ấn',
  log: {
    fill: 'Điền',
    edit: 'Sửa',
    clear: 'Xoá',
    time: 'Thời gian',
    actor: 'Người làm',
    change: 'Thay đổi',
    system: 'Hệ thống',
    empty: 'Chưa có lần sửa nào',
    emptyHint:
      'Mỗi lần lưu thông tin công ty sẽ hiện ở đây, kèm người làm và giá trị trước, sau.',
    more: 'Xem thêm',
  },
};

export default settingsAttention;
