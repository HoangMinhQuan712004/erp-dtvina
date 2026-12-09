/** Từ ngữ báo cáo theo Thông tư 133/2016 (màn hình): menu, tên mẫu, thẻ tóm tắt, ghi chú chế độ kế toán. */

export const financial = {
  tt133: {
    group: 'Thông tư 133',
    b01a: {
      menu: 'B01a Tình hình tài chính',
      title: 'B01a-DNN Báo cáo tình hình tài chính',
    },
    b01b: {
      menu: 'B01b Tình hình tài chính',
      title: 'B01b-DNN Báo cáo tình hình tài chính',
    },
    b01klt: {
      menu: 'B01 Tình hình tài chính (không hoạt động liên tục)',
      title: 'B01-DNNKLT Báo cáo tình hình tài chính',
    },
    b01sn: {
      menu: 'B01 Tình hình tài chính (siêu nhỏ)',
      title: 'B01-DNSN Báo cáo tình hình tài chính',
    },
    b02sn: {
      menu: 'B02 Kết quả kinh doanh (siêu nhỏ)',
      title: 'B02-DNSN Báo cáo kết quả hoạt động kinh doanh',
    },
    b02: {
      menu: 'B02 Kết quả kinh doanh',
      title: 'B02-DNN Báo cáo kết quả hoạt động kinh doanh',
    },
    b03: {
      menu: 'B03 Lưu chuyển tiền tệ',
      title: 'B03-DNN Báo cáo lưu chuyển tiền tệ',
    },
    f01: {
      menu: 'F01 Bảng cân đối tài khoản',
      title: 'F01-DNN Bảng cân đối tài khoản',
      year: 'Năm tài chính',
      number: 'Số hiệu tài khoản',
      name: 'Tên tài khoản',
      opening: 'Số dư đầu kỳ',
      period: 'Số phát sinh trong kỳ',
      closing: 'Số dư cuối kỳ',
      debit: 'Nợ',
      credit: 'Có',
      total: 'Tổng cộng',
      empty: 'Chưa có số liệu trong năm tài chính này.',
      unbalanced: 'Hai cột Nợ và Có của {{pair}} không bằng nhau.',
    },
    summary: {
      b01a: { ms_200: 'Tổng tài sản', ms_500: 'Tổng nguồn vốn' },
      b01b: { ms_300: 'Tổng tài sản', ms_600: 'Tổng nguồn vốn' },
      b01klt: { ms_200: 'Tổng tài sản', ms_500: 'Tổng nguồn vốn' },
      b01sn: { ms_200: 'Tổng tài sản', ms_500: 'Tổng nguồn vốn' },
      b02sn: {
        ms_01: 'Doanh thu thuần',
        ms_05: 'Lợi nhuận trước thuế',
        ms_07: 'Lợi nhuận sau thuế',
      },
      b02: {
        ms_10: 'Doanh thu thuần',
        ms_20: 'Lợi nhuận gộp',
        ms_50: 'Lợi nhuận trước thuế',
        ms_60: 'Lợi nhuận sau thuế',
      },
      b03: {
        ms_20: 'Tiền từ kinh doanh',
        ms_30: 'Tiền từ đầu tư',
        ms_40: 'Tiền từ tài chính',
        ms_70: 'Tiền cuối kỳ',
      },
    },
    chartNote:
      'Chế độ kế toán (Thông tư 99 hoặc 133) đi theo sơ đồ tài khoản, nên chỉ đổi được khi chưa có bút toán.',
  },
};

export const errors = {
  ACCOUNTING_REPORT_FRAMEWORK_MISMATCH:
    'Công ty đang hạch toán theo chế độ kế toán khác, nên không có báo cáo này.',
  ACCOUNTING_REPORT_BASIS_MISMATCH:
    'Kỳ báo cáo thuộc năm tài chính có tình hình khác, nên không có báo cáo này (ví dụ năm doanh nghiệp siêu nhỏ dùng B01-DNSN, năm không còn hoạt động liên tục dùng B01-DNNKLT).',
};
