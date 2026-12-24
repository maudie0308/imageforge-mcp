import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import sharp from 'sharp';
import jsQR from 'jsqr';
import { createApp } from '../src/mcp.js';
import { execute, runBatch, localServices, type Services } from '../src/execute.js';
import { actions, schemas, themes, type Action } from '../src/schemas.js';
import { render } from '../src/render.js';
import { publicAddress } from '../src/source.js';

const original = await sharp({
  create: { width: 480, height: 320, channels: 4, background: '#267598' },
})
  .png()
  .toBuffer();
const imageBase64 = original.toString('base64');
const png = (b: Buffer) => assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
async function artifact(name: Action, input: unknown) {
  const { artifact } = await render(name, input);
  assert.ok(artifact?.data.length);
  return artifact.data;
}
async function dimensions(data: Buffer, w: number, h: number) {
  const meta = await sharp(data).metadata();
  assert.deepEqual([meta.width, meta.height], [w, h]);
}

for (const format of ['webp', 'jpeg', 'png', 'avif'])
  test('resize, watermark and encode ' + format, async () => {
    const args = {
      imageBase64: 'data:image/png;base64,' + imageBase64,
      width: 240,
      height: 180,
      format,
    };
    const result = await execute('convert_resize_image', {
      ...args,
      watermarkText: 'A & B <script>',
      includeBase64: true,
    });
    const b = Buffer.from(String(result.base64), 'base64');
    assert.equal(result.originalWidth, 480);
    assert.equal(result.originalBytes, original.length);
    assert.equal(result.outputBytes, b.length);
    assert.ok(result.downloadUrl);
    await dimensions(b, 240, 180);
    if (format === 'png') png(b);
    if (format === 'webp') {
      assert.equal(b.toString('ascii', 0, 4), 'RIFF');
      assert.equal(b.toString('ascii', 8, 12), 'WEBP');
    }
    if (format === 'jpeg') assert.equal(b.toString('hex', 0, 3), 'ffd8ff');
    if (format === 'avif') assert.match(b.toString('ascii', 4, 16), /ftypavif/);
    assert.notDeepEqual(b, await artifact('convert_resize_image', args));
  });

test('inside fit preserves proportions and metadata is opt-in', async () => {
  const tagged = await sharp(original).withMetadata({ density: 144 }).jpeg().toBuffer();
  for (const stripMetadata of [true, false]) {
    const b = await artifact('convert_resize_image', {
      imageBase64: tagged.toString('base64'),
      format: 'jpeg',
      fit: 'inside',
      width: 120,
      height: 120,
      stripMetadata,
    });
    await dimensions(b, 120, 80);
    assert.equal(Boolean((await sharp(b).metadata()).exif), !stripMetadata);
  }
});

test('reject unsafe sources before saving or charging', async () => {
  let calls = 0;
  const services = {
    ...localServices,
    save: async () => {
      calls++;
      return 'url';
    },
    bill: async () => {
      calls++;
    },
  };
  for (const imageUrl of [
    'http://127.0.0.1:8080/x.png',
    'http://169.254.169.254/latest',
    'http://localhost/test',
    'file:///etc/passwd',
    'http://127.2.0.1',
    'http://0x7f000001',
    'http://[::1]',
    'http://[::ffff:10.0.0.1]',
    'http://[fc01::5]',
    'http://[fe80::1]',
    'https://172.31.255.1',
    'http://192.168.1.1',
    'http://10.0.0.1',
  ])
    for (const action of ['convert_resize_image', 'inspect_image'] as const)
      await assert.rejects(execute(action, { imageUrl }, services), /Blocked/);
  assert.equal(calls, 0);
  assert.ok(publicAddress('8.8.8.8'));
  assert.ok(publicAddress('2606:4700:4700::1111'));
});
test('reject ambiguous sources, oversized images and invalid options', async () => {
  assert.throws(() =>
    schemas.inspect_image.parse({ imageBase64, imageUrl: 'https://example.com' }),
  );
  await assert.rejects(
    render('inspect_image', { imageBase64: Buffer.alloc(10485761).toString('base64') }),
    /10 MB/,
  );
  assert.throws(() =>
    schemas.generate_og_card.parse({ title: 'x', accentColor: 'red" onclick="x' }),
  );
  assert.throws(() => schemas.generate_qr_code.parse({ content: 'x'.repeat(2049) }));
  assert.throws(() => schemas.generate_barcode.parse({ text: '123', scale: 9 }));
});

