/** Font Awesome icons that can be put in a label, as Mermaid writes them (`fa:fa-car`). */

export interface CatalogIcon {
  /** Classes that draw the icon in the page. */
  className: string;
  /** The form used inside a Mermaid label. */
  code: string;
  label: string;
}

const solid = (name: string): CatalogIcon => ({
  className: `fa-solid fa-${name}`,
  code: `fa:fa-${name}`,
  label: labelOf(name)
});
const brand = (name: string): CatalogIcon => ({
  className: `fa-brands fa-${name}`,
  code: `fab:fa-${name}`,
  label: labelOf(name)
});
const labelOf = (name: string): string => {
  const words = name.replaceAll('-', ' ');
  return words[0].toUpperCase() + words.slice(1);
};

/** Shown before anything is searched. */
export const COMMON_ICONS: CatalogIcon[] = [
  ...[
    'user',
    'users',
    'building',
    'house',
    'store',
    'server',
    'database',
    'cloud',
    'network-wired',
    'laptop',
    'desktop',
    'mobile-screen',
    'globe',
    'code',
    'terminal',
    'gear',
    'gears',
    'robot',
    'microchip',
    'lock',
    'key',
    'shield-halved',
    'envelope',
    'comment',
    'bell',
    'phone',
    'calendar',
    'clock',
    'file',
    'folder',
    'book',
    'chart-line',
    'chart-pie',
    'magnifying-glass',
    'filter',
    'list-check',
    'circle-check',
    'circle-xmark',
    'triangle-exclamation',
    'circle-question',
    'lightbulb',
    'star',
    'heart',
    'flag',
    'cart-shopping',
    'credit-card',
    'money-bill',
    'truck',
    'car',
    'plane'
  ].map(solid),
  ...[
    'github',
    'docker',
    'aws',
    'google',
    'microsoft',
    'slack',
    'python',
    'js',
    'react',
    'java'
  ].map(brand)
];

const namesIn = (css: string): string[] => [
  ...new Set([...css.matchAll(/\.fa-([\da-z-]+)[^{}]*\{\s*--fa:/g)].map((match) => match[1]))
];

let all: Promise<CatalogIcon[]> | undefined;

/** Every icon of the bundled font. Read from its stylesheet, so it always matches the font. */
export const loadAllIcons = (): Promise<CatalogIcon[]> =>
  (all ??= Promise.all([
    import('@fortawesome/fontawesome-free/css/fontawesome.min.css?raw'),
    import('@fortawesome/fontawesome-free/css/brands.min.css?raw')
  ]).then(([solidCss, brandCss]) => [
    ...namesIn(solidCss.default).map(solid),
    ...namesIn(brandCss.default).map(brand)
  ]));

export const searchIcons = (icons: CatalogIcon[], query: string, limit: number): CatalogIcon[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = icons.filter((icon) => {
    const label = icon.label.toLowerCase();
    return words.every((word) => label.includes(word));
  });
  // Names that start with the query are what was most likely meant.
  const first = words.join(' ');
  return matches
    .map((icon, index) => ({ icon, index, starts: icon.label.toLowerCase().startsWith(first) }))
    .sort((a, b) => Number(b.starts) - Number(a.starts) || a.index - b.index)
    .slice(0, limit)
    .map(({ icon }) => icon);
};
