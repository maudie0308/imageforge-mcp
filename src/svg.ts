import type { Args } from './schemas.js';

export function escapeXml(value: string) {
  return value
    .replace(/[^\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, ' ')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}
export function svg(width: number, height: number, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="DejaVu Sans, Noto Sans CJK SC, sans-serif">${body}</svg>`;
}
const units = (s: string) =>
  Array.from(s).reduce(
    (n, c) =>
      n +
      (/[ iljI.,:!|]/.test(c)
        ? 0.43
        : /[a-z0-9]/.test(c)
          ? 0.72
          : /[A-Z]/.test(c) && !/[WM]/.test(c)
            ? 0.86
            : 1.16),
    0,
  );
export function line(
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  color: string,
  weight = 400,
  anchor = 'start',
) {
  const font = Math.min(size, maxWidth / units(value));
  return `<text x="${x}" y="${y}" font-size="${font}" text-anchor="${anchor}" font-weight="${weight}" fill="${color}">${escapeXml(value)}</text>`;
}

// Keep words together when possible, splitting long tokens by Unicode code point.
function wrap(value: string, limit: number) {
  const lines: string[] = [];
  let current = '';
  for (const token of value.match(/[\x21-\x7e]+|\s+|[^\s]/gu) ?? []) {
    if (current && units(current + token) > limit) {
      lines.push(current.trimEnd());
      current = '';
    }
    for (const c of token) {
      if (!current && !c.trim()) continue;
      if (units(current + c) > limit) {
        lines.push(current);
        current = '';
      }
      current += c;
    }
  }
  if (current.trim()) lines.push(current.trimEnd());
  return lines;
}

const palettes = {
  slate_pro: ['#0b1325', '#1c304c', '#f8fafc', '#c3d2e5', '#5eead4'],
  indigo_glow: ['#160e39', '#42247c', '#faf5ff', '#dfd5ff', '#c4b5fd'],
  emerald_clean: ['#effdf7', '#c7f4e2', '#083c32', '#245b4c', '#047857'],
  warm_editorial: ['#fff6e7', '#ffdfb8', '#3e211b', '#784538', '#b43e16'],
};
export function card(o: Args<'generate_og_card'>) {
  const { width: w, height: h } = o;
  const [bg, end, ink, muted, accent] = palettes[o.theme],
    a = o.accentColor ?? accent;
  const u = Math.min(w / 1200, h / 630),
    p = 64 * u,
    inner = w - 2 * p;
  const chips = o.metrics ?? [];
  let body = `<defs>
 <linearGradient id="paper" x2="100%" y2="70%"><stop stop-color="${bg}"/><stop offset="1" stop-color="${end}"/></linearGradient>
 <radialGradient id="halo"><stop stop-color="${a}" stop-opacity=".29"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient>
 </defs><rect width="100%" height="100%" fill="url(#paper)"/>
 <circle cx="${w - p}" cy="${p}" r="${430 * u}" fill="url(#halo)"/>`;
  for (let i = 0; i < 5; i++)
    body += `<circle cx="${w - p}" cy="${p}" r="${(108 + i * 23) * u}" fill="none" stroke="${a}" stroke-width="${u * 2}" opacity=".17"/>`;
  body += `<rect x="${p}" y="${54 * u}" width="${48 * u}" height="${6 * u}" fill="${a}"/>`;
  if (o.badge) body += line(o.badge, p + 64 * u, 65 * u, inner * 0.49, 22 * u, a, 700);
  if (o.author) body += line(o.author, w - p, 65 * u, inner * 0.4, 22 * u, ink, 400, 'end');

  const bottom = h - (chips.length ? 184 : 62) * u;
  const room = bottom - 110 * u;
  let size = Math.min(86 * u, w / 10);
  function layout() {
    const title = wrap(o.title, inner / size),
      sub = wrap(o.subtitle ?? '', inner / (size * 0.46));
    return {
      title,
      sub,
      total: size * (title.length * 1.19 + sub.length * 0.61 + (sub.length ? 0.26 : 0)),
    };
  }
  let block = layout();
  while (block.total > room) {
    size *= 0.95;
    block = layout();
  }
  let y = 110 * u + (room - block.total) / 2;
  for (const row of block.title) {
    body += line(row, p, y + size * 0.95, inner, size, ink, 700);
    y += size * 1.19;
  }
  y += size * 0.26;
  for (const row of block.sub) {
    body += line(row, p, y + size * 0.45, inner, size * 0.46, muted);
    y += size * 0.61;
  }
  const gap = 18 * u,
    cw = (inner - gap * (chips.length - 1)) / Math.max(1, chips.length);
  chips.forEach(({ label, value }, i) => {
    const x = p + i * (cw + gap),
      top = h - 151 * u;
    body += `<rect x="${x}" y="${top}" width="${cw}" height="${104 * u}" rx="${16 * u}" fill="${ink}" fill-opacity=".065" stroke="${ink}" stroke-opacity=".16"/>`;
    body +=
      line(value, x + 23 * u, top + 46 * u, cw - 46 * u, 35 * u, a, 700) +
      line(label, x + 23 * u, top + 80 * u, cw - 46 * u, 21 * u, muted);
  });
  return Buffer.from(svg(w, h, body));
}
