import { afterEach, describe, expect, it, vi } from 'vitest';
import { embedPictures, picturesOf, pictureUrl } from './pictures';

const drawing = (links: string[]): SVGSVGElement => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const link of links) {
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    image.setAttribute('href', link);
    svg.append(image);
  }
  return svg;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('pictures', () => {
  it('accepts web addresses and data, and nothing else', () => {
    expect(pictureUrl(' example.com/a.png ')).toBe('https://example.com/a.png');
    expect(pictureUrl('https://example.com/a"b.png')).toBe('https://example.com/a%22b.png');
    expect(pictureUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
    expect(pictureUrl('javascript:alert(1)')).toBeUndefined();
    expect(pictureUrl('data:text/html,hi')).toBeUndefined();
    expect(pictureUrl('')).toBeUndefined();
  });

  it('puts pictures into the drawing and names those it cannot read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        url.includes('private')
          ? Promise.reject(new TypeError('Failed to fetch'))
          : Promise.resolve({
              blob: () => Promise.resolve(new Blob(['x'], { type: 'image/png' })),
              ok: true
            })
      )
    );
    const svg = drawing([
      'https://example.com/open.png',
      'https://example.com/private.png',
      'data:image/png;base64,AAAA'
    ]);
    const pictures = await picturesOf(svg);
    expect(pictures.missing).toStrictEqual(['https://example.com/private.png']);
    embedPictures(svg, pictures);
    const links = [...svg.querySelectorAll('image')].map((image) => image.getAttribute('href'));
    expect(links[0]).toMatch(/^data:image\/png/);
    expect(links.slice(1)).toStrictEqual([
      'https://example.com/private.png',
      'data:image/png;base64,AAAA'
    ]);
  });
});
