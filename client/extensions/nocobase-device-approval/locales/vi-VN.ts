import type { DeviceApprovalLocale } from './en-US.js';

const viVN: DeviceApprovalLocale = {
  formFeedback: {
    field: 'Giá trị này không hợp lệ. Hãy kiểm tra rồi thử lại.',
    invalid: 'Hãy kiểm tra các trường được đánh dấu rồi thử lại.',
    failed: 'Không lưu được. Dữ liệu bạn nhập vẫn được giữ lại. Hãy thử lại.',
    network:
      'Không kết nối được. Kiểm tra kết nối rồi thử lại. Dữ liệu bạn nhập vẫn được giữ lại.',
    denied:
      'Quyền hiện tại của bạn không cho phép gửi biểu mẫu này. Dữ liệu bạn nhập vẫn được giữ lại.',
  },
  'deviceApproval.title': 'Cấp quyền cho thiết bị',
  'deviceApproval.description':
    'Một dòng lệnh hoặc thiết bị khác đang yêu cầu đăng nhập bằng tài khoản của bạn. Chỉ duyệt nếu chính bạn đã bắt đầu đăng nhập.',
  'deviceApproval.enterCode': 'Nhập mã đang hiển thị trên thiết bị của bạn.',
  'deviceApproval.codeLabel': 'Mã',
  'deviceApproval.continue': 'Tiếp tục',
  'deviceApproval.checking': 'Đang kiểm tra mã…',
  'deviceApproval.confirm':
    'Kiểm tra mã này có khớp với mã trên thiết bị của bạn không.',
  'deviceApproval.client': 'Yêu cầu từ {{client}}',
  'deviceApproval.approve': 'Duyệt',
  'deviceApproval.approving': 'Đang duyệt…',
  'deviceApproval.deny': 'Từ chối',
  'deviceApproval.denying': 'Đang từ chối…',
  'deviceApproval.approved':
    'Đã duyệt thiết bị. Quay lại cửa sổ dòng lệnh để tiếp tục; bạn có thể đóng trang này.',
  'deviceApproval.denied':
    'Đã từ chối yêu cầu. Thiết bị chưa được đăng nhập; bạn có thể đóng trang này.',
  'deviceApproval.expired':
    'Mã này đã hết hạn. Hãy bắt đầu đăng nhập lại trên thiết bị.',
  'deviceApproval.invalid':
    'Mã này không hợp lệ. Đối chiếu với thiết bị rồi thử lại.',
  'deviceApproval.notYours': 'Mã này đang được một tài khoản khác duyệt.',
  'deviceApproval.error': 'Đã có lỗi xảy ra. Hãy thử lại.',
  'deviceApproval.retry': 'Thử lại',
  'deviceApproval.otherCode': 'Nhập mã khác',
};

export default viVN;
