/** PDF pages are measured in points, 72 to an inch where CSS has 96 pixels. */
const POINTS_PER_PIXEL = 0.75;
/** Readers do not have to accept bigger pages. */
const MAX_PAGE_SIDE = 14_400;
/** Read in strips, because all pixels at once can take hundreds of megabytes. */
const STRIP_HEIGHT = 256;

/** Writes a PDF with one page that is filled by a picture. */
export async function writePdf(
  context: CanvasRenderingContext2D,
  size: { width: number; height: number },
): Promise<Blob> {
  const shrink = Math.min(
    1,
    MAX_PAGE_SIDE / (Math.max(size.width, size.height) * POINTS_PER_PIXEL),
  );
  const width = (size.width * POINTS_PER_PIXEL * shrink).toFixed(2);
  const height = (size.height * POINTS_PER_PIXEL * shrink).toFixed(2);
  const { canvas } = context;
  const pixels = await compressPixels(context);
  const content = `q ${width} 0 0 ${height} 0 0 cm /Chart Do Q`;

  const parts: (string | Blob)[] = [];
  const offsets: number[] = [];
  let length = 0;
  const write = (part: string | Blob) => {
    parts.push(part);
    // Everything written as text here is ASCII, so characters and bytes are the same.
    length += typeof part === 'string' ? part.length : part.size;
  };
  const writeObject = (dictionary: string, stream?: string | Blob) => {
    offsets.push(length);
    write(`${offsets.length} 0 obj\n${dictionary}\n`);
    if (stream !== undefined) {
      write('stream\n');
      write(stream);
      write('\nendstream\n');
    }
    write('endobj\n');
  };

  write('%PDF-1.4\n');
  writeObject('<< /Type /Catalog /Pages 2 0 R >>');
  writeObject('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  writeObject(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Contents 4 0 R ` +
      `/Resources << /XObject << /Chart 5 0 R >> >> >>`,
  );
  writeObject(`<< /Length ${content.length} >>`, content);
  writeObject(
    `<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${pixels.size} >>`,
    pixels,
  );

  const tableStart = length;
  const rows = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`);
  write(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${rows.join('')}`);
  write(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\n`);
  write(`startxref\n${tableStart}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

async function compressPixels(context: CanvasRenderingContext2D): Promise<Blob> {
  const { width, height } = context.canvas;
  let top = 0;
  const strips = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      if (top >= height) {
        controller.close();
        return;
      }
      const { data } = context.getImageData(0, top, width, Math.min(STRIP_HEIGHT, height - top));
      const rgb = new Uint8Array((data.length / 4) * 3);
      for (let from = 0, to = 0; from < data.length; from += 4) {
        rgb[to++] = data[from];
        rgb[to++] = data[from + 1];
        rgb[to++] = data[from + 2];
      }
      controller.enqueue(rgb);
      top += STRIP_HEIGHT;
    },
  });
  return new Response(strips.pipeThrough(new CompressionStream('deflate'))).blob();
}
