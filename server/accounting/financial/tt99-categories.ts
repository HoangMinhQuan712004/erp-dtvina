// Generated once from docs/design/accounting-fields/gd2-bao-cao.md 6.6, table 1 (108 groups).
export interface CategorySeed {
  readonly name: string;
  readonly rootType: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
}

export const TT99_CATEGORIES: readonly CategorySeed[] = [
  {
    name: 'TT99-111 Tiền',
    rootType: 'asset',
  },
  {
    name: 'TT99-112 Các khoản tương đương tiền',
    rootType: 'asset',
  },
  {
    name: 'TT99-121 Chứng khoán kinh doanh',
    rootType: 'asset',
  },
  {
    name: 'TT99-122 Dự phòng giảm giá chứng khoán kinh doanh',
    rootType: 'asset',
  },
  {
    name: 'TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-124 Dự phòng đầu tư nắm giữ đến ngày đáo hạn ngắn hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-125 Đầu tư ngắn hạn khác',
    rootType: 'asset',
  },
  {
    name: 'TT99-126 Dự phòng tổn thất các khoản đầu tư ngắn hạn khác',
    rootType: 'asset',
  },
  {
    name: 'TT99-131 Phải thu của khách hàng',
    rootType: 'asset',
  },
  {
    name: 'TT99-133 Phải thu nội bộ',
    rootType: 'asset',
  },
  {
    name: 'TT99-135 Phải thu khác',
    rootType: 'asset',
  },
  {
    name: 'TT99-134 Phải thu theo tiến độ hợp đồng xây dựng',
    rootType: 'asset',
  },
  {
    name: 'TT99-136 Dự phòng phải thu khó đòi',
    rootType: 'asset',
  },
  {
    name: 'TT99-137 Tài sản thiếu chờ xử lý',
    rootType: 'asset',
  },
  {
    name: 'TT99-141 Hàng tồn kho',
    rootType: 'asset',
  },
  {
    name: 'TT99-142 Dự phòng giảm giá hàng tồn kho',
    rootType: 'asset',
  },
  {
    name: 'TT99-151 Súc vật nuôi lấy sản phẩm một lần ngắn hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-152 Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần ngắn hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-153 Dự phòng tổn thất tài sản sinh học ngắn hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-161 Chi phí chờ phân bổ',
    rootType: 'asset',
  },
  {
    name: 'TT99-162 Thuế GTGT được khấu trừ',
    rootType: 'asset',
  },
  {
    name: 'TT99-163 Thuế và các khoản khác phải thu Nhà nước',
    rootType: 'asset',
  },
  {
    name: 'TT99-164 Giao dịch mua bán lại trái phiếu Chính phủ',
    rootType: 'asset',
  },
  {
    name: 'TT99-165 Tài sản ngắn hạn khác',
    rootType: 'asset',
  },
  {
    name: 'TT99-213 Vốn kinh doanh ở đơn vị trực thuộc',
    rootType: 'asset',
  },
  {
    name: 'TT99-222 Tài sản cố định hữu hình, nguyên giá',
    rootType: 'asset',
  },
  {
    name: 'TT99-223 Hao mòn TSCĐ hữu hình',
    rootType: 'asset',
  },
  {
    name: 'TT99-225 Tài sản cố định thuê tài chính, nguyên giá',
    rootType: 'asset',
  },
  {
    name: 'TT99-226 Hao mòn TSCĐ thuê tài chính',
    rootType: 'asset',
  },
  {
    name: 'TT99-228 Tài sản cố định vô hình, nguyên giá',
    rootType: 'asset',
  },
  {
    name: 'TT99-229 Hao mòn TSCĐ vô hình',
    rootType: 'asset',
  },
  {
    name: 'TT99-232 Súc vật nuôi cho sản phẩm định kỳ chưa đến giai đoạn trưởng thành',
    rootType: 'asset',
  },
  {
    name: 'TT99-234 Súc vật nuôi cho sản phẩm định kỳ trưởng thành, nguyên giá',
    rootType: 'asset',
  },
  {
    name: 'TT99-235 Súc vật nuôi cho sản phẩm định kỳ trưởng thành, khấu hao lũy kế',
    rootType: 'asset',
  },
  {
    name: 'TT99-236 Súc vật nuôi lấy sản phẩm một lần dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-237 Cây trồng theo mùa vụ hoặc lấy sản phẩm một lần dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-238 Dự phòng tổn thất tài sản sinh học dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-241 Bất động sản đầu tư, nguyên giá',
    rootType: 'asset',
  },
  {
    name: 'TT99-242 Bất động sản đầu tư, hao mòn lũy kế',
    rootType: 'asset',
  },
  {
    name: 'TT99-251 Chi phí sản xuất, kinh doanh dở dang dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-252 Chi phí xây dựng cơ bản dở dang',
    rootType: 'asset',
  },
  {
    name: 'TT99-261 Đầu tư vào công ty con',
    rootType: 'asset',
  },
  {
    name: 'TT99-262 Đầu tư vào công ty liên doanh, liên kết',
    rootType: 'asset',
  },
  {
    name: 'TT99-263 Đầu tư góp vốn vào đơn vị khác',
    rootType: 'asset',
  },
  {
    name: 'TT99-264 Dự phòng tổn thất đầu tư vào đơn vị khác dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-265 Đầu tư nắm giữ đến ngày đáo hạn dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-266 Dự phòng đầu tư nắm giữ đến ngày đáo hạn dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-271 Chi phí chờ phân bổ dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-272 Tài sản thuế thu nhập hoãn lại',
    rootType: 'asset',
  },
  {
    name: 'TT99-273 Thiết bị, vật tư, phụ tùng thay thế dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-274 Tài sản dài hạn khác',
    rootType: 'asset',
  },
  {
    name: 'TT99-311 Phải trả người bán',
    rootType: 'liability',
  },
  {
    name: 'TT99-313 Phải trả cổ tức, lợi nhuận',
    rootType: 'liability',
  },
  {
    name: 'TT99-314 Thuế và các khoản phải nộp Nhà nước',
    rootType: 'liability',
  },
  {
    name: 'TT99-315 Phải trả người lao động',
    rootType: 'liability',
  },
  {
    name: 'TT99-316 Chi phí phải trả',
    rootType: 'liability',
  },
  {
    name: 'TT99-317 Phải trả nội bộ',
    rootType: 'liability',
  },
  {
    name: 'TT99-318 Thanh toán theo tiến độ hợp đồng xây dựng',
    rootType: 'liability',
  },
  {
    name: 'TT99-319 Doanh thu chờ phân bổ',
    rootType: 'liability',
  },
  {
    name: 'TT99-320 Phải trả, phải nộp khác',
    rootType: 'liability',
  },
  {
    name: 'TT99-321 Vay và nợ thuê tài chính, trái phiếu thường',
    rootType: 'liability',
  },
  {
    name: 'TT99-322 Dự phòng phải trả',
    rootType: 'liability',
  },
  {
    name: 'TT99-323 Quỹ khen thưởng, phúc lợi',
    rootType: 'liability',
  },
  {
    name: 'TT99-324 Quỹ bình ổn giá',
    rootType: 'liability',
  },
  {
    name: 'TT99-325 Giao dịch mua bán lại trái phiếu Chính phủ (bên bán)',
    rootType: 'liability',
  },
  {
    name: 'TT99-335 Phải trả nội bộ về vốn kinh doanh',
    rootType: 'liability',
  },
  {
    name: 'TT99-340 Trái phiếu chuyển đổi',
    rootType: 'liability',
  },
  {
    name: 'TT99-341 Cổ phiếu ưu đãi phân loại là nợ phải trả',
    rootType: 'liability',
  },
  {
    name: 'TT99-342 Thuế thu nhập hoãn lại phải trả',
    rootType: 'liability',
  },
  {
    name: 'TT99-344 Quỹ phát triển khoa học và công nghệ',
    rootType: 'liability',
  },
  {
    name: 'TT99-411a Cổ phiếu phổ thông có quyền biểu quyết',
    rootType: 'equity',
  },
  {
    name: 'TT99-411b Cổ phiếu ưu đãi',
    rootType: 'equity',
  },
  {
    name: 'TT99-412 Thặng dư vốn',
    rootType: 'equity',
  },
  {
    name: 'TT99-413 Quyền chọn chuyển đổi trái phiếu',
    rootType: 'equity',
  },
  {
    name: 'TT99-414 Vốn khác của chủ sở hữu',
    rootType: 'equity',
  },
  {
    name: 'TT99-415 Cổ phiếu mua lại của chính mình',
    rootType: 'equity',
  },
  {
    name: 'TT99-416 Chênh lệch đánh giá lại tài sản',
    rootType: 'equity',
  },
  {
    name: 'TT99-417 Chênh lệch tỷ giá hối đoái',
    rootType: 'equity',
  },
  {
    name: 'TT99-418 Quỹ đầu tư phát triển',
    rootType: 'equity',
  },
  {
    name: 'TT99-419 Quỹ khác thuộc vốn chủ sở hữu',
    rootType: 'equity',
  },
  {
    name: 'TT99-420a LNST chưa phân phối lũy kế đến cuối kỳ trước',
    rootType: 'equity',
  },
  {
    name: 'TT99-420b LNST chưa phân phối kỳ này',
    rootType: 'equity',
  },
  {
    name: 'TT99-214 Phải thu nội bộ dài hạn',
    rootType: 'asset',
  },
  {
    name: 'TT99-215 Phải thu dài hạn khác',
    rootType: 'asset',
  },
  {
    name: 'TT99-216 Dự phòng phải thu dài hạn khó đòi',
    rootType: 'asset',
  },
  {
    name: 'TT99-333 Thuế và các khoản phải nộp Nhà nước dài hạn',
    rootType: 'liability',
  },
  {
    name: 'TT99-334 Chi phí phải trả dài hạn',
    rootType: 'liability',
  },
  {
    name: 'TT99-336 Phải trả nội bộ dài hạn',
    rootType: 'liability',
  },
  {
    name: 'TT99-337 Doanh thu chờ phân bổ dài hạn',
    rootType: 'liability',
  },
  {
    name: 'TT99-338 Phải trả dài hạn khác',
    rootType: 'liability',
  },
  {
    name: 'TT99-339 Vay và nợ thuê tài chính dài hạn',
    rootType: 'liability',
  },
  {
    name: 'TT99-343 Dự phòng phải trả dài hạn',
    rootType: 'liability',
  },
  {
    name: 'TT99-B03DT Phải thu, phải trả hoạt động đầu tư',
    rootType: 'asset',
  },
  {
    name: 'TT99-B03TC Phải thu, phải trả hoạt động tài chính',
    rootType: 'liability',
  },
  {
    name: 'TT99-B03LV Lãi vay phải trả',
    rootType: 'liability',
  },
  {
    name: 'TT99-B02-01 Doanh thu bán hàng và cung cấp dịch vụ',
    rootType: 'income',
  },
  {
    name: 'TT99-B02-02 Các khoản giảm trừ doanh thu',
    rootType: 'income',
  },
  {
    name: 'TT99-B02-11 Giá vốn hàng bán',
    rootType: 'expense',
  },
  {
    name: 'TT99-B02-21 Lãi lỗ bán, thanh lý bất động sản đầu tư',
    rootType: 'income',
  },
  {
    name: 'TT99-B02-22 Doanh thu hoạt động tài chính',
    rootType: 'income',
  },
  {
    name: 'TT99-B02-23 Chi phí tài chính',
    rootType: 'expense',
  },
  {
    name: 'TT99-B02-24 Chi phí đi vay',
    rootType: 'expense',
  },
  {
    name: 'TT99-B02-25 Chi phí bán hàng',
    rootType: 'expense',
  },
  {
    name: 'TT99-B02-26 Chi phí quản lý doanh nghiệp',
    rootType: 'expense',
  },
  {
    name: 'TT99-B02-31 Thu nhập khác',
    rootType: 'income',
  },
  {
    name: 'TT99-B02-32 Chi phí khác',
    rootType: 'expense',
  },
  {
    name: 'TT99-B02-51 Chi phí thuế TNDN hiện hành',
    rootType: 'expense',
  },
  {
    name: 'TT99-B02-52 Chi phí thuế TNDN hoãn lại',
    rootType: 'expense',
  },
];
