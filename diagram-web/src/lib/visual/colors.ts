/** Colours and ready-made styles offered by the canvas toolbars. */
import type { StylePatch } from './edit/types';

/** Rows of six, from neutral over strong to pastel tones. */
export const SWATCHES: { label: string; value: string }[] = [
  { label: 'Black', value: '#000000' },
  { label: 'Charcoal', value: '#444444' },
  { label: 'Slate', value: '#64748b' },
  { label: 'Gray', value: '#999999' },
  { label: 'Light gray', value: '#e2e8f0' },
  { label: 'White', value: '#ffffff' },
  { label: 'Red', value: '#d50000' },
  { label: 'Orange', value: '#ff6d00' },
  { label: 'Yellow', value: '#ffd600' },
  { label: 'Green', value: '#00c853' },
  { label: 'Blue', value: '#2962ff' },
  { label: 'Purple', value: '#aa00ff' },
  { label: 'Light red', value: '#ffcdd2' },
  { label: 'Light orange', value: '#ffe0b2' },
  { label: 'Light yellow', value: '#fff9c4' },
  { label: 'Light green', value: '#c8e6c9' },
  { label: 'Light blue', value: '#bbdefb' },
  { label: 'Light purple', value: '#e1bee7' }
];

export interface StylePreset {
  label: string;
  patch: { color: string; fill: string; stroke: string };
}

export const STYLE_PRESETS: StylePreset[] = [
  { label: 'Aqua', patch: { color: '#1f6f60', fill: '#dcfaf3', stroke: '#3fcfae' } },
  { label: 'Sky', patch: { color: '#1f4e8c', fill: '#e0edff', stroke: '#4a90e2' } },
  { label: 'Rose', patch: { color: '#9b2346', fill: '#ffe1e8', stroke: '#f0708f' } },
  { label: 'Peach', patch: { color: '#8a4b16', fill: '#ffecd9', stroke: '#f5a15b' } },
  { label: 'Pine', patch: { color: '#ffffff', fill: '#1f5c42', stroke: '#123b2a' } },
  { label: 'Ash', patch: { color: '#1f2937', fill: '#eef0f3', stroke: '#8b95a5' } }
];

export interface BorderStyle {
  dash: string | null;
  id: string;
  label: string;
  width: string;
}

export const BORDER_STYLES: BorderStyle[] = [
  { dash: null, id: 'none', label: 'No border', width: '0px' },
  { dash: null, id: 'thin', label: 'Thin', width: '1px' },
  { dash: null, id: 'medium', label: 'Medium', width: '2px' },
  { dash: null, id: 'thick', label: 'Thick', width: '4px' },
  { dash: '5 5', id: 'thin-dashed', label: 'Thin dashed', width: '1px' },
  { dash: '5 5', id: 'medium-dashed', label: 'Medium dashed', width: '2px' },
  { dash: '5 5', id: 'thick-dashed', label: 'Thick dashed', width: '4px' }
];

export const borderPatch = (style: BorderStyle): StylePatch => ({
  'stroke-dasharray': style.dash,
  'stroke-width': style.width
});

export const currentBorder = (style: Record<string, string>): string | undefined =>
  BORDER_STYLES.find(
    (option) =>
      option.width === style['stroke-width'] &&
      Boolean(option.dash) === (style['stroke-dasharray'] !== undefined)
  )?.id;

const HEX = /^#(?:[\da-f]{3}|[\da-f]{6})$/i;

export const toHex = (value: string | undefined): string | undefined => {
  if (!value || !HEX.test(value)) return;
  const digits = value.slice(1).toLowerCase();
  return `#${digits.length === 3 ? [...digits].map((digit) => digit + digit).join('') : digits}`;
};

/** Black or white, whichever is easier to read on `background`. */
export const readableOn = (background: string): '#000000' | '#ffffff' => {
  const hex = toHex(background) ?? '#ffffff';
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.040_45 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
};

/**
 * Filling an element also keeps its text readable: themes assume their own fill, so a dark
 * fill would hide dark text. A text colour picked by the user is left alone.
 */
export const fillPatch = (value: string | null, style: Record<string, string>): StylePatch => {
  const text = toHex(style.color);
  const automatic = !style.color || text === '#000000' || text === '#ffffff';
  if (!automatic) return { fill: value };
  return { color: value === null ? null : readableOn(value), fill: value };
};
