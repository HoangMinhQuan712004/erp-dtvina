import type { AppServerResource } from './en-US.js';

const viVN: AppServerResource = {
  approval: {
    flows: {
      defaultTitle: 'Luồng mặc định',
    },
    notices: {
      onBehalfOf: '(uỷ quyền từ {{from}})',
      assigned: {
        title: 'Cần duyệt: {{type}} {{number}}',
        body: '{{submitter}} gửi {{type}} {{number}} cho bạn duyệt.',
      },
      forwarded: {
        title: 'Cần duyệt: {{type}} {{number}}',
        body: '{{type}} {{number}} của {{submitter}} được chuyển cho bạn duyệt.',
      },
      consulted: {
        title: 'Xin ý kiến: {{type}} {{number}}',
        body: '{{actor}} xin ý kiến của bạn về {{type}} {{number}} của {{submitter}}.',
      },
      reminder: {
        title: 'Nhắc duyệt: {{type}} {{number}}',
        body: '{{type}} {{number}} của {{submitter}} vẫn đang chờ bạn duyệt.',
      },
      returned: {
        title: 'Bị trả lại: {{type}} {{number}}',
        body: '{{type}} {{number}} đã bị trả lại cho bạn. Mở chứng từ để xem lý do.',
      },
      approved: {
        title: 'Đã duyệt: {{type}} {{number}}',
        body: '{{type}} {{number}} đã được duyệt.',
      },
      delegation: {
        title: 'Bạn được uỷ quyền duyệt',
        body: 'Từ {{start}} đến {{end}}, việc duyệt của {{from}} giao cho bạn.',
      },
    },
  },
  assignment: {
    notices: {
      due: 'Hạn {{due}}.',
      queued: {
        title: 'Việc cần chia: lập {{target}} từ {{number}}',
        body: 'Việc lập {{target}} từ {{source}} {{number}} đang chờ trong hàng chờ của {{unit}}.',
      },
      assigned: {
        title: 'Việc giao bạn: lập {{target}} từ {{number}}',
        body: 'Bạn được giao lập {{target}} từ {{source}} {{number}} ({{unit}}).',
      },
      returned: {
        title: 'Việc bị trả lại: lập {{target}} từ {{number}}',
        body: '{{actor}} đã trả lại việc lập {{target}} từ {{source}} {{number}}. Mở để xem lý do.',
      },
      takenBack: {
        title: 'Việc được thu hồi: lập {{target}} từ {{number}}',
        body: '{{actor}} đã thu hồi việc lập {{target}} từ {{source}} {{number}}.',
      },
      cancelled: {
        title: 'Việc đã huỷ: lập {{target}} từ {{number}}',
        body: '{{source}} {{number}} đã huỷ hoặc đóng, không cần lập {{target}} nữa.',
      },
      dispatchOverdue: {
        title: 'Chưa chia việc: lập {{target}} từ {{number}}',
        body: 'Việc lập {{target}} từ {{source}} {{number}} nằm trong hàng chờ của {{unit}} quá hạn chia.',
      },
      workOverdue: {
        title: 'Quá hạn: lập {{target}} từ {{number}}',
        body: 'Việc lập {{target}} từ {{source}} {{number}} đã quá hạn.',
      },
      escalated: {
        title: 'Việc quá hạn ở {{unit}}: lập {{target}} từ {{number}}',
        body: 'Việc lập {{target}} từ {{source}} {{number}} ở {{unit}} vẫn chưa xong sau lần nhắc.',
      },
    },
  },
  recordComments: {
    notices: {
      mention: {
        title: '{{author}} nhắc đến bạn: {{type}} {{number}}',
        body: '{{author}} nhắc đến bạn trong một bình luận về {{type}} {{number}}.',
      },
    },
  },
  excel: {
    values: { yes: 'Có', no: 'Không' },
    status: {
      draft: 'Nháp',
      review: 'Đang duyệt',
      returned: 'Bị trả lại',
      approved: 'Đã duyệt',
      active: 'Đang thực hiện',
      paused: 'Tạm dừng',
      completed: 'Hoàn thành',
      closed: 'Đã đóng',
      cancelled: 'Đã huỷ',
    },
    columns: {
      code: 'Mã',
      referenceNo: 'Số tham chiếu',
      number: 'Số chứng từ',
      unitId: 'Mã đơn vị',
    },
    guide: {
      catalog: 'Mã của một bản ghi trong danh mục',
      choice: 'Một trong: {{values}}',
      code: 'Khoá: mã đã có thì cập nhật, mã mới thì thêm, để trống thì hệ thống cấp mã',
      reference:
        'Khoá, bắt buộc: các dòng cùng số tham chiếu gộp thành một chứng từ',
      required: 'Bắt buộc',
      optional: 'Không bắt buộc, để trống thì giữ giá trị cũ',
      unit: 'Mã đơn vị, một trong các đơn vị của bạn',
      user: 'Tên đăng nhập hoặc email',
      boolean: '{{yes}} hoặc {{no}}',
      date: 'Ngày, dd/mm/yyyy',
      datetime: 'Ngày giờ, dd/mm/yyyy hh:mm',
      integer: 'Số nguyên',
      decimal: 'Số',
      text: 'Chữ, tối đa {{max}} ký tự',
      textFree: 'Chữ',
    },
    templateSuffix: 'file-mau',
    errorSheet: 'Dòng không nhập',
    errorColumn: 'Lý do không nhập',
    problems: {
      MISSING_KEY: 'Thiếu {{column}}',
      DUPLICATE_IN_FILE: 'Mã lặp lại trong file',
      DUPLICATE_KEY: 'Có nhiều bản ghi cùng khoá này',
      KEY_NOT_VISIBLE:
        'Khoá này đã có ở bản ghi nằm ngoài phạm vi bạn xem được',
      NOT_UPDATABLE: 'Bạn không được sửa bản ghi này',
      NOT_EDITABLE: 'Chứng từ không còn ở Nháp hoặc Bị trả lại ({{value}})',
      CREATE_DENIED: 'Bạn không được thêm bản ghi loại này',
      REQUIRED: 'Thiếu {{column}}',
      INVALID: '{{column}}: "{{value}}" không hợp lệ',
      NOT_A_NUMBER: '{{column}}: "{{value}}" không phải số',
      NOT_A_WHOLE_NUMBER: '{{column}}: "{{value}}" không phải số nguyên',
      NOT_A_DATE: '{{column}}: "{{value}}" không phải ngày (dd/mm/yyyy)',
      NOT_A_DATETIME: '{{column}}: "{{value}}" không phải ngày giờ',
      NOT_YES_NO: '{{column}}: "{{value}}" không phải Có hoặc Không',
      TOO_LONG: '{{column}} quá dài',
      REF_NOT_FOUND: '{{column}}: không có "{{value}}"',
      UNIT_NOT_ALLOWED: '{{column}}: "{{value}}" không phải đơn vị của bạn',
      LINE_FAILED: 'Một dòng khác của chứng từ này bị lỗi',
      CHANGED_SINCE_PREVIEW: 'Bản ghi đã bị sửa sau khi xem trước',
      REJECTED: 'Bị từ chối: {{value}}',
    },
    notices: {
      exportReady: {
        title: 'Đã xuất xong: {{type}}',
        body: 'File xuất {{rows}} dòng {{type}} đã sẵn sàng để tải.',
      },
      exportFailed: {
        title: 'Xuất không thành công: {{type}}',
        body: 'Lần xuất {{type}} dừng vì lỗi. Mở để xem lý do.',
      },
      importDone: {
        title: 'Lần nhập #{{seq}} đã xong: {{type}}',
        body: 'Thêm {{created}}, cập nhật {{updated}}, không nhập {{failed}}.',
      },
      importFailed: {
        title: 'Lần nhập #{{seq}} không thành công: {{type}}',
        body: 'Lần nhập {{type}} dừng vì lỗi. Mở để xem lý do.',
      },
      undoDone: {
        title: 'Đã hoàn tác lần nhập #{{seq}}: {{type}}',
        body: 'Hoàn tác {{undone}} bản ghi, giữ nguyên {{skipped}} bản ghi.',
      },
    },
  },
  notificationSettings: {
    test: {
      prefix: '[Thử]',
      channelTitle: 'Tin thử của kênh {{channel}}',
      channelBody: 'Bạn đọc được tin này nghĩa là kênh {{channel}} đang chạy.',
    },
    channels: { inbox: 'Hộp thư', push: 'Thông báo đẩy', email: 'Email' },
  },
};

export default viVN;
