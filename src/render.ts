import { ZodError } from 'zod';
import sharp from 'sharp';
import qrcode from 'qrcode';
import bwip from 'bwip-js';
import { type Action, type Args, InputError, schemas } from './schemas.js';
import { readImage } from './source.js';
import { card, line, svg } from './svg.js';

const pixelLimit = 40_000_000;
const image = (data: Buffer) => sharp(data, { limitInputPixels: pixelLimit });
type Artifact = { data: Buffer; format: string; fileName?: string; includeBase64: boolean };
export type Rendered = { summary: Record<string, unknown>; artifact?: Artifact };
function file(
  o: { format: string; fileName?: string; includeBase64: boolean },
  data: Buffer,
  summary: Record<string, unknown> = {},
): Rendered {
  const { format, fileName, includeBase64 } = o;
  return {
    summary: {
      ...summary,
      format,
      mimeType: format === 'svg' ? 'image/svg+xml' : 'image/' + format,
      outputBytes: data.length,
    },
    artifact: { data, format, fileName, includeBase64 },
  };
}

async function inspect(o: Args<'inspect_image'>): Promise<Rendered> {
  const data = await readImage(o);
  const m = await image(data).metadata();
  const { width, height, channels, hasAlpha, space } = m;
  const format = m.compression === 'av1' ? 'avif' : m.format;
  const isAnimated = (m.pages ?? 1) > 1 && !!m.delay;
  const modern = format === 'avif' || format === 'webp';
  return {
    summary: {
      format,
      width,
      height,
      aspectRatio: width / height,
      channels,
      hasAlpha,
      space,
      density: m.density ?? null,
      sizeBytes: data.length,
      isAnimated,
      orientation: m.orientation ?? null,
      recommendedFormat: isAnimated || modern ? format : 'webp',
      estimatedWebpSavingsHint: isAnimated
        ? 'Preserve animation. Conversion exports only the first frame.'
        : modern
          ? 'Already compressed. Compare sizes before re-encoding.'
          : format === 'png'
            ? 'Potentially high. Compare WebP at quality 82 and check transparent edges.'
            : 'Try WebP at quality 82 and compare outputBytes with sizeBytes.',
    },
  };
}

async function convert(o: Args<'convert_resize_image'>) {
  const data = await readImage(o);
  const pipeline = image(data);
  const m = await pipeline.metadata();
  const { width: w, height: h } = m.autoOrient;
  const { width, height, fit, format, quality } = o;
  const scale = Math.min((width ?? Infinity) / w, (height ?? Infinity) / h);
  const proportional = fit === 'inside' || !width || !height;
  const outW = proportional
    ? Math.max(1, Math.round(w * (scale === Infinity ? 1 : scale)))
    : width!;
  const outH = proportional
    ? Math.max(1, Math.round(h * (scale === Infinity ? 1 : scale)))
    : height!;
  if (outW * outH > pixelLimit || Math.max(outW, outH) > 16383)
    throw new InputError('Requested image is too large');
  pipeline.autoOrient();
  if (width || height) pipeline.resize({ width, height, fit });
  if (!o.stripMetadata) pipeline.keepMetadata();
  if (o.watermarkText) {
    const bw = Math.max(1, Math.floor(outW * 0.8)),
      bh = Math.max(1, Math.floor(Math.min(outH * 0.16, outW * 0.12)));
    const overlay = svg(
      bw,
      bh,
      `<rect width="100%" height="100%" fill="#000" opacity=".46"/>` +
        line(o.watermarkText, bw * 0.95, bh * 0.69, bw * 0.9, bh * 0.53, '#fff', 700, 'end'),
    );
    pipeline.composite([{ input: Buffer.from(overlay), gravity: 'southeast' }]);
  }
  const { data: output, info } = await pipeline
    .toFormat(format, { quality })
    .toBuffer({ resolveWithObject: true });
  return file(o, output, {
    originalWidth: m.width,
    originalHeight: m.height,
    originalBytes: data.length,
    outputWidth: info.width,
    outputHeight: info.height,
    savedPercent: Number(((1 - output.length / data.length) * 100).toFixed(2)),
  });
}

async function qr(o: Args<'generate_qr_code'>) {
  const { size, margin, errorCorrectionLevel, label, content } = o;
  const opts = {
    width: size,
    margin,
    errorCorrectionLevel,
    color: { dark: o.darkColor, light: o.lightColor },
  };
  const extra = label ? Math.round(size * 0.13) : 0;
  const dimensions = { outputWidth: size, outputHeight: size + extra };
  if (o.format === 'png' && !label) {
    const buf = await qrcode.toBuffer(content, opts);
    if ((await image(buf).metadata()).width !== size)
      throw new InputError('Increase QR size for this content');
    return file(o, buf, dimensions);
  }
  const code = await qrcode.toString(content, { ...opts, type: 'svg' });
  const source = Buffer.from(
    label
      ? svg(
          size,
          size + extra,
          code +
            `<rect y="${size}" width="${size}" height="${extra}" fill="${o.lightColor}"/>` +
            line(
              label,
              size / 2,
              size + extra * 0.68,
              size * 0.92,
              extra * 0.52,
              o.darkColor,
              700,
              'middle',
            ),
        )
      : code,
  );
  return file(o, o.format === 'svg' ? source : await image(source).png().toBuffer(), dimensions);
}

async function barcode(o: Args<'generate_barcode'>) {
  const { bcid, text, height, scale, includeText } = o;
  const options = {
    bcid,
    text,
    height,
    scale,
    includetext: includeText,
    textxalign: 'center' as const,
    padding: 4,
  };
  const source = Buffer.from(bwip.toSVG(options));
  const { width, height: h } = await image(source).metadata();
  if (width * h > pixelLimit) throw new InputError('Reduce barcode scale or height');
  return file(o, o.format === 'svg' ? source : await image(source).png().toBuffer(), {
    outputWidth: width,
    outputHeight: h,
  });
}

export async function render(action: Action, input: unknown): Promise<Rendered> {
  try {
    switch (action) {
      case 'inspect_image':
        return await inspect(schemas.inspect_image.parse(input));
      case 'convert_resize_image':
        return await convert(schemas.convert_resize_image.parse(input));
      case 'generate_barcode':
        return await barcode(schemas.generate_barcode.parse(input));
      case 'generate_qr_code':
        return await qr(schemas.generate_qr_code.parse(input));
      case 'generate_og_card': {
        const o = schemas.generate_og_card.parse(input);
        const source = card(o);
        return file(
          o,
          o.format === 'svg'
            ? source
            : await image(source).toFormat(o.format, { quality: 94 }).toBuffer(),
          { outputWidth: o.width, outputHeight: o.height },
        );
      }
    }
  } catch (error) {
    if (error instanceof InputError || error instanceof ZodError) throw error;
    throw new InputError(
      action === 'generate_barcode'
        ? 'Check barcode characters, length and check digit'
        : action === 'generate_qr_code'
          ? 'Content exceeds QR capacity at this correction level'
          : 'Invalid image or unsupported dimensions',
    );
  }
}
