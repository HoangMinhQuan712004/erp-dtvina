/**
 * "Thêm trạm" and "Thêm công đoạn" in a project of short forms (`sx-moi-tram-cong-doan`): a small box, the name first and
 * the few other cells in two columns. The parts of the hourly cost stay under their title for a project that keeps them
 * (the server drops them with Kế toán off).
 */
import type { DocumentTypeDescription } from '#components/document-list';
import type { CatalogConfig } from '../../catalogs/config.js';

export function isShopCatalog(key: string): boolean {
  return key === 'workstation' || key === 'operation';
}

export function shopShortConfig(config: CatalogConfig): CatalogConfig {
  const station = config.key === 'workstation';
  return {
    ...config,
    form: [
      {
        rows: station
          ? ['name', 'warehouseId', 'hourRate', 'code', 'description']
          : ['name', 'defaultWorkstationId', 'code', 'description'],
      },
      // Everything the long form asks beyond these stays, under its own title.
      ...config.form.slice(1).map((group) => ({
        ...group,
        rows: group.rows.filter((row) => row !== 'hourRate'),
      })),
    ],
    span: {
      ...config.span,
      name: 4,
      // One part of the box's two: the two stand side by side.
      warehouseId: 1,
      hourRate: 1,
      defaultWorkstationId: 4,
      code: 1,
      description: 1,
    },
    textareas: {},
    // The long form's hint points at cells this box does not show.
    fieldHints: {},
  };
}

/** The box's own words (`sx-moi-tram-cong-doan`): "Tên trạm", "Trạm hay làm" where the long form says "Tên". */
export function shopShortDescription(
  key: string,
  description: DocumentTypeDescription,
): DocumentTypeDescription {
  const station = key === 'workstation';
  const titles: Record<string, string> = {
    name: `manufacturingShort.shop.${station ? 'stationName' : 'operationName'}`,
    defaultWorkstationId: 'manufacturingShort.shop.usualStation',
  };
  return {
    ...description,
    fields: description.fields.map((field) =>
      titles[field.name] ? { ...field, title: titles[field.name] } : field,
    ),
  };
}
