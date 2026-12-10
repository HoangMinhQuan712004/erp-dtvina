/**
 * What each report the AI reads is called and what it answers, in plain Vietnamese: the title is what the answer cites as its
 * source, the description is what the model reads to choose a tool and what the command line prints as help. Written for a
 * person who is not an accountant. Dates are `YYYY-MM-DD`; money is in the company currency unless a line says otherwise.
 */
export interface AiReportWords {
  readonly title: string;
  readonly description: string;
}

export const AI_REPORT_WORDS: Readonly<Record<string, AiReportWords>> = {
  'general-ledger': {
    title: 'Sổ cái',
    description:
      'Các dòng ghi sổ trong một kỳ (từ `from` đến `to`, tối đa 366 ngày), mỗi dòng có tài khoản, đối tượng, chứng từ, nợ, có và số dư luỹ kế. Dùng khi cần xem chi tiết các bút toán của một tài khoản, một đối tượng hoặc một chứng từ. Có tổng đầu kỳ, phát sinh, cuối kỳ của cả báo cáo; mỗi lần trả tối đa 200 dòng, xem trang khác bằng `page`.',
  },
  'party-ledger': {
    title: 'Sổ chi tiết công nợ',
    description:
      'Sổ cái của các tài khoản phải thu (khách hàng) hoặc phải trả (nhà cung cấp), gom theo từng đối tượng, trong một kỳ tối đa 366 ngày. Dùng để biết một khách hàng hay nhà cung cấp đã phát sinh gì và còn nợ bao nhiêu. Tối đa 200 dòng một lần, trang khác bằng `page`.',
  },
  'trial-balance': {
    title: 'Cân đối phát sinh',
    description:
      'Cây tài khoản với số dư đầu kỳ, phát sinh nợ, phát sinh có và số dư cuối kỳ của từng tài khoản. Dùng để nắm tổng quan số liệu sổ sách của một kỳ trong một năm tài chính.',
  },
  aging: {
    title: 'Tuổi nợ phải thu, phải trả',
    description:
      'Số còn nợ tại ngày `reportDate`, chia theo độ tuổi nợ (chưa đến hạn, 0 đến 30 ngày…). `accountType` là `receivable` (phải thu của khách) hoặc `payable` (phải trả nhà cung cấp). Mặc định `mode` là `summary` (mỗi đối tượng một dòng); `detail` liệt kê từng hoá đơn.',
  },
  'tax-statement': {
    title: 'Bảng kê hoá đơn theo thuế suất',
    description:
      'Các hoá đơn bán (`sales`) hoặc mua (`purchase`) đã duyệt trong kỳ, chia theo thuế suất của từng dòng (không chịu thuế, 0, 5, 8, 10 phần trăm, khác). Dùng để chuẩn bị kê khai thuế giá trị gia tăng.',
  },
  'ledger-check': {
    title: 'Đối chiếu sổ cái và sổ công nợ',
    description:
      'So số dư công nợ trong sổ cái với sổ công nợ theo từng tài khoản và đối tượng; chỉ ra đối tượng và chứng từ bị lệch. `consistent` là true khi hai sổ khớp nhau.',
  },
  'balance-sheet': {
    title: 'Bảng cân đối kế toán theo cây tài khoản',
    description:
      'Tài sản, nợ phải trả và vốn chủ sở hữu theo cây tài khoản, mỗi kỳ một cột. Dùng khi hỏi tình hình tài chính tại một thời điểm.',
  },
  'profit-and-loss': {
    title: 'Báo cáo kết quả kinh doanh theo cây tài khoản',
    description:
      'Doanh thu và chi phí theo cây tài khoản và lãi lỗ của kỳ. Dùng khi hỏi công ty lãi hay lỗ bao nhiêu trong kỳ.',
  },
  'cash-flow': {
    title: 'Lưu chuyển tiền tệ theo loại tài khoản',
    description:
      'Lợi nhuận và biến động các tài khoản bảng cân đối theo ba nhóm hoạt động. Dùng khi hỏi tiền vào ra trong kỳ.',
  },
  'gross-net': {
    title: 'Lãi gộp và lãi ròng',
    description:
      'Các tài khoản tính vào lãi gộp, lãi gộp, thu nhập và chi phí khác, rồi lãi ròng; mỗi kỳ một cột.',
  },
  'tt99-b01': {
    title: 'Báo cáo tình hình tài chính B01-DN (Thông tư 99)',
    description:
      'Báo cáo tình hình tài chính theo mẫu B01-DN của Thông tư 99/2025.',
  },
  'tt99-b02': {
    title: 'Báo cáo kết quả hoạt động kinh doanh B02-DN (Thông tư 99)',
    description:
      'Báo cáo kết quả hoạt động kinh doanh theo mẫu B02-DN của Thông tư 99/2025.',
  },
  'tt99-b03': {
    title: 'Báo cáo lưu chuyển tiền tệ B03-DN (Thông tư 99)',
    description:
      'Báo cáo lưu chuyển tiền tệ theo mẫu B03-DN của Thông tư 99/2025; `method` là `indirect` (gián tiếp, mặc định) hoặc `direct` (trực tiếp).',
  },
  'tt99-b01klt': {
    title: 'Báo cáo tình hình tài chính B01-DNKLT (Thông tư 99)',
    description:
      'Báo cáo tình hình tài chính theo mẫu B01-DNKLT của Thông tư 99/2025, cho năm tài chính không còn đáp ứng giả định hoạt động liên tục (không tách ngắn hạn, dài hạn).',
  },
  'tt99-b02klt': {
    title: 'Báo cáo kết quả hoạt động kinh doanh B02-DNKLT (Thông tư 99)',
    description:
      'Báo cáo kết quả hoạt động kinh doanh B02-DNKLT của Thông tư 99/2025, cho năm tài chính không còn đáp ứng giả định hoạt động liên tục.',
  },
  'tt99-b03klt': {
    title: 'Báo cáo lưu chuyển tiền tệ B03-DNKLT (Thông tư 99)',
    description:
      'Báo cáo lưu chuyển tiền tệ B03-DNKLT của Thông tư 99/2025, cho năm tài chính không còn đáp ứng giả định hoạt động liên tục; `method` là `indirect` (gián tiếp, mặc định) hoặc `direct` (trực tiếp).',
  },
  'tt99-b01a': {
    title:
      'Báo cáo tình hình tài chính giữa niên độ B01a-DN (dạng đầy đủ, Thông tư 99)',
    description:
      'Báo cáo tình hình tài chính giữa niên độ dạng đầy đủ theo mẫu B01a-DN của Thông tư 99/2025. `quarter` là quý 1 đến 4 (báo cáo bán niên là quý 2); `toFiscalYear` là năm tài chính, bỏ trống là năm nay.',
  },
  'tt99-b02a': {
    title:
      'Báo cáo kết quả hoạt động kinh doanh giữa niên độ B02a-DN (dạng đầy đủ, Thông tư 99)',
    description:
      'Báo cáo kết quả hoạt động kinh doanh giữa niên độ dạng đầy đủ theo mẫu B02a-DN của Thông tư 99/2025. `quarter` là quý 1 đến 4 (báo cáo bán niên là quý 2); `toFiscalYear` là năm tài chính, bỏ trống là năm nay.',
  },
  'tt99-b03a': {
    title:
      'Báo cáo lưu chuyển tiền tệ giữa niên độ B03a-DN (dạng đầy đủ, Thông tư 99)',
    description:
      'Báo cáo lưu chuyển tiền tệ giữa niên độ dạng đầy đủ theo mẫu B03a-DN của Thông tư 99/2025. `quarter` là quý 1 đến 4 (báo cáo bán niên là quý 2); `toFiscalYear` là năm tài chính, bỏ trống là năm nay; `method` là `indirect` (gián tiếp, mặc định) hoặc `direct` (trực tiếp).',
  },
  'tt99-b01b': {
    title:
      'Báo cáo tình hình tài chính giữa niên độ B01b-DN (dạng tóm lược, Thông tư 99)',
    description:
      'Báo cáo tình hình tài chính giữa niên độ dạng tóm lược theo mẫu B01b-DN của Thông tư 99/2025. `quarter` là quý 1 đến 4 (báo cáo bán niên là quý 2); `toFiscalYear` là năm tài chính, bỏ trống là năm nay.',
  },
  'tt99-b02b': {
    title:
      'Báo cáo kết quả hoạt động kinh doanh giữa niên độ B02b-DN (dạng tóm lược, Thông tư 99)',
    description:
      'Báo cáo kết quả hoạt động kinh doanh giữa niên độ dạng tóm lược theo mẫu B02b-DN của Thông tư 99/2025. `quarter` là quý 1 đến 4 (báo cáo bán niên là quý 2); `toFiscalYear` là năm tài chính, bỏ trống là năm nay.',
  },
  'tt99-b03b': {
    title:
      'Báo cáo lưu chuyển tiền tệ giữa niên độ B03b-DN (dạng tóm lược, Thông tư 99)',
    description:
      'Báo cáo lưu chuyển tiền tệ giữa niên độ dạng tóm lược theo mẫu B03b-DN của Thông tư 99/2025. `quarter` là quý 1 đến 4 (báo cáo bán niên là quý 2); `toFiscalYear` là năm tài chính, bỏ trống là năm nay.',
  },
  'tt99-b09a-dn': {
    title:
      'Bản thuyết minh Báo cáo tài chính chọn lọc B09a-DN (giữa niên độ, Thông tư 99)',
    description:
      'Đọc bản thuyết minh chọn lọc đã lập cho một quý theo mẫu B09a-DN của Thông tư 99/2025. `quarter` là quý 1 đến 4; `fiscalYear` là năm tài chính, bỏ trống là năm nay.',
  },
  'tt133-b01a': {
    title: 'Báo cáo tình hình tài chính B01a-DNN (Thông tư 133)',
    description:
      'Báo cáo tình hình tài chính theo mẫu B01a-DNN của Thông tư 133/2016 (không tách ngắn hạn, dài hạn), cho công ty hạch toán theo Thông tư 133.',
  },
  'tt133-b01b': {
    title: 'Báo cáo tình hình tài chính B01b-DNN (Thông tư 133)',
    description:
      'Báo cáo tình hình tài chính theo mẫu B01b-DNN của Thông tư 133/2016 (có tách ngắn hạn, dài hạn), cho công ty hạch toán theo Thông tư 133.',
  },
  'tt133-b01klt': {
    title: 'Báo cáo tình hình tài chính B01-DNNKLT (Thông tư 133)',
    description:
      'Báo cáo tình hình tài chính theo mẫu B01-DNNKLT của Thông tư 133/2016, cho năm tài chính không còn đáp ứng giả định hoạt động liên tục.',
  },
  'tt133-b01sn': {
    title: 'Báo cáo tình hình tài chính B01-DNSN (Thông tư 133)',
    description:
      'Báo cáo tình hình tài chính theo mẫu B01-DNSN của Thông tư 133/2016, cho năm tài chính của doanh nghiệp siêu nhỏ.',
  },
  'tt133-b02sn': {
    title: 'Báo cáo kết quả hoạt động kinh doanh B02-DNSN (Thông tư 133)',
    description:
      'Báo cáo kết quả hoạt động kinh doanh theo mẫu B02-DNSN của Thông tư 133/2016, cho năm tài chính của doanh nghiệp siêu nhỏ.',
  },
  'tt133-b02': {
    title: 'Báo cáo kết quả hoạt động kinh doanh B02-DNN (Thông tư 133)',
    description:
      'Báo cáo kết quả hoạt động kinh doanh theo mẫu B02-DNN của Thông tư 133/2016, cho công ty hạch toán theo Thông tư 133.',
  },
  'tt133-b03': {
    title: 'Báo cáo lưu chuyển tiền tệ B03-DNN (Thông tư 133)',
    description:
      'Báo cáo lưu chuyển tiền tệ theo mẫu B03-DNN của Thông tư 133/2016, cho công ty hạch toán theo Thông tư 133; `method` là `indirect` (gián tiếp, mặc định) hoặc `direct` (trực tiếp).',
  },
  'tt133-b09-dnn': {
    title: 'Bản thuyết minh Báo cáo tài chính B09-DNN (Thông tư 133)',
    description:
      'Đọc bản thuyết minh đã lập theo mẫu B09-DNN của Thông tư 133/2016, cho năm tài chính hoạt động liên tục: phần chữ người lập đã viết và số của từng bảng. `fiscalYear` là tên năm tài chính, bỏ trống là năm hiện tại.',
  },
  'tt133-b09-dnnklt': {
    title: 'Bản thuyết minh Báo cáo tài chính B09-DNNKLT (Thông tư 133)',
    description:
      'Đọc bản thuyết minh đã lập theo mẫu B09-DNNKLT của Thông tư 133/2016, cho năm tài chính không còn đáp ứng giả định hoạt động liên tục: phần chữ người lập đã viết và số của từng bảng. `fiscalYear` là tên năm tài chính, bỏ trống là năm hiện tại.',
  },
  'tt133-b09-dnsn': {
    title: 'Bản thuyết minh Báo cáo tài chính B09-DNSN (Thông tư 133)',
    description:
      'Đọc bản thuyết minh đã lập theo mẫu B09-DNSN của Thông tư 133/2016, cho năm tài chính của doanh nghiệp siêu nhỏ: phần chữ người lập đã viết và số của từng bảng. `fiscalYear` là tên năm tài chính, bỏ trống là năm hiện tại.',
  },
  'tt99-b09-dn': {
    title: 'Bản thuyết minh Báo cáo tài chính B09-DN (Thông tư 99)',
    description:
      'Đọc bản thuyết minh đã lập theo mẫu B09-DN của Thông tư 99/2025, cho năm tài chính hoạt động liên tục: phần chữ người lập đã viết và số của từng bảng. `fiscalYear` là tên năm tài chính, bỏ trống là năm hiện tại.',
  },
  'tt99-b09-dnklt': {
    title: 'Bản thuyết minh Báo cáo tài chính B09-DNKLT (Thông tư 99)',
    description:
      'Đọc bản thuyết minh đã lập theo mẫu B09-DNKLT của Thông tư 99/2025, cho năm tài chính không còn đáp ứng giả định hoạt động liên tục: phần chữ người lập đã viết và số của từng bảng. `fiscalYear` là tên năm tài chính, bỏ trống là năm hiện tại.',
  },
  'financial-statement': {
    title: 'Báo cáo tài chính theo mẫu',
    description:
      'Chạy một mẫu báo cáo tài chính bất kỳ của hệ thống, gọi bằng tên hoặc mã mẫu ở `template`, với cùng bộ lọc kỳ như các báo cáo tài chính khác.',
  },
  'vat-return': {
    title: 'Tờ khai thuế giá trị gia tăng 01/GTGT',
    description:
      'Tính các chỉ tiêu tờ khai 01/GTGT của một tháng hoặc một quý từ hoá đơn đã duyệt. Không lưu gì.',
  },
  'day-book': {
    title: 'Sổ nhật ký chung',
    description:
      'Các chứng từ ghi sổ theo thứ tự ngày trong kỳ tối đa 366 ngày, mỗi chứng từ kèm các dòng nợ có. Có tổng của cả kỳ.',
  },
  'voucher-balance': {
    title: 'Chứng từ ghi sổ lệch nợ có',
    description:
      'Liệt kê các chứng từ mà tổng nợ và tổng có không bằng nhau. Kết quả rỗng nghĩa là sổ cân.',
  },
  'invalid-entries': {
    title: 'Bút toán sai trong sổ',
    description:
      'Các dòng sổ cái và sổ công nợ còn hiệu lực nhưng chứng từ gốc đã bị huỷ hoặc không còn. Dùng để kiểm tra sổ có sai sót không; kỳ tối đa 366 ngày.',
  },
  'dimension-balance': {
    title: 'Số dư theo chiều kế toán',
    description:
      'Cây tài khoản với một cột cho mỗi giá trị của một chiều (mặc định trung tâm chi phí; hoặc dự án hay chiều khác ở `dimension`), nợ trừ có.',
  },
  profitability: {
    title: 'Phân tích khả năng sinh lời',
    description:
      'Doanh thu, chi phí và lợi nhuận theo từng trung tâm chi phí, dự án hoặc chiều kế toán (`basedOn`).',
  },
  ratios: {
    title: 'Các tỷ số tài chính',
    description:
      'Các tỷ số tài chính (thanh khoản, đòn bẩy, sinh lời…) tính từ B01 và B02 của từng năm tài chính, từ `fromFiscalYear` đến `toFiscalYear` (tối đa 5 năm).',
  },
  'party-summary': {
    title: 'Tổng hợp công nợ theo đối tượng',
    description:
      'Mỗi khách hàng, nhà cung cấp hoặc nhân viên một dòng: số dư đầu kỳ, nợ, có, số dư cuối kỳ, đã xuất hoá đơn, đã thanh toán, đã trả hàng; kỳ tối đa 366 ngày.',
  },
  'asset-register': {
    title: 'Sổ đăng ký tài sản cố định',
    description:
      'Mỗi tài sản cố định (hoặc mỗi nhóm, mỗi vị trí khi gom) với nguyên giá, khấu hao đầu kỳ, khấu hao trong kỳ và giá trị còn lại.',
  },
  'asset-depreciation-ledger': {
    title: 'Sổ khấu hao tài sản cố định',
    description:
      'Từng khoản khấu hao trong kỳ (`from`, `to`, tối đa 366 ngày) của từng tài sản, kèm khấu hao luỹ kế và giá trị sau khấu hao.',
  },
  'asset-balances': {
    title: 'Giá trị và khấu hao tài sản cố định',
    description:
      'Theo nhóm hoặc từng tài sản: giá trị và khấu hao luỹ kế đầu kỳ và cuối kỳ, cùng các biến động mua, bán, thanh lý, đưa vào sử dụng, điều chỉnh, khấu hao.',
  },
};
