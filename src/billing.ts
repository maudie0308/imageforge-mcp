import { Actor } from 'apify';
import type { Action } from './schemas.js';

export const events = {
  convert_resize_image: 'image-converted',
  generate_og_card: 'og-card-generated',
  generate_qr_code: 'qr-generated',
  generate_barcode: 'barcode-generated',
  inspect_image: 'image-inspected',
} as const satisfies Record<Action, string>;

export async function charge(eventName: string) {
  if (!Actor.isAtHome()) return;
  try {
    await Actor.charge({ eventName, count: 1 });
  } catch {
    console.warn('Unable to record billing event', eventName);
  }
}
