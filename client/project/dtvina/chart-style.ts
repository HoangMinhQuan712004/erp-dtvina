/** The look the drawings of our pages share (`chart.tsx`). */
const INK = '#1d1d1f';
const SOFT = '#6e6e73';
export const LINE = '#f0f0f3';
/**
 * Named, not `inherit`: echarts measures a word with a canvas, which knows no `inherit` and measures another, narrower font, so
 * the figures of the axis and the last word of the legend were cut.
 */
export const FONT = {
  fontFamily:
    "-apple-system, BlinkMacSystemFont, 'Inter Variable', 'Segoe UI', sans-serif",
  fontSize: 12,
  color: SOFT,
};
export const TOOLTIP = {
  backgroundColor: '#ffffff',
  borderColor: 'rgba(0,0,0,0.08)',
  borderRadius: 10,
  textStyle: { ...FONT, color: INK },
  confine: true,
};