for (const theme of themes)
  for (const format of ['png', 'svg'])
    test('card ' + theme + ' ' + format, async () => {
      const b = await artifact('generate_og_card', {
        theme,
        format,
        title: '<script>alert(1)</script> & 你好世界 ' + '研究报告'.repeat(12),
        subtitle: 'Longer subtitle for multi-line layout '.repeat(5),
        badge: 'REPORT',
        author: 'A & B',
        metrics: [{ label: 'Visits', value: '32K' }],
      });
      await dimensions(b, 1200, 630);
      if (format === 'png') png(b);
      else {
        const xml = b.toString();
        assert.match(xml, /^<svg/);
        assert.doesNotMatch(xml, /<script>/);
        assert.match(xml, /&lt;script&gt;/);
        assert.match(xml, /A &amp; B/);
        assert.ok((xml.match(/<text /g) ?? []).length > 7);
      }
    });

for (const format of ['png', 'svg'])
  for (const label of [undefined, 'Scan <script> & go'])
    test('QR ' + format + ' ' + (label ?? 'plain'), async () => {
      const b = await artifact('generate_qr_code', {
        content: 'https://example.com',
        format,
        label,
      });
      await dimensions(b, 512, label ? 579 : 512);
      const { data, info } = await sharp(b)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const decode = jsQR as unknown as typeof import('jsqr').default;
      assert.equal(
        decode(new Uint8ClampedArray(data), info.width, info.height)?.data,
        'https://example.com',
      );
      if (format === 'png') png(b);
      else {
        assert.match(b.toString(), /^<svg/);
        if (label) assert.match(b.toString(), /&lt;script&gt;/);
      }
    });

for (const [bcid, text] of Object.entries({
  code128: 'SKU-2026',
  ean13: '5901234123457',
  datamatrix: 'box 12',
  upca: '036000291452',
  code39: 'ABC-42',
  pdf417: 'shipment',
}))
  for (const format of ['png', 'svg'])
    test(bcid + ' ' + format, async () => {
      const b = await artifact('generate_barcode', { bcid, text, format });
      if (format === 'png') png(b);
      else assert.match(b.toString(), /^<svg/);
      assert.ok((await sharp(b).metadata()).width > 10);
    });

test('inspect real RGBA input', async () => {
  const m = await execute('inspect_image', { imageBase64 });
  assert.deepEqual(
    [
      m.width,
      m.height,
      m.format,
      m.channels,
      m.hasAlpha,
      m.space,
      m.sizeBytes,
      m.aspectRatio,
      m.isAnimated,
      m.recommendedFormat,
    ],
    [480, 320, 'png', 4, true, 'srgb', original.length, 1.5, false, 'webp'],
  );
  assert.ok('orientation' in m && 'density' in m && m.estimatedWebpSavingsHint);
});

test('all Actor prefills parse and execute', async () => {
  const { properties } = JSON.parse(readFileSync('.actor/input_schema.json', 'utf8'));
  assert.deepEqual(properties.action.enum, actions);
  for (const action of actions) {
    const input = properties[action].prefill;
    schemas[action].parse(input);
    const row = await runBatch({ action, [action]: input }, localServices);
    assert.equal(row.action, action);
  }
});

test('batch saves then publishes then bills, failures never bill', async () => {
  const log: string[] = [];
  const services: Services = {
    async save(key, b, mime) {
      png(b);
      assert.equal(mime, 'image/png');
      log.push('save');
      return 'https://example.com/' + key;
    },
    async push(row) {
      assert.ok(row.downloadUrl);
      log.push('push');
    },
    async bill(event) {
      log.push(event);
    },
  };
  const input = { action: 'generate_qr_code', content: 'batch' };
  await runBatch(input, services);
  assert.deepEqual(log, ['save', 'push', 'qr-generated']);
  log.length = 0;
  const fail = async () => {
    throw new Error('storage unavailable');
  };
  await assert.rejects(runBatch(input, { ...services, save: fail }));
  await assert.rejects(runBatch(input, { ...services, push: fail }));
  await assert.rejects(runBatch({ ...input, content: '' }, services));
  await assert.rejects(runBatch({ action: 'inspect_image', imageBase64: 'bad' }, services));
  assert.deepEqual(log, ['save']);
});

