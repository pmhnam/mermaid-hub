import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { COMMON_ICONS, searchIcons } from './iconCatalog';

const svgs = 'node_modules/@fortawesome/fontawesome-free/svgs';

describe('icon catalog', () => {
  it('only lists icons the bundled font contains', () => {
    const missing = COMMON_ICONS.filter(({ className }) => {
      const [style, name] = className.split(' ');
      return !existsSync(`${svgs}/${style.replace('fa-', '')}/${name.replace('fa-', '')}.svg`);
    });
    expect(missing).toEqual([]);
  });

  it('finds icons by every word and puts names starting with the query first', () => {
    const icons = ['Network wired', 'Wired network', 'Car', 'Cart shopping', 'Scar'].map(
      (label) => ({ className: '', code: label, label })
    );
    expect(searchIcons(icons, 'wired net', 10).map((icon) => icon.label)).toEqual([
      'Wired network',
      'Network wired'
    ]);
    expect(searchIcons(icons, 'car', 2).map((icon) => icon.label)).toEqual([
      'Car',
      'Cart shopping'
    ]);
  });
});
