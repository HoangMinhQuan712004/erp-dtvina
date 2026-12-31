/** The words of `client/project/dtvina/item-specs/`. */
export const itemSpecsEn = {
  dtvItemSpecs: {
    title: 'Technical data',
    fields: {
      drawing: 'Drawing number',
      revision: 'Revision',
      material: 'Material',
      tolerance: 'Tolerance',
      roughness: 'Roughness',
      hardness: 'Hardness',
      surface: 'Surface treatment',
      measure: 'Weight (kg)',
    },
    measureHint:
      'The weight of one piece. Cost estimates share out electricity, water and rent by it.',
    save: 'Save technical data',
    saved: 'Technical data saved',
    saveFailed: 'The technical data was not saved. Try again.',
    loadFailed: 'The technical data could not be loaded.',
    cost: 'Estimate the cost',
  },
  // The BOM of a product (`bom-tab.tsx`, `bom-cell.tsx`).
  dtvBom: {
    title: 'BOM',
    none: 'None yet',
    unnumbered: 'BOM without a number',
    notStandard: 'not the default',
    notStandardHint:
      'This BOM is not confirmed or not the default, so a work order does not take it by itself.',
    failed: 'The BOM could not be read. Open the page again.',
    noneYet: 'This product has no BOM yet',
    hidden: 'You may not open the BOM of this product',
    noneHint:
      'With a BOM the material an order or a work order needs is worked out for you.',
    create: 'Create a BOM',
    open: 'Open the BOM',
    lines: '{{count}} materials',
    material: 'Material',
    perUnit: 'For 1 {{uom}}',
    uom: 'Unit',
    product: 'Makes the product',
  },
};