test('live readiness, stateless MCP tools and REST barcode', async (t) => {
  const server = createApp().listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = 'http://127.0.0.1:' + address.port;
  for (const path of ['/', '/health'])
    assert.equal((await (await fetch(base + path)).json()).status, 'ok');
  const post = (path: string, body: unknown) =>
    fetch(base + path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify(body),
    });
  let id = 0;
  async function rpc(method: string, params: unknown) {
    const res = await post('/mcp', { jsonrpc: '2.0', id: ++id, method, params });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('mcp-session-id'), null);
    const data = await res.json();
    assert.ok(
      data.result && !data.result.isError,
      JSON.stringify(data.error ?? data.result?.content?.[0]?.text?.slice(0, 200)),
    );
    return data.result;
  }
  const init = await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'test', version: '1' },
  });
  assert.equal(init.serverInfo.name, 'imageforge-mcp');
  const list = await rpc('tools/list', {});
  assert.deepEqual(
    list.tools.map((tool: { name: string }) => tool.name).sort(),
    [...actions].sort(),
  );
  for (const [name, args] of Object.entries({
    generate_qr_code: { content: 'abc' },
    generate_og_card: { title: 'Hello' },
  })) {
    const result = await rpc('tools/call', { name, arguments: { ...args, includeBase64: true } });
    png(Buffer.from(result.structuredContent.base64, 'base64'));
  }
  const res = await post('/api/tools/generate_barcode', { text: 'SKU-1', includeBase64: true });
  assert.equal(res.status, 200);
  png(Buffer.from((await res.json()).base64, 'base64'));
  assert.equal(
    (await post('/api/tools/inspect_image', { imageUrl: 'http://localhost' })).status,
    400,
  );
});

test('documented batch inputs match the verified prefills', () => {
  const examples = [...readFileSync('README.md', 'utf8').matchAll(/```json\n([\s\S]*?)\n```/g)];
  const { properties } = JSON.parse(readFileSync('.actor/input_schema.json', 'utf8'));
  assert.deepEqual(
    examples.map((m) => JSON.parse(m[1])),
    actions.map((action) => ({ action, [action]: properties[action].prefill })),
  );
});

test('download rechecks redirects and enforces header and streamed size limits', async (t) => {
  const http = (await import('node:http')).default;
  const { Readable } = await import('node:stream');
  const { EventEmitter } = await import('node:events');
  let requests = 0;
  t.mock.method(
    http,
    'get',
    (options: import('node:http').RequestOptions, callback: (stream: unknown) => void) => {
      requests++;
      assert.equal(options.hostname, '8.8.8.8');
      const redirect = options.path === '/redirect';
      const stream = Readable.from([Buffer.alloc(10485760), Buffer.alloc(1)]);
      callback(
        Object.assign(stream, {
          statusCode: redirect ? 302 : 200,
          headers: redirect
            ? { location: 'http://127.0.0.1/' }
            : options.path === '/header'
              ? { 'content-length': '10485761' }
              : {},
        }),
      );
      return new EventEmitter();
    },
  );
  for (const path of ['redirect', 'header', 'stream']) {
    await assert.rejects(
      render('inspect_image', { imageUrl: 'http://8.8.8.8/' + path }),
      path === 'redirect' ? /Blocked/ : /10 MB/,
    );
  }
  assert.equal(requests, 3);
});

test('portrait WebP card and optional base64 omission', async () => {
  const result = await execute('generate_og_card', {
    width: 900,
    height: 1200,
    title: '独立创作与技术分享',
    format: 'webp',
    fileName: 'poster.png',
  });
  assert.ok(!('base64' in result));
  assert.match(String(result.fileName), /^poster-.*\.webp$/);
  await dimensions(Buffer.from(String(result.downloadUrl).split(',')[1], 'base64'), 900, 1200);
});
