/** `url()` in a style, with or without quotes. */
const CSS_URL = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^'")\s]+))\s*\)/g;

/** Reads files that a drawing refers to, each of them once. */
export class FileCache {
  private readonly files = new Map<string, Promise<string | null>>();

  /** Returns a file as a `data:` URL, or `null` if it cannot be read. */
  read(url: string): Promise<string | null> {
    if (url.startsWith('data:')) {
      return Promise.resolve(url);
    }
    let file = this.files.get(url);
    if (!file) {
      file = readAsDataUrl(url);
      this.files.set(url, file);
    }
    return file;
  }
}

/** Puts the files that styles refer to into the styles themselves. */
export async function inlineUrls(css: string, base: string, files: FileCache): Promise<string> {
  const replacements = await Promise.all(
    Array.from(css.matchAll(CSS_URL), async ([, double, single, bare]) => {
      const url = double ?? single ?? bare;
      const [page, fragment] = url.split('#');
      if (fragment && (page === '' || page === document.URL.split('#')[0])) {
        // Something in the drawing itself, such as an arrowhead.
        return `url("#${fragment}")`;
      }
      return `url("${(await files.read(new URL(url, base).href)) ?? 'data:,'}")`;
    }),
  );
  return css.replace(CSS_URL, () => replacements.shift()!);
}

/** Returns the `@font-face` rules that the given families need, with the fonts in them. */
export async function usedFontFaces(
  fontFamilies: ReadonlySet<string>,
  files: FileCache,
): Promise<string> {
  const families = new Set(
    [...fontFamilies].flatMap((list) => list.split(',').map(normalizeFamily)),
  );
  // Fonts often come in many files, one for each script. The page has loaded the needed ones.
  const loaded = new Set(
    Array.from(document.fonts)
      .filter(({ status, family }) => status === 'loaded' && families.has(normalizeFamily(family)))
      .map(keyOfFace),
  );
  if (loaded.size === 0) {
    return '';
  }

  const sheets = [...document.styleSheets, ...document.adoptedStyleSheets];
  const faces = (await Promise.all(sheets.map(findFontFaces))).flat();
  const rules = await Promise.all(
    faces
      .filter(({ rule }) =>
        loaded.has(
          keyOfFace({
            family: rule.style.getPropertyValue('font-family'),
            weight: rule.style.getPropertyValue('font-weight'),
            style: rule.style.getPropertyValue('font-style'),
            unicodeRange: rule.style.getPropertyValue('unicode-range'),
          }),
        ),
      )
      .map(({ rule, base }) => inlineUrls(rule.cssText, base, files)),
  );
  return rules.join('');
}

interface FoundFace {
  rule: CSSFontFaceRule;
  base: string;
}

async function findFontFaces(sheet: CSSStyleSheet): Promise<FoundFace[]> {
  const base = sheet.href ?? document.baseURI;
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    // Pages cannot look into styles from another site, but that may allow reading the file.
    const text = await fetch(base).then(
      (response) => (response.ok ? response.text() : ''),
      () => '',
    );
    const copy = new CSSStyleSheet();
    copy.replaceSync(text);
    rules = copy.cssRules;
  }
  return (await Promise.all(Array.from(rules, (rule) => findInRule(rule, base)))).flat();
}

async function findInRule(rule: CSSRule, base: string): Promise<FoundFace[]> {
  if (rule instanceof CSSFontFaceRule) {
    return [{ rule, base }];
  }
  if (rule instanceof CSSImportRule) {
    return rule.styleSheet ? findFontFaces(rule.styleSheet) : [];
  }
  if (rule instanceof CSSGroupingRule) {
    return (
      await Promise.all(Array.from(rule.cssRules, (inner) => findInRule(inner, base)))
    ).flat();
  }
  return [];
}

/** Browsers write the same font face differently in rules and in `document.fonts`. */
function keyOfFace(face: {
  family: string;
  weight: string;
  style: string;
  unicodeRange: string;
}): string {
  const weight = (face.weight || 'normal').replace('normal', '400').replace('bold', '700');
  const range = (face.unicodeRange || 'U+0-10FFFF').toUpperCase().replace(/\s|U\+0*(?=.)/g, '');
  return [normalizeFamily(face.family), weight, face.style || 'normal', range].join('|');
}

function normalizeFamily(family: string): string {
  return family
    .trim()
    .replace(/^["']|["']$/g, '')
    .toLowerCase();
}

async function readAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }
    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    // Not reachable, or its site does not allow others to read it.
    return null;
  }
}
