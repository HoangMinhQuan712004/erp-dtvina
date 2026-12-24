/** System, Selling, Buying and Stock Settings (`client/pages/settings/general`); the three languages carry the same keys. */
export const generalSettings = {
  title: 'Cài đặt chung',
  description: 'Cài đặt hệ thống, bán hàng, mua hàng và kho.',
  on: 'Bật',
  off: 'Tắt',
  unset: 'Chưa đặt',
  digitsEmpty: 'Để trống (theo định dạng số)',
  short: {
    reset: 'Về mặc định',
    changed: 'Đã đổi {{count}} chỗ',
    saved: 'Áp dụng cho các phiếu từ bây giờ.',
    less: 'Bớt',
    more: 'Thêm',
    days: 'ngày',
    noRoom: 'không cho vượt',
    selling: {
      overDeliveryAllowance: {
        title: 'Giao vượt số khách đặt',
        line: 'Trong mức này phiếu giao xác nhận được, quá thì máy chặn',
        base: 'Đặt {{amount}}',
        reach: 'giao tới {{amount}}',
      },
      validateSellingPrice: {
        title: 'Bán dưới giá vốn',
        first: {
          word: 'Cảnh báo',
          line: 'Dòng bán lỗ hiện chữ đỏ trên báo giá và đơn, vẫn xác nhận được',
        },
        second: {
          word: 'Chặn',
          line: 'Dòng bán lỗ thì không lưu được báo giá, đơn và hoá đơn',
        },
      },
    },
    buying: {
      overReceiptAllowance: {
        title: 'Nhận vượt số đã đặt',
        line: 'Trong mức này nhận thẳng vào kho, quá thì máy hỏi trả lại hay mua luôn',
        base: 'Đặt {{amount}}',
        reach: 'nhận tới {{amount}}',
      },
      autoFillLastRate: {
        title: 'Điền sẵn giá mua lần trước',
        line: 'Hàng chưa có trong bảng giá thì đơn mua lấy giá đã mua gần nhất',
      },
    },
    stock: {
      autoReorder: {
        title: 'Tự lập yêu cầu mua khi hàng sắp hết',
        line: '6 giờ sáng mỗi ngày, hàng dưới tồn tối thiểu được mua bù lên tồn tối đa',
      },
      allowNegativeStock: {
        title: 'Xuất khi kho không đủ hàng',
        first: {
          word: 'Chặn',
          line: 'Phiếu xuất nhiều hơn số tồn không xác nhận được',
        },
        second: {
          word: 'Cho xuất',
          line: 'Phiếu vẫn xác nhận được, tồn kho ghi số âm',
        },
      },
      batchExpiryAlertDays: {
        title: 'Báo lô sắp hết hạn trước',
        line: 'Hôm nay báo các lô hết hạn đến {{date}}',
      },
      stockFrozenUpto: {
        title: 'Khoá sổ kho đến hết ngày',
        line: 'Phiếu từ ngày này về trước không sửa được nữa',
        empty: 'Chưa khoá',
      },
    },
    manufacturing: {
      warehouseNoun: 'kho',
      overproductionPercentageForWorkOrder: {
        title: 'Làm vượt số của lệnh',
        line: 'Ép hay pha dư trong mức này vẫn nhập kho được',
        base: 'Lệnh {{amount}}',
        reach: 'nhập tới {{amount}}',
      },
      transferExtraMaterialsPercentage: {
        title: 'Xuất thêm nguyên liệu khi hao',
        line: 'Xưởng dùng quá định mức thì lĩnh thêm được trong mức này',
        base: 'Cần {{amount}}',
        reach: 'xuất tới {{amount}}',
      },
      defaultWipWarehouseId: {
        title: 'Kho xưởng',
        line: 'Nguyên liệu xuất cho lệnh nằm ở đây cho tới khi dùng',
      },
      defaultFgWarehouseId: {
        title: 'Kho nhập thành phẩm',
        line: 'Điền sẵn khi lập lệnh, sửa được trên từng lệnh',
      },
    },
  },
  system: {
    tab: 'Hệ thống',
    title: 'Định dạng số',
    description:
      'Cách làm tròn tiền và số chữ số thập phân, dùng cho mọi màn hình.',
    roundingMethod: {
      label: 'Cách làm tròn',
      hint: 'Cách làm tròn khi phần lẻ đúng một nửa, trong hoá đơn và phiếu thanh toán.',
      options: {
        bankers: {
          label: 'Làm tròn ngân hàng',
          description:
            'Phần lẻ một nửa về chữ số chẵn: 2,5 thành 2, 3,5 thành 4.',
        },
        commercial: {
          label: 'Làm tròn thương mại',
          description: 'Phần lẻ một nửa làm tròn lên, xa số 0: 2,5 thành 3.',
        },
      },
    },
    numberFormat: {
      label: 'Cách hiện số',
      hint: 'Cách viết số và, khi chưa đặt số chữ số tiền tệ, số chữ số thập phân của tiền.',
      options: {
        commaDot2: {
          label: '#,###.##',
        },
        dotComma2: {
          label: '#.###,##',
        },
        spaceDot2: {
          label: '# ###.##',
        },
        spaceComma2: {
          label: '# ###,##',
        },
        apostropheDot2: {
          label: "#'###.##",
        },
        commaSpaceDot2: {
          label: '#, ###.##',
        },
        indian: {
          label: '#,##,###.##',
        },
        commaDot3: {
          label: '#,###.###',
        },
        dot0: {
          label: '#.###',
        },
        comma0: {
          label: '#,###',
        },
      },
    },
    useNumberFormatFromCurrency: {
      label: 'Dùng định dạng số của từng loại tiền',
      hint: 'Bật: loại tiền có định dạng số riêng thì lấy số chữ số theo đó (VND không có số lẻ). Tắt: mọi loại tiền theo định dạng số ở trên.',
    },
    currencyPrecision: {
      label: 'Số chữ số thập phân của tiền',
      hint: 'Để trống thì số chữ số theo định dạng số. Đã đặt thì áp cho mọi loại tiền.',
    },
    floatPrecision: {
      label: 'Số chữ số thập phân của số thường',
      hint: 'Số chữ số của số không phải tiền, như số lượng. Để trống là 3.',
    },
  },
  selling: {
    tab: 'Bán hàng',
    title: 'Thiết lập bán hàng',
    description:
      'Chứng từ phải có trước, giá bán, vượt số đặt, hạn mức nợ và khách hàng mới.',
    sections: {
      required: 'Chứng từ phải có trước',
      price: 'Giá bán',
      quote: 'Báo giá',
      over: 'Vượt số đặt',
      credit: 'Hạn mức nợ',
      customer: 'Khách hàng mới',
      print: 'In',
    },
    soRequired: {
      label: 'Bắt buộc có đơn bán hàng',
      hint: 'Chặn phiếu giao và hoá đơn không lập từ đơn bán.',
    },
    dnRequired: {
      label: 'Bắt buộc có phiếu giao trước hoá đơn',
      hint: 'Chặn hoá đơn có hàng tồn kho mà không lập từ phiếu giao. Hoá đơn kiêm xuất kho và dòng dịch vụ không bị chặn.',
    },
    skipDeliveryNoteForServiceItems: {
      label: 'Dòng dịch vụ không cần phiếu giao',
      hint: 'Đơn chỉ có dịch vụ thì tính là đã giao, đi thẳng sang lập hoá đơn.',
    },
    allowMultipleItems: {
      label: 'Cho một mặt hàng nằm ở nhiều dòng',
    },
    allowAgainstMultiplePo: {
      label: 'Cho một số đơn của khách dùng ở nhiều đơn bán',
      hint: 'Tắt thì số đơn khách gửi (PO, đơn đặt hàng của khách) trùng sẽ bị chặn.',
    },
    sellingPriceList: {
      label: 'Bảng giá bán mặc định',
      hint: 'Bảng giá nhận giá bán chuẩn của mặt hàng mới khi mặt hàng và nhóm hàng không chỉ định bảng nào.',
      noun: 'bảng giá',
    },
    fallbackToDefaultPriceList: {
      label: 'Thiếu giá ở bảng giá của khách thì lấy bảng giá mặc định',
    },
    maintainSameRate: {
      label: 'Giữ giá từ báo giá đến hoá đơn',
      hint: 'Giá ở đơn, phiếu giao, hoá đơn phải bằng giá ở chứng từ trước.',
    },
    maintainSameRateAction: {
      label: 'Khi giá khác',
      options: {
        warn: { label: 'Cảnh báo' },
        block: { label: 'Chặn' },
      },
    },
    overrideRateRole: {
      label: 'Vai trò được bỏ qua khi bị chặn',
    },
    validateSellingPrice: {
      label: 'Không cho bán dưới giá vốn',
      hint: 'So với giá vốn ở sổ kho hoặc giá mua gần nhất. Tắt thì chỉ cảnh báo trên báo giá và đơn.',
    },
    allowNegativeRates: {
      label: 'Cho đơn giá âm',
    },
    allowOrderFromExpiredQuotation: {
      label: 'Cho đặt đơn từ báo giá đã hết hạn',
      hint: 'Tắt thì phải đổi ngày hiệu lực trước khi tạo đơn bán.',
    },
    overDeliveryAllowance: {
      label: 'Cho giao vượt',
      hint: 'So với số lượng từng dòng đơn bán. 0 là không cho vượt.',
    },
    overBillingAllowance: {
      label: 'Cho lập hoá đơn vượt',
      hint: 'So với số đã đặt hoặc đã giao.',
    },
    overDeliveryRole: {
      label: 'Vai trò được giao vượt mức cho phép',
    },
    creditController: {
      label: 'Vai trò được xác nhận khi vượt hạn mức',
      hint: 'Nợ tính gồm hoá đơn còn nợ, đơn đã xác nhận chưa lập hoá đơn và phiếu giao chưa lập hoá đơn. Hạn mức đặt ở hồ sơ từng khách. Chưa chọn vai trò thì không ai xác nhận được.',
    },
    customerGroup: {
      label: 'Nhóm khách mặc định',
      hint: 'Khách hàng mới bắt đầu ở nhóm này.',
      noun: 'nhóm khách hàng',
    },
    territory: {
      label: 'Khu vực mặc định',
      hint: 'Khách hàng mới bắt đầu ở khu vực này.',
      noun: 'khu vực',
    },
    hideTaxId: {
      label: 'Ẩn mã số thuế của khách trên báo giá và đơn bán in ra',
      hint: 'Hoá đơn luôn in mã số thuế.',
    },
  },
  buying: {
    tab: 'Mua hàng',
    title: 'Thiết lập mua hàng',
    description:
      'Chứng từ phải có trước, giá mua, vượt số đặt và nhà cung cấp mới.',
    sections: {
      required: 'Chứng từ phải có trước',
      price: 'Giá mua',
      invoice: 'Hoá đơn nhà cung cấp',
      over: 'Vượt số đặt',
      supplier: 'Nhà cung cấp mới',
    },
    poRequired: {
      label: 'Bắt buộc có đơn mua hàng',
      hint: 'Chặn phiếu nhận và hoá đơn không lập từ đơn mua, kể cả hoá đơn dịch vụ.',
    },
    prRequired: {
      label: 'Bắt buộc có phiếu nhận hàng',
      hint: 'Chặn hoá đơn không lập từ phiếu nhận. Hoá đơn nhập kho luôn thì không bị chặn.',
    },
    checkSupplierInvoiceUniqueness: {
      label: 'Kiểm trùng số hoá đơn của cùng nhà cung cấp',
    },
    maintainSameRate: {
      label: 'Giá trên hoá đơn khác giá trên đơn',
      options: {
        off: { label: 'Không kiểm' },
        warn: { label: 'Cảnh báo' },
        block: { label: 'Chặn' },
      },
    },
    overrideRateRole: {
      label: 'Vai trò được xác nhận khi bị chặn',
    },
    autoFillLastRate: {
      label: 'Điền sẵn giá mua gần nhất',
    },
    overReceiptAllowance: {
      label: 'Cho nhận vượt',
      hint: 'So với số lượng của từng dòng đơn mua. Quá mức này, máy hỏi cách xử lý hàng thừa.',
    },
    overReceiptRole: {
      label: 'Vai trò được nhận quá số',
    },
    overBillingAllowance: {
      label: 'Cho lập hoá đơn vượt',
    },
    allowMultipleItems: {
      label: 'Cho một mặt hàng nằm ở nhiều dòng',
    },
    supplierGroup: {
      label: 'Nhóm nhà cung cấp mặc định',
      hint: 'Nhà cung cấp mới bắt đầu ở nhóm này.',
      noun: 'nhóm nhà cung cấp',
    },
    buyingPriceList: {
      label: 'Bảng giá mua mặc định',
      hint: 'Bảng giá mua dùng khi nhà cung cấp không có bảng riêng.',
      noun: 'bảng giá',
    },
  },
  stock: {
    tab: 'Kho',
    title: 'Thiết lập kho',
    description: 'Giá trị mặc định cho mặt hàng mới.',
    itemGroup: {
      label: 'Nhóm hàng mặc định',
      noun: 'nhóm hàng',
    },
    stockUom: {
      label: 'Đơn vị tính mặc định',
      noun: 'đơn vị tính',
    },
    showBarcodeField: {
      label: 'Hiện ô quét mã vạch trên phiếu',
      hint: 'Tắt thì phiếu kho, kiểm kê, nhận hàng và hoá đơn mua không có ô quét; mã vạch của mặt hàng vẫn giữ.',
    },
    doNotUpdateVariants: {
      label: 'Không cập nhật biến thể khi sửa mẫu',
      hint: 'Bật thì sửa mẫu hàng không đổi các biến thể đã tạo.',
    },
    allowRenameAttributeValue: {
      label: 'Cho đổi tên giá trị thuộc tính đã dùng',
      hint: 'Đổi tên thì mọi biến thể đang dùng giá trị đó đổi theo.',
    },
    allowDifferentUom: {
      label: 'Biến thể được dùng đơn vị tính khác mẫu',
      hint: 'Tắt thì biến thể luôn cùng đơn vị tính với mẫu.',
    },
  },
} as const;
