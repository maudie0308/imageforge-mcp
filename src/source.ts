import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { InputError, maxBytes, type Args } from './schemas.js';

export function publicAddress(address: string) {
  const ip = ipaddr.process(address);
  if (ip.range() !== 'unicast') return false;
  // Restrict IPv6 to global unicast and exclude transition networks.
  if (ip.kind() === 'ipv6') {
    const [first, second] = (ip as ipaddr.IPv6).parts;
    return (first & 0xe000) === 0x2000 && first !== 0x2002 && !(first === 0x2001 && second < 0x200);
  }
  return ip.toString() !== '168.63.129.16';
}

const tooLarge = () => new InputError('Image exceeds 10 MB');
async function download(url: URL, signal: AbortSignal, redirects = 0): Promise<Buffer> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    /(^|\.)localhost\.?$/i.test(host) ||
    redirects > 4
  )
    throw new InputError('Blocked image URL');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || !addresses.every((a) => publicAddress(a.address)))
    throw new InputError('Blocked image address');
  signal.throwIfAborted();
  // Pin the connection to the checked address. Preserve Host and TLS identity.
  const secure = url.protocol === 'https:';
  const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
    (secure ? https : http)
      .get(
        {
          hostname: addresses[0].address,
          port: url.port || undefined,
          path: url.pathname + url.search,
          headers: { Host: url.host },
          agent: false,
          ...(secure && !isIP(host) ? { servername: host } : {}),
          signal,
        },
        resolve,
      )
      .on('error', reject);
  });
  const status = response.statusCode ?? 0;
  if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
    response.destroy();
    return download(new URL(response.headers.location, url), signal, redirects + 1);
  }
  if (status !== 200) {
    response.destroy();
    throw new InputError('Image download failed');
  }
  if (Number(response.headers['content-length']) > maxBytes) {
    response.destroy();
    throw tooLarge();
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of response) {
    length += chunk.length;
    if (length > maxBytes) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

export async function readImage(input: Args<'inspect_image'>) {
  if (input.imageBase64) {
    const raw = input.imageBase64
      .replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '')
      .replace(/\s/g, '');
    if (!raw || raw.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw))
      throw new InputError('Invalid base64');
    const buffer = Buffer.from(raw, 'base64');
    if (buffer.length > maxBytes) throw tooLarge();
    return buffer;
  }
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      download(new URL(input.imageUrl!), controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new InputError('Image download timed out'));
        }, 10000);
      }),
    ]);
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError('Invalid URL or image download failed');
  } finally {
    clearTimeout(timer);
  }
}
