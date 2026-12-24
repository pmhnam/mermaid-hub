import { render } from '$/util/mermaid';
import { diagramForAppearance } from '$/util/diagramAppearance';
import type { VisualLayout } from '$/visual/layout';
import { embedPictures, picturesOf } from '$/visual/pictures';
import type { MermaidConfig } from 'mermaid';
import { getSvgDimensions } from './export';
import { drawingFromSvg } from './offscreenDrawing';

export interface ThumbnailSource {
  code: string;
  config: string;
  visualLayout?: VisualLayout | null;
}

interface Picture {
  address: Promise<string>;
  /** Everyone who asked for it before its turn came. */
  viewers?: AbortSignal[];
}

const MAX_CACHED = 200;
const cache = new Map<string, Picture>();
let count = 0;
let last: Promise<unknown> = Promise.resolve();

const parseConfig = (config: string): MermaidConfig => {
  try {
    return JSON.parse(config || '{}') as MermaidConfig;
  } catch {
    return {};
  }
};

const draw = async (
  { code, config, visualLayout }: ThumbnailSource,
  appearance: 'dark' | 'light'
): Promise<string> => {
  const id = `thumbnail-${++count}`;
  const shown = diagramForAppearance(code, parseConfig(config), appearance);
  try {
    const { diagramType, svg } = await render(
      { ...shown.config, suppressErrorRendering: true },
      shown.code,
      id
    );
    const drawing = drawingFromSvg(svg, { code, config, type: diagramType, visualLayout });
    // An image only keeps its proportions when the drawing has a size of its own.
    const { height, width } = getSvgDimensions(drawing);
    drawing.setAttribute('height', String(height));
    drawing.setAttribute('width', String(width));
    drawing.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    drawing.style.maxWidth = '';
    embedPictures(drawing, await picturesOf(drawing));
    const text = new XMLSerializer().serializeToString(drawing);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  } finally {
    document.querySelector(`#d${id}`)?.remove();
  }
};

/**
 * Address of a small picture of a diagram. Pictures are drawn one at a time and remembered.
 * The signal says that whoever asked has left: a picture nobody waits for is not drawn.
 */
export const diagramThumbnail = (
  source: ThumbnailSource,
  appearance: 'dark' | 'light',
  signal: AbortSignal
): Promise<string> => {
  const key = JSON.stringify([appearance, source.code, source.config, source.visualLayout ?? null]);
  const known = cache.get(key);
  if (known) {
    known.viewers?.push(signal);
    return known.address;
  }
  const viewers = [signal];
  const address = last.then(async () => {
    // Let clicks and scrolling through between two drawings.
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (viewers.every(({ aborted }) => aborted)) {
      cache.delete(key);
      throw new DOMException('Nobody waits for this picture.', 'AbortError');
    }
    picture.viewers = undefined;
    return await draw(source, appearance);
  });
  const picture: Picture = { address, viewers };
  last = address.catch(() => undefined);
  cache.set(key, picture);
  if (cache.size > MAX_CACHED) {
    const [oldest] = cache.keys();
    cache.delete(oldest);
  }
  return address;
};
