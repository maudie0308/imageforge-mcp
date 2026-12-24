import { z } from 'zod';

export class InputError extends Error {}
export const maxBytes = 10 * 1024 * 1024;
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const text = (max: number) => z.string().trim().min(1).max(max);
const color = z.string().regex(/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i);
const output = {
  fileName: z
    .string()
    .regex(/^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,99}$/)
    .optional(),
  includeBase64: z.boolean().default(false),
};
const source = {
  imageBase64: text(4 * Math.ceil(maxBytes / 3) + 128).optional(),
  imageUrl: text(4096).optional(),
};
const oneSource = (x: { imageBase64?: string; imageUrl?: string }) =>
  Boolean(x.imageBase64) !== Boolean(x.imageUrl);
const sourceError = 'Supply exactly one of imageBase64 or imageUrl';
const codeFormat = z.enum(['png', 'svg']).default('png');
export const themes = ['slate_pro', 'indigo_glow', 'emerald_clean', 'warm_editorial'] as const;
export const schemas = {
  convert_resize_image: z
    .strictObject({
      ...source,
      ...output,
      width: int(1, 8192).optional(),
      height: int(1, 8192).optional(),
      fit: z.enum(['cover', 'contain', 'inside', 'fill']).default('cover'),
      format: z.enum(['webp', 'png', 'jpeg', 'avif']).default('webp'),
      quality: int(1, 100).default(82),
      stripMetadata: z.boolean().default(true),
      watermarkText: text(256).optional(),
    })
    .refine(oneSource, sourceError),
  generate_og_card: z.strictObject({
    ...output,
    title: text(600),
    subtitle: text(800).optional(),
    badge: text(80).optional(),
    author: text(120).optional(),
    metrics: z
      .array(z.strictObject({ label: text(80), value: text(60) }))
      .max(3)
      .optional(),
    theme: z.enum(themes).default('slate_pro'),
    accentColor: color.optional(),
    width: int(1, 2400).default(1200),
    height: int(1, 2400).default(630),
    format: z.enum(['png', 'webp', 'svg']).default('png'),
  }),
  generate_qr_code: z.strictObject({
    ...output,
    content: z.string().min(1).max(2048),
    format: codeFormat,
    size: int(128, 2048).default(512),
    margin: int(0, 10).default(2),
    errorCorrectionLevel: z.enum(['L', 'M', 'Q', 'H']).default('M'),
    darkColor: color.default('#0F172A'),
    lightColor: color.default('#FFFFFF'),
    label: text(160).optional(),
  }),
  generate_barcode: z.strictObject({
    ...output,
    text: z.string().min(1).max(256),
    bcid: z.enum(['code128', 'ean13', 'upca', 'code39', 'datamatrix', 'pdf417']).default('code128'),
    format: codeFormat,
    scale: int(1, 8).default(3),
    height: int(5, 60).default(14),
    includeText: z.boolean().default(true),
  }),
  inspect_image: z.strictObject(source).refine(oneSource, sourceError),
};
export type Action = keyof typeof schemas;
export type Args<A extends Action> = z.output<(typeof schemas)[A]>;
export const actions = Object.keys(schemas) as Action[];
