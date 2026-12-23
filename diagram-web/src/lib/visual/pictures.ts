/** Pictures shown in a diagram: checking them before use, and taking them along in an export. */

import { base } from '$app/paths';

/** A picture that is always there, to start with. */
export const samplePicture = (): string =>
  new URL(`${base}/images/sample-picture.svg`, window.location.href).href;

const cache = new Map<string, Promise<string | null>>();

const toDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result as string));
    reader.addEventListener('error', () => reject(reader.error ?? new Error('Unreadable picture')));
    reader.readAsDataURL(blob);
  });

const read = async (url: string): Promise<string | null> => {
  try {
    const response = await fetch(url, { credentials: 'omit' });
    const blob = await response.blob();
    return response.ok && blob.type.startsWith('image/') ? await toDataUrl(blob) : null;
  } catch {
    // The site of the picture does not allow other pages to read it.
    return null;
  }
};

/** The picture itself as a `data:` address, or nothing when its site does not allow that. */
export const pictureData = (url: string): Promise<string | null> => {
  const known = cache.get(url);
  if (known) return known;
  const picture = read(url);
  cache.set(url, picture);
  // Reading may work later, for example once the network is back.
  void picture.then((data) => data ?? cache.delete(url));
  return picture;
};

const linkOf = (image: Element): string =>
  image.getAttribute('href') ?? image.getAttribute('xlink:href') ?? '';
const linkedImages = (svg: Element): Element[] =>
  [...svg.querySelectorAll('image')].filter((image) => /^(?!data:)./.test(linkOf(image)));

export interface DiagramPictures {
  /** By the address used in the diagram. */
  found: Map<string, string>;
  /** Pictures that cannot be put into a file. */
  missing: string[];
}

/** A drawing used as an image, or saved as a file, cannot load pictures from other places. */
export const picturesOf = async (svg: Element): Promise<DiagramPictures> => {
  const links = [...new Set(linkedImages(svg).map((image) => linkOf(image)))];
  const found = new Map<string, string>();
  const missing: string[] = [];
  await Promise.all(
    links.map(async (link) => {
      const data = await pictureData(link);
      if (data) found.set(link, data);
      else missing.push(link);
    })
  );
  return { found, missing };
};

export const embedPictures = (svg: Element, { found }: DiagramPictures): void => {
  for (const image of linkedImages(svg)) {
    const data = found.get(linkOf(image));
    if (!data) continue;
    image.removeAttribute('xlink:href');
    image.setAttribute('href', data);
  }
};

/** Full address of a picture, when what was typed can be one. */
export const pictureUrl = (text: string): string | undefined => {
  const value = text.trim();
  if (/^data:image\/[\w+.-]+[,;]/i.test(value)) return value.replaceAll('"', '%22');
  try {
    const url = new URL(/^[a-z][\w+.-]*:/i.test(value) ? value : `https://${value}`);
    return /^https?:$/.test(url.protocol) && url.hostname
      ? url.href.replaceAll('"', '%22')
      : undefined;
  } catch {
    return undefined;
  }
};

/** Mermaid draws nothing at all when a picture fails to load, so it is tried first. */
export const canShowPicture = (url: string): Promise<boolean> =>
  new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => resolve(false), 15_000);
    const finish = (shown: boolean): void => {
      clearTimeout(timer);
      resolve(shown);
    };
    image.addEventListener('load', () => finish(image.naturalWidth > 0));
    image.addEventListener('error', () => finish(false));
    image.src = url;
  });
