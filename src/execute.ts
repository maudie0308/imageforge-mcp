import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { Actor } from 'apify';
import { charge, events } from './billing.js';
import { render } from './render.js';
import { actions, type Action, InputError } from './schemas.js';

export interface Services {
  save: (key: string, data: Buffer, mime: string) => Promise<string>;
  push?: (record: Record<string, unknown>) => Promise<void>;
  bill: (event: string) => Promise<void>;
}
export const apifyServices: Services = {
  async save(key, data, contentType) {
    await Actor.setValue(key, data, { contentType });
    const store = await Actor.openKeyValueStore();
    const url = store.getPublicUrl(key);
    const root = process.env.APIFY_LOCAL_STORAGE_DIR || process.env.CRAWLEE_STORAGE_DIR;
    if (root && url.startsWith('file:'))
      return pathToFileURL(resolve(root, 'key_value_stores', store.name ?? store.id, key)).href;
    return url;
  },
  bill: charge,
};
export const localServices: Services = {
  async save(_key, data, mime) {
    return `data:${mime};base64,${data.toString('base64')}`;
  },
  bill: charge,
};
export async function execute(action: Action, input: unknown, services: Services = localServices) {
  const { artifact, summary } = await render(action, input);
  if (!Object.keys(summary).length || artifact?.data.length === 0) throw new Error('Empty output');
  const result: Record<string, unknown> = { action, ...summary };
  if (artifact) {
    const { data, format, includeBase64, fileName } = artifact;
    const stem = fileName?.replace(/\.(png|jpe?g|webp|svg|avif)$/i, '') ?? action;
    const key = `${stem}-${randomUUID()}.${format}`;
    result.fileName = key;
    result.downloadUrl = await services.save(key, data, String(summary.mimeType));
    if (!result.downloadUrl) throw new Error('Missing artifact URL');
    if (includeBase64) result.base64 = data.toString('base64');
  }
  await services.push?.(result);
  await services.bill(events[action]);
  return result;
}

export async function runBatch(
  input: unknown,
  services: Services = {
    ...apifyServices,
    push: async (row) => {
      await Actor.pushData(row);
    },
  },
) {
  if (!input || typeof input !== 'object') throw new InputError('Expected an input object');
  const { action, ...flat } = input as Record<string, unknown>;
  if (!actions.includes(action as Action)) throw new InputError('Unknown action');
  return execute(action as Action, flat[action as Action] ?? flat, services);
}
