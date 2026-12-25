# ImageForge MCP

[![Run on Apify Store](https://img.shields.io/badge/Apify%20Store-Run%20ImageForge%20MCP-00A859?style=for-the-badge&logo=apify)](https://apify.com/juicy_attic/imageforge-mcp)
[![MCP Streamable HTTP](https://img.shields.io/badge/MCP-Streamable%20HTTP-5144DC?style=for-the-badge)](https://apify.com/juicy_attic/imageforge-mcp)
[![Commercial Support](https://img.shields.io/badge/PayPal-Commercial%20License-00457C?style=for-the-badge&logo=paypal)](https://paypal.me/maxmaudie0308)

> **Hosted Cloud Endpoint (Live on Apify Store)**: [`https://apify.com/juicy_attic/imageforge-mcp`](https://apify.com/juicy_attic/imageforge-mcp) · **MCP URL**: `https://juicy-attic--imageforge-mcp.apify.actor/mcp` · **Studio Catalog**: [`https://maudie0308.github.io/max-ai-studio/`](https://maudie0308.github.io/max-ai-studio/)

Resize product photos, strip EXIF, add watermarks, make Open Graph covers, and generate QR codes and barcodes from an AI agent or automation. ImageForge runs as an Apify Standby MCP server, a REST service for n8n and Make, or a batch Actor. Rendering uses Sharp, QRCode and bwip-js locally, with no image API key required.

```jsonc
{
  "mcpServers": {
    "imageforge": {
      "url": "https://juicy-attic--imageforge-mcp.apify.actor/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

## Run a tool

In Apify Console, choose an action and edit its JSON settings. Run the Actor and open the default dataset for the result. Generated files are in the default key-value store. Each batch run performs one action. You can also send a flat object with `action` alongside its arguments.

For MCP, connect a Streamable HTTP client to the Standby URL with `/mcp` appended. The server is stateless. Use the tool names below and pass only their arguments. For REST, POST the same arguments as JSON to `/api/tools/<toolName>`. Use your Apify authentication when calling the hosted service.

```sh
curl -sS http://localhost:8080/api/tools/generate_qr_code \
  -H 'Content-Type: application/json' \
  -d '{"content":"https://example.com","label":"Open the guide","size":512}'
```

## Batch examples

### Convert and resize

```json
{
  "action": "convert_resize_image",
  "convert_resize_image": {
    "imageBase64": "iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAMElEQVRIiWNwCZ1JU8QwakHoaBDNHE1FLqMZbeZoUeEyWpqGjlY4LqNVZujgblUAAAaqli6rsnwKAAAAAElFTkSuQmCC",
    "width": 320,
    "height": 240,
    "watermarkText": "Studio",
    "format": "webp"
  }
}
```

### Open Graph card

```json
{
  "action": "generate_og_card",
  "generate_og_card": {
    "title": "The State of Open Data",
    "subtitle": "What changed in public research this year",
    "badge": "2026 REPORT",
    "author": "Field Notes",
    "theme": "indigo_glow",
    "metrics": [
      {
        "value": "124",
        "label": "Datasets"
      },
      {
        "value": "32",
        "label": "Countries"
      }
    ],
    "format": "png"
  }
}
```

### QR code

```json
{
  "action": "generate_qr_code",
  "generate_qr_code": {
    "content": "https://example.com",
    "label": "Open the guide",
    "size": 512
  }
}
```

### Barcode

```json
{
  "action": "generate_barcode",
  "generate_barcode": {
    "text": "SKU-2026-42",
    "bcid": "code128",
    "format": "svg"
  }
}
```

### Image inspection

```json
{
  "action": "inspect_image",
  "inspect_image": {
    "imageBase64": "iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAMElEQVRIiWNwCZ1JU8QwakHoaBDNHE1FLqMZbeZoUeEyWpqGjlY4LqNVZujgblUAAAaqli6rsnwKAAAAAElFTkSuQmCC"
  }
}
```

## Tool arguments

Each file-producing tool accepts `fileName` (a safe filename of up to 100 characters) and `includeBase64` (default false). Image inputs accept exactly one of `imageBase64` (raw or an image data URI) and `imageUrl` (public HTTP or HTTPS). The examples embed a small PNG so they work offline.

| Tool | Options and defaults | Billing event |
| --- | --- | --- |
| `convert_resize_image` | Optional `width` and `height` in pixels (1–8192), `fit` cover, contain, inside or fill (default cover), `format` webp, jpeg, png or avif (default webp), `quality` 1–100 (82), `stripMetadata` true, optional `watermarkText`. | `image-converted` |
| `generate_og_card` | Required `title`. Optional `subtitle`, `badge`, `author`, up to three `metrics` with string label and value, and hex `accentColor`. Choose `theme` slate_pro (default), indigo_glow, emerald_clean or warm_editorial. Default `width` 1200 and `height` 630, up to 2400 each. Choose `format` png (default), webp or svg. | `og-card-generated` |
| `generate_qr_code` | Required `content` up to 2048 characters. Choose `format` png (default) or svg, `size` 128–2048 (512), `margin` 0–10 (2), `errorCorrectionLevel` L, M (default), Q or H, `darkColor` #0F172A, `lightColor` #FFFFFF. Optional `label` adds height below the square. Actual capacity depends on encoding and correction level. | `qr-generated` |
| `generate_barcode` | Required `text` up to 256 characters. Choose `bcid` code128 (default), ean13, upca, code39, datamatrix or pdf417. Choose `format` png (default) or svg, `scale` 1–8 (3), `height` 5–60 mm (14), `includeText` true. Symbologies impose their own length, character, check digit and caption rules. | `barcode-generated` |
| `inspect_image` | Image input only. Returns format, dimensions, aspect ratio, channels, alpha, color space, density, size, animation, orientation and optimization hints. | `image-inspected` |

## Results and limits

- File results contain `fileName` with a unique suffix, `downloadUrl`, `mimeType`, `format`, `outputWidth`, `outputHeight`, `outputBytes` and optional raw `base64`. Conversion adds original dimensions, byte count and `savedPercent`. Negative savings mean the file grew. Inspection produces a summary only.
- Conversion applies EXIF orientation and exports the first frame. A single dimension keeps proportions. With both dimensions, cover crops, contain pads, inside fits within bounds and fill stretches. Watermarks appear at bottom right.
- The image limit is 10 MiB with a 10-second total URL deadline, up to four revalidated redirects and a 40-megapixel processing limit. Private, loopback and link-local destinations are blocked. JSON requests are limited to 15 MiB.
- Configure the five listed pay-per-event names on Apify. The Actor attempts one charge after successful output, storage for files, and dataset publication in batch mode. Local runs skip billing. A billing API failure is logged and preserves the result.

## Local development

Use Node.js 20.19+ or a current Node LTS. Install CJK fonts locally for Chinese, Japanese or Korean raster text. The Dockerfile installs fonts and Linux-native Sharp dependencies.

```sh
npm install
npm run typecheck
npm run build
npm test
npm run start:mcp
```

Check `GET /` or `GET /health`. The port comes from `ACTOR_WEB_SERVER_PORT`, then `APIFY_CONTAINER_PORT`, then 8080. Standby starts with `APIFY_META_ORIGIN=STANDBY` or `MCP_SERVER_MODE=1`. Local HTTP returns self-contained data URLs and has no built-in authentication. Keep it on a trusted network.

For local batch use, save one example as `storage/key_value_stores/default/INPUT.json` and run `npm start` after building. Local file URLs refer to that machine. The hosted Actor uses Apify storage URLs. Treat download links as sensitive.

[Commercial support via PayPal](https://paypal.me/maxmaudie0308)
