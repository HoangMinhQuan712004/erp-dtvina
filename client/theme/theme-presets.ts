import { withDtvTheme } from '../project/dtvina/theme.js';

// Project edition: dtvina, the first preset is the default.
export const themePresets = withDtvTheme([
  { id: 'compact', labelKey: 'appearance.themes.compact' },
  { id: 'default', labelKey: 'appearance.themes.default' },
] as const);

export type ThemePresetId = (typeof themePresets)[number]['id'];
export const defaultThemePreset: ThemePresetId = themePresets[0].id;
