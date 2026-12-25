/**
 * Two names a person cannot tell apart: the same letters whatever the case, the marks composed one way or the other, or
 * the spaces around and between the words. For roles and for units under one parent.
 */
export const nameKey = (name: string): string =>
  name.normalize('NFC').replace(/\s+/gu, ' ').trim().toLocaleLowerCase('vi');
