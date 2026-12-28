import type { NgxOrgChart } from 'ngx-org-chart';

import { writePdf } from './pdf';
import { backgroundBehind, drawSvg } from './snapshot';

export type OrgChartExportFormat = 'png' | 'svg' | 'pdf';

export interface OrgChartExportOptions {
  /**
   * Pixels in the picture for each pixel on screen. 2 by default. It is lowered for charts that
   * would exceed what browsers can draw. SVG files stay sharp at any size and ignore it.
   */
  scale?: number;
  /** Any CSS color. The background behind the chart by default. */
  background?: string;
  /** Space around the chart, in pixels. 24 by default. */
  padding?: number;
}

/** The biggest picture that current browsers can draw. */
const MAX_SIDE = 16_384;
const MAX_AREA = 2 ** 26;

const MIME_TYPES: Record<OrgChartExportFormat, string> = {
  png: 'image/png',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
};

/**
 * Draws the whole chart into a file, including what is scrolled out of view, whatever the zoom
 * level. Collapsed nodes stay collapsed.
 */
export async function exportOrgChart<T>(
  chart: NgxOrgChart<T>,
  format: OrgChartExportFormat,
  { scale = 2, background, padding = 24 }: OrgChartExportOptions = {},
): Promise<Blob> {
  // Lets the chart show changes from just before this call, such as `expandAll()`.
  await nextTask();
  await nextTask();

  const surface = chart.element.querySelector<HTMLElement>('[role=tree]');
  const layout = chart.layout();
  if (!surface || layout.width === 0) {
    throw new Error('ngx-org-chart: there are no nodes to export.');
  }
  const width = Math.ceil(layout.width + 2 * padding);
  const height = Math.ceil(layout.height + 2 * padding);
  const options = {
    width,
    height,
    padding,
    background: background ?? backgroundBehind(chart.element),
  };
  if (format === 'svg') {
    return new Blob([await drawSvg(surface, options)], { type: MIME_TYPES.svg });
  }

  const possibleScale = Math.min(
    scale,
    MAX_SIDE / width,
    MAX_SIDE / height,
    Math.sqrt(MAX_AREA / (width * height)),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(width * possibleScale));
  canvas.height = Math.max(1, Math.floor(height * possibleScale));
  const context = canvas.getContext('2d')!;
  if (format === 'pdf') {
    // The picture in a PDF has no transparency.
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (await paintsShadowsRight()) {
    const picture = await loadSvg(await drawSvg(surface, options));
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  } else {
    const picture = await loadSvg(await drawSvg(surface, { ...options, zoom: possibleScale }));
    context.drawImage(await createImageBitmap(picture), 0, 0);
  }
  return format === 'pdf' ? writePdf(context, { width, height }) : toPng(canvas);
}

/** Exports the chart and saves it. The ending of the file name decides the format. */
export async function downloadOrgChart<T>(
  chart: NgxOrgChart<T>,
  fileName: `${string}.${OrgChartExportFormat}`,
  options?: OrgChartExportOptions,
): Promise<void> {
  const format = fileName.split('.').pop()!.toLowerCase();
  if (!(format in MIME_TYPES)) {
    throw new Error(`ngx-org-chart: "${fileName}" has to end in .png, .svg or .pdf.`);
  }
  const url = URL.createObjectURL(
    await exportOrgChart(chart, format as OrgChartExportFormat, options),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // Browsers read the file after the click, and do not say when they are done.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

let shadowCheck: Promise<boolean> | undefined;

/**
 * Safari misplaces shadows when it draws a file onto a canvas, and WebKit on Linux does so when
 * the file is scaled. Both get them right in a bitmap, but only at the original size, so the file
 * has to have the final size already.
 */
function paintsShadowsRight(): Promise<boolean> {
  shadowCheck ??= (async () => {
    // A box in the upper half, with a shadow that covers the lower half.
    const box = 'width:8px;height:4px;box-shadow:0 4px red';
    const context = document.createElement('canvas').getContext('2d')!;
    context.drawImage(
      await loadSvg(
        `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><foreignObject width="8" ` +
          `height="8"><div xmlns="http://www.w3.org/1999/xhtml" style="${box}"/></foreignObject></svg>`,
      ),
      0,
      0,
      16,
      16,
    );
    return context.getImageData(8, 14, 1, 1).data[0] > 0;
  })();
  return shadowCheck;
}

async function loadSvg(svg: string): Promise<HTMLImageElement> {
  const image = new Image();
  // Browsers do not let a page read a picture that has HTML in it if it comes from a blob: URL.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  return image;
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error('ngx-org-chart: the browser could not draw the chart.')),
      MIME_TYPES.png,
    ),
  );
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}
