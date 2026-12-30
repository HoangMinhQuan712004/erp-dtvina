/** The words of `client/project/dtvina/output/`. */
export const outputVi = {
  dtvOutput: {
    title: 'Ghi sản lượng',
    whole: 'Ghi hết các công đoạn',
    count: 'Ghi {{value}} công đoạn',
    progress: 'Đã làm {{done}} / {{total}} {{uom}}',
    done: '{{progress}}, đã xong',
    qty: 'Số làm lần này',
    who: 'Người hoặc tổ làm',
    from: 'Bắt đầu',
    to: 'Kết thúc',
    timeOf: '{{name}}, giờ',
    saved: 'Đã ghi sản lượng',
    failed: 'Chưa ghi được sản lượng. Thử lại.',
    wrong: {
      left: 'Công đoạn này chỉ còn {{left}} cần làm.',
      material:
        'Nguyên liệu đã xuất cho xưởng chỉ đủ ghi thêm {{left}}. Xuất thêm nguyên liệu trước.',
      before:
        'Công đoạn trước ({{before}}) mới đủ cho {{left}}. Ghi công đoạn trước thêm đã.',
      time: 'Giờ bắt đầu phải trước giờ kết thúc.',
      short:
        'Lần ghi trước vừa mới xong, chưa đủ giờ cho công đoạn này. Sửa giờ bắt đầu và kết thúc.',
    },
    refusals: {
      ACCOUNTING_MFG_JOB_CARD_OVERLAP:
        'Người hoặc tổ này đã được ghi làm việc khác trong khoảng giờ đó. Đổi giờ hoặc đổi tên.',
    },
  },
  docs: {
    errors: {
      ACCOUNTING_DTV_ISSUE_WAITS:
        'Kho chưa đủ để xuất (đang có / cần): {{items}}. Hàng đang về theo {{papers}}, nhận hàng về là xuất tiếp được. Muốn xuất trước thì giảm số lượng xuống bằng số đang có.',
      ACCOUNTING_DTV_ISSUE_LATE:
        'Kho chưa đủ để xuất (đang có / cần): {{items}}. Hàng đang về theo {{papers}}, đã trễ hẹn {{days}} ngày: nhờ Mua hàng giục nhà cung cấp. Muốn xuất trước thì giảm số lượng xuống bằng số đang có.',
      ACCOUNTING_DTV_OUTPUT_CLOSED:
        'Chỉ ghi sản lượng cho lệnh Chưa bắt đầu hoặc Đang làm.',
      ACCOUNTING_DTV_OUTPUT_NO_MATERIAL:
        'Lệnh này chưa xuất nguyên liệu cho xưởng, nên chỉ ghi được công đoạn đầu. Bấm Xuất nguyên liệu cho xưởng trên lệnh trước.',
      ACCOUNTING_DTV_OUTPUT_MATERIAL:
        'Nguyên liệu đã xuất chỉ đủ làm {{enough}} trên {{total}}. Xuất thêm nguyên liệu cho xưởng, hoặc ghi ít hơn.',
      ACCOUNTING_DTV_ENTRY_NO_MATERIAL:
        'Lệnh {{number}} chưa xuất nguyên liệu cho xưởng. Mở lệnh, bấm Xuất nguyên liệu cho xưởng, rồi xác nhận lại phiếu này.',
      ACCOUNTING_DTV_OUTPUT_OVERLAP:
        '{{who}} đã được ghi ở lệnh {{order}} từ {{from}} đến {{to}}. Đổi giờ hoặc đổi tên.',
      ACCOUNTING_DTV_OUTPUT_LEFT:
        'Công đoạn {{operation}} chỉ còn {{left}} cần làm.',
      ACCOUNTING_DTV_OUTPUT_BEFORE:
        'Công đoạn {{operation}} chỉ ghi được thêm {{left}}: công đoạn trước là {{before}} chưa làm nhiều hơn.',
    },
  },
};
