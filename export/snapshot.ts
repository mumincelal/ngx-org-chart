import { FileCache, inlineUrls, usedFontFaces } from './files';

export interface SnapshotOptions {
  width: number;
  height: number;
  padding: number;
  background: string;
  /** Makes everything in the file bigger or smaller. */
  zoom?: number;
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';
/** Names for sides that depend on the text direction. The ones for fixed sides say the same. */
const LOGICAL_PROPERTY = /(^|-)(inline|block)(-|$)/;
/** What XML allows in names, which is less than HTML does. */
const XML_NAME = /^[a-z_][\w.:-]*$/i;
const NOT_IN_XML = /[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g;

/**
 * Draws the chart as an SVG file that has the cards in it as HTML, with every style, image and
 * font they need. A file like that is what browsers can turn into a picture.
 */
export async function drawSvg(
  surface: HTMLElement,
  { width, height, padding, background, zoom = 1 }: SnapshotOptions,
): Promise<string> {
  const files = new FileCache();
  const reference = document.createElement('div');
  reference.style.setProperty('all', 'initial', 'important');
  surface.append(reference);
  let copier: Copier;
  let copy: HTMLElement;
  try {
    copier = new Copier(getComputedStyle(reference));
    // Everything is read in one go, so that the chart cannot change halfway.
    copy = copier.copy(surface, reference) as HTMLElement;
  } finally {
    reference.remove();
  }
  await Promise.all(copier.images.map(({ image, url }) => embedImage(image, url, files)));

  const rules = await inlineUrls(copier.rules(), document.baseURI, files);
  const fonts = await usedFontFaces(copier.fontFamilies, files);
  // Styles start from scratch in the file, so the ones above only list what is different.
  const everything = ['', '::before', '::after'].map((pseudo) => `foreignObject *${pseudo}`);
  const css = `${fonts}${everything}{all:initial}${rules}`;

  // The chart is shown at its original size and place, whatever its zoom level.
  copy.style.cssText = 'transform:none;position:relative;inset:auto;margin:0';
  const frame = document.createElementNS(SVG_NAMESPACE, 'svg');
  frame.setAttribute('width', `${width * zoom}`);
  frame.setAttribute('height', `${height * zoom}`);
  frame.setAttribute('viewBox', `0 0 ${width * zoom} ${height * zoom}`);
  const style = document.createElementNS(SVG_NAMESPACE, 'style');
  style.textContent = css;
  const content = document.createElementNS(SVG_NAMESPACE, 'foreignObject');
  content.setAttribute('width', '100%');
  content.setAttribute('height', '100%');
  const page = document.createElementNS(HTML_NAMESPACE, 'div') as HTMLElement;
  page.style.cssText = `display:block;box-sizing:border-box;width:${width}px;height:${height}px;padding:${padding}px`;
  page.style.background = background;
  page.style.setProperty('zoom', `${zoom}`);
  page.append(copy);
  content.append(page);
  frame.append(style, content);
  return new XMLSerializer().serializeToString(frame);
}

/** The color that shows behind an element. */
export function backgroundBehind(element: Element): string {
  for (let current: Element | null = element; current; current = parentOf(current)) {
    const { backgroundColor } = getComputedStyle(current);
    if (!isTransparent(backgroundColor)) {
      return backgroundColor;
    }
  }
  // The page has none either, so the browser's own shows, which can be dark.
  const probe = document.createElement('div');
  probe.style.cssText = 'display:none;background-color:Canvas';
  element.append(probe);
  const { backgroundColor } = getComputedStyle(probe);
  probe.remove();
  return backgroundColor;
}

function parentOf(element: Element): Element | null {
  const root = element.getRootNode();
  return element.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
}

function isTransparent(color: string): boolean {
  return color === 'transparent' || /^rgba\(.*, 0\)$/.test(color);
}

/** Copies elements and writes down how they look. */
class Copier {
  readonly images: { image: HTMLImageElement; url: string }[] = [];
  readonly fontFamilies = new Set<string>();
  private readonly properties: string[];
  private readonly initial: Map<string, string>;
  /** Equal cards share a class, which keeps big charts small. */
  private readonly classByStyle = new Map<string, string>();

  constructor(initialStyle: CSSStyleDeclaration) {
    this.properties = Array.from(initialStyle).filter(
      (name) =>
        !LOGICAL_PROPERTY.test(name) &&
        !name.startsWith('--') &&
        // A file is a still picture.
        !/^(-webkit-)?(animation|transition)/.test(name),
    );
    this.initial = new Map(
      this.properties.map((name) => [name, initialStyle.getPropertyValue(name)]),
    );
  }

  rules(): string {
    return Array.from(this.classByStyle, ([style, name]) => {
      const [pseudo, css] = splitOnce(style, '|');
      return `foreignObject .${name}${pseudo}{${css}}`;
    }).join('');
  }

  copy(source: Element, skipped?: Element): Element {
    const copy = source.cloneNode(false) as Element;
    for (const { name } of [...copy.attributes]) {
      if (!XML_NAME.test(name) || name === 'class' || name === 'style' || name.startsWith('on')) {
        copy.removeAttribute(name);
      }
    }
    copy.setAttribute(
      'class',
      [
        this.classFor(getComputedStyle(source), ''),
        ...['::before', '::after'].flatMap((pseudo) => {
          const style = getComputedStyle(source, pseudo);
          return ['none', 'normal', ''].includes(style.content)
            ? []
            : [this.classFor(style, pseudo)];
        }),
      ].join(' '),
    );

    for (const child of shownChildren(source)) {
      if (child instanceof Element) {
        if (child !== skipped && !isLeftOut(child)) {
          copy.append(this.copy(child));
        }
      } else if (child instanceof Text) {
        copy.append(child.data.replace(NOT_IN_XML, ''));
      }
    }
    return this.copyContent(source, copy);
  }

  /** Copies what an element shows but does not have in its HTML. */
  private copyContent(source: Element, copy: Element): Element {
    if (source instanceof HTMLImageElement) {
      const image = copy as HTMLImageElement;
      ['src', 'srcset', 'sizes', 'loading'].forEach((name) => image.removeAttribute(name));
      paintAtOnce(image);
      this.images.push({ image, url: source.currentSrc || source.src });
    } else if (source instanceof HTMLCanvasElement) {
      const image = document.createElement('img');
      image.className = copy.className;
      paintAtOnce(image);
      try {
        image.src = source.toDataURL();
      } catch {
        // The canvas has a picture from another site in it, so it cannot be read.
      }
      return image;
    } else if (source instanceof HTMLInputElement) {
      copy.setAttribute('value', source.value);
      copy.toggleAttribute('checked', source.checked);
    } else if (source instanceof HTMLTextAreaElement) {
      copy.textContent = source.value;
    } else if (source instanceof HTMLOptionElement) {
      copy.toggleAttribute('selected', source.selected);
    }
    return copy;
  }

  private classFor(style: CSSStyleDeclaration, pseudo: string): string {
    // Colors that are not set follow the text color, so none can be left out once that differs.
    const hasOwnColor = style.color !== this.initial.get('color');
    let css = `direction:${style.direction};unicode-bidi:${style.unicodeBidi};`;
    for (const name of this.properties) {
      const value = style.getPropertyValue(name);
      if (value !== this.initial.get(name) || (hasOwnColor && name.endsWith('color'))) {
        css += `${name}:${name === 'width' ? roundUp(value) : value};`;
      }
    }
    this.fontFamilies.add(style.fontFamily);

    const key = `${pseudo}|${css}`;
    let name = this.classByStyle.get(key);
    if (!name) {
      name = `c${this.classByStyle.size}`;
      this.classByStyle.set(key, name);
    }
    return name;
  }
}

/** Safari would otherwise draw the file first, and big images a little later. */
function paintAtOnce(image: HTMLImageElement): void {
  image.setAttribute('decoding', 'sync');
}

/** Buttons that collapse a node do nothing in a file. Those of collapsed nodes show a number. */
function isLeftOut(element: Element): boolean {
  return (
    element.matches('script, style, template, source') ||
    element.matches('[role=treeitem][aria-expanded=true] > .toggle')
  );
}

/** Looks through web components, which show other children than they have. */
function shownChildren(element: Element): Node[] {
  if (element.shadowRoot) {
    return [...element.shadowRoot.childNodes];
  }
  const assigned = element instanceof HTMLSlotElement ? element.assignedNodes() : [];
  return assigned.length > 0 ? assigned : [...element.childNodes];
}

/** Browsers report widths cut off after a few digits. Text that just fits would wrap. */
function roundUp(width: string): string {
  return /^\d+\.\d+px$/.test(width) ? `${(parseFloat(width) + 0.02).toFixed(3)}px` : width;
}

async function embedImage(image: HTMLImageElement, url: string, files: FileCache): Promise<void> {
  const data = url && (await files.read(url));
  if (data) {
    image.src = data;
  } else {
    // The site of the image does not allow others to read it.
    image.replaceWith(image.dataset['fallback'] ?? image.alt);
  }
}

function splitOnce(text: string, separator: string): [string, string] {
  const index = text.indexOf(separator);
  return [text.slice(0, index), text.slice(index + separator.length)];
}
