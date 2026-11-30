/** System, Selling, Buying and Stock Settings (`client/pages/settings/general`); the three languages carry the same keys. */
export const generalSettings = {
  title: 'Cài đặt chung',
  description: 'Cài đặt hệ thống, bán hàng, mua hàng và kho, đặt như ERPNext.',
  on: 'Bật',
  off: 'Tắt',
  unset: 'Chưa đặt',
  digitsEmpty: 'Để trống (theo định dạng số)',
  system: {
    tab: 'Hệ thống',
    title: 'Cài đặt hệ thống (System Settings)',
    description: 'Cách làm tròn tiền và số chữ số thập phân, dùng cho mọi màn hình.',
    roundingMethod: {
      label: 'Cách làm tròn',
      hint: 'Cách làm tròn khi phần lẻ đúng một nửa, trong hoá đơn và phiếu thanh toán.',
      options: {
        bankers: {
          label: 'Làm tròn ngân hàng (Banker\'s Rounding)',
          description: 'Phần lẻ một nửa về chữ số chẵn: 2,5 thành 2, 3,5 thành 4.',
        },
        commercial: {
          label: 'Làm tròn thương mại (Commercial Rounding)',
          description: 'Phần lẻ một nửa làm tròn lên, xa số 0: 2,5 thành 3.',
        },
      },
    },
    numberFormat: {
      label: 'Định dạng số',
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
          label: '#\'###.##',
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
      label: 'Số chữ số thập phân của tiền (Currency Precision)',
      hint: 'Để trống thì số chữ số theo định dạng số. Đã đặt thì áp cho mọi loại tiền.',
    },
    floatPrecision: {
      label: 'Số chữ số thập phân của số thường (Float Precision)',
      hint: 'Số chữ số của số không phải tiền, như số lượng. Để trống là 3.',
    },
  },
  selling: {
    tab: 'Bán hàng',
    title: 'Cài đặt bán hàng (Selling Settings)',
    description: 'Cách đặt tên khách hàng và giá trị mặc định cho khách mới và bán hàng.',
    custMasterName: {
      label: 'Đặt tên khách hàng theo (Customer Naming By)',
      hint: 'Theo tên: khách mang chính tên của nó; khách thứ hai trùng tên thành "tên - 1". Theo series: cấp số tự động.',
      options: {
        name: {
          label: 'Tên khách hàng (Customer Name)',
          description: 'Tên chính là mã của khách hàng.',
        },
        series: {
          label: 'Theo series (Naming Series)',
          description: 'Cấp số như KH00001.',
        },
      },
    },
    customerGroup: {
      label: 'Nhóm khách hàng mặc định',
      hint: 'Khách hàng mới bắt đầu ở nhóm này.',
      noun: 'nhóm khách hàng',
    },
    territory: {
      label: 'Khu vực mặc định (Territory)',
      hint: 'Khách hàng mới bắt đầu ở khu vực này.',
      noun: 'khu vực',
    },
    sellingPriceList: {
      label: 'Bảng giá bán mặc định',
      hint: 'Bảng giá nhận giá bán chuẩn của mặt hàng mới khi mặt hàng và nhóm hàng không chỉ định bảng nào.',
      noun: 'bảng giá',
    },
  },
  buying: {
    tab: 'Mua hàng',
    title: 'Cài đặt mua hàng (Buying Settings)',
    description: 'Cách đặt tên nhà cung cấp và giá trị mặc định cho nhà cung cấp mới.',
    suppMasterName: {
      label: 'Đặt tên nhà cung cấp theo (Supplier Naming By)',
      hint: 'Theo tên: nhà cung cấp mang chính tên của nó, trùng tên thì bị chặn. Theo series: cấp số tự động.',
      options: {
        name: {
          label: 'Tên nhà cung cấp (Supplier Name)',
          description: 'Tên chính là mã của nhà cung cấp.',
        },
        series: {
          label: 'Theo series (Naming Series)',
          description: 'Cấp số như NCC00001.',
        },
      },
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
    title: 'Cài đặt kho (Stock Settings)',
    description: 'Cách đặt tên mặt hàng và giá trị mặc định cho mặt hàng mới.',
    itemNamingBy: {
      label: 'Đặt tên mặt hàng theo (Item Naming By)',
      hint: 'Theo mã mặt hàng: gõ tay, bắt buộc. Theo series: cấp số tự động.',
      options: {
        code: {
          label: 'Mã mặt hàng (Item Code)',
          description: 'Gõ mã khi tạo mặt hàng, không được trùng.',
        },
        series: {
          label: 'Theo series (Naming Series)',
          description: 'Cấp số như MH00001.',
        },
      },
    },
    itemGroup: {
      label: 'Nhóm hàng mặc định',
      hint: 'Mặt hàng mới bắt đầu ở nhóm này.',
      noun: 'nhóm hàng',
    },
    stockUom: {
      label: 'Đơn vị tính mặc định (Stock UOM)',
      hint: 'Mặt hàng mới bắt đầu với đơn vị này.',
      noun: 'đơn vị tính',
    },
  },
} as const;
