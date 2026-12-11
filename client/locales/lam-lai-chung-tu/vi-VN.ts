/** Lời của docs/design/lam-lai-chung-tu.md: Quy trình duyệt, Đánh số, In ấn, Excel và Công ty làm lại. */
export const chungTu = {
  print: {
    search: 'Tìm mẫu theo tên hoặc loại chứng từ',
    viewLabel: 'Mẫu in',
    state: { builtin: 'Mẫu chuẩn', custom: 'Mẫu riêng' },
    views: {
      all: 'Tất cả ({{count}})',
      custom: 'Mẫu riêng ({{count}})',
      builtin: 'Mẫu chuẩn ({{count}})',
      customHint: 'Mẫu do công ty tải lên',
      builtinHint: 'Mẫu đi kèm phần mềm, tự cập nhật khi phần mềm lên bản mới',
    },
    upload: {
      step: 'In cho',
      originalTitle:
        'Chưa có tệp Word? Tải mẫu gốc của {{target}} về, sửa rồi tải lên.',
      original: 'Tải mẫu gốc',
      originalNone:
        'Loại này chưa có mẫu gốc để tải. Chọn một loại khác để lấy mẫu.',
      tags: 'Xem thẻ dữ liệu dùng được',
      logo: 'Muốn có logo: dán sẵn ảnh vào tệp Word. Riêng hoá đơn bán và hoá đơn mua, ảnh đầu thư của công ty tự lên bản in khi mẫu có ảnh giữ chỗ {d.letterHeadImage}.',
      done: 'Đã lưu mẫu {{name}}.',
      tryNow: 'Thử in ngay',
      later: 'Để sau',
    },
    note: { releaseUpdate: 'Cập nhật theo tệp của bản phát hành mới' },
  },
  process: {
    tab: 'Theo loại chứng từ',
    search: 'Tìm loại chứng từ',
    whoApproves: 'Ai duyệt',
    noneYet: 'Loại này chưa có bước duyệt, chứng từ được xác nhận ngay.',
    tryOrder:
      'Luồng được xét từ trên xuống; luồng mặc định dùng khi không luồng nào khớp.',
    addStep: 'Thêm bước duyệt',
    conditionalHint:
      'Dùng khi muốn mỗi loại chứng từ đi một luồng khác nhau (ví dụ hoá đơn trên 100 triệu thì thêm giám đốc). Luồng được xét từ trên xuống, luồng mặc định dùng khi không luồng nào khớp.',
    addConditional: 'Thêm luồng theo điều kiện',
    backToList: 'Về danh sách loại chứng từ',
    waiting: 'Chứng từ đang chờ duyệt ({{count}})',
    waitingNone: 'Hiện không có chứng từ nào đang chờ duyệt.',
    seeAll: 'Xem tất cả',
    stepN: 'Bước {{index}} ({{title}})',
    onlyWhen: 'chỉ khi {{when}}',
    step: {
      routeTitle: 'Thêm bước duyệt',
      title: 'Thêm bước duyệt cho {{type}}',
      description: 'Bước mới nằm trong luồng mặc định của loại này.',
      q1: 'Ai duyệt?',
      who: {
        user: 'Một người cụ thể',
        head: 'Trưởng đơn vị của người lập',
        role: 'Người giữ vai trò',
        other:
          'Khác (phó đơn vị, theo trường của chứng từ, chuỗi trưởng đơn vị…)',
      },
      headLevel: 'Lên mấy cấp',
      headLevelHint: '1 là đơn vị của chứng từ, 2 là đơn vị trên nó.',
      q2: 'Khi nào cần duyệt?',
      always: 'Mọi {{type}}',
      onlyWhen: 'Chỉ khi…',
      q3: 'Bước này tên gì?',
      defaultTitle: 'Duyệt bước {{index}}',
      after: 'Đứng sau bước nào?',
      sentenceAlways: 'Mọi {{type}} cần {{who}} duyệt.',
      sentenceWhen: '{{type}} khi {{when}} cần {{who}} duyệt.',
      noValue: 'Chưa chọn giá trị.',
      needCondition: 'Chọn điều kiện cho bước này, hoặc chọn "Mọi" ở trên.',
      fixMarked: 'Còn chỗ chưa điền, xem các ô báo đỏ.',
      waitingNote:
        'Có {{count}} {{type}} đang chờ duyệt: các chứng từ này giữ luồng cũ; chứng từ gửi duyệt sau khi lưu theo luồng mới.',
      multi: 'Nhiều người duyệt cùng bước',
      multiHint:
        'Chỉ dùng khi một bước có nhiều người cùng duyệt. Bước thường chỉ cần một người thì để như mặc định.',
      save: 'Lưu bước duyệt',
      commonFields: 'Hay dùng',
      allFields: 'Tất cả trường',
      saved: 'Đã thêm bước duyệt.',
    },
  },
  numbering: {
    seriesCount: '{{count}} mẫu số',
    kindFilter: 'Loại',
    replace: 'Đổi mẫu số',
    replaceTitle: 'Đổi mẫu số',
    replaceNoteTitle: 'Thay cho mẫu {{pattern}}',
    replaceNote:
      'Số đã cấp giữ nguyên. Khi lưu, mẫu cũ ngừng dùng và số mới theo mẫu mới, với cùng điều kiện áp dụng. Nếu mẫu mới bị từ chối, mẫu cũ vẫn dùng như trước.',
  },
  printTitles: {
    tags: 'Thẻ dữ liệu',
    log: 'Nhật ký in ấn',
  },
  excelRecords: { none: 'Lần nhập này không ghi bản ghi nào.' },
  company: { sample: 'Ví dụ: số tiền 1234567,891 hiện là {{sample}}.' },
  excelLimits: {
    action: 'Giới hạn nhập',
    title: 'Giới hạn nhập Excel',
    description: 'Số dòng tối đa mỗi lần nhập và thời gian giữ tệp.',
    maxRows: 'Số dòng tối đa mỗi lần nhập',
    hint: 'Từ 1 đến 50.000, mặc định 5.000.',
    invalid: 'Nhập số nguyên từ 1 đến 50.000.',
    files:
      'Tệp đã tải lên hoặc xuất được giữ {{days}} ngày rồi xoá khỏi máy chủ. Dòng nhật ký vẫn còn.',
    save: 'Lưu',
    saved: 'Đã lưu giới hạn nhập',
  },
};
