/** The words of `client/project/dtvina/item-specs/`. */
export const itemSpecsVi = {
  dtvItemSpecs: {
    title: 'Thông số kỹ thuật',
    fields: {
      drawing: 'Số bản vẽ',
      revision: 'Phiên bản',
      material: 'Vật liệu',
      tolerance: 'Dung sai',
      roughness: 'Độ nhám',
      hardness: 'Độ cứng',
      surface: 'Xử lý bề mặt',
      measure: 'Khối lượng (kg)',
    },
    measureHint:
      'Khối lượng một sản phẩm, dùng để phân bổ điện, nước, mặt bằng khi tính giá thành.',
    save: 'Lưu thông số',
    saved: 'Đã lưu thông số',
    saveFailed: 'Chưa lưu được thông số. Thử lại.',
    loadFailed: 'Không tải được thông số.',
    cost: 'Tính giá thành',
  },
  // The BOM of a product (`bom-tab.tsx`, `bom-cell.tsx`).
  dtvBom: {
    title: 'BOM',
    none: 'Chưa có',
    unnumbered: 'BOM chưa có số',
    notStandard: 'chưa dùng làm mặc định',
    notStandardHint:
      'BOM này chưa xác nhận hoặc chưa đặt làm mặc định, nên lệnh sản xuất chưa tự lấy.',
    failed: 'Chưa đọc được BOM. Thử mở lại trang.',
    noneYet: 'Sản phẩm này chưa có BOM',
    hidden: 'Bạn không xem được BOM của sản phẩm này',
    noneHint:
      'Có BOM thì phần mềm mới tính được nguyên liệu cần cho đơn hàng và lệnh sản xuất.',
    create: 'Tạo BOM',
    open: 'Mở BOM',
    lines: '{{count}} dòng nguyên liệu',
    material: 'Nguyên liệu',
    perUnit: 'Lượng cho 1 {{uom}}',
    uom: 'ĐVT',
    product: 'Làm ra sản phẩm',
  },
};
