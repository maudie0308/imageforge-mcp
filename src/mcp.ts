import express, { type ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { actions, type Action, schemas, InputError } from './schemas.js';
import { execute, localServices, type Services } from './execute.js';

const info = { name: 'imageforge-mcp', version: '1.0.0' };
const descriptions: Record<Action, string> = {
  convert_resize_image:
    'Resize, watermark or convert one base64 image or public image URL to WebP, JPEG, PNG or AVIF.',
  inspect_image:
    'Read dimensions, color and optimization hints from one base64 image or public URL.',
  generate_og_card: 'Design an Open Graph card with a title, optional metrics and author.',
  generate_qr_code: 'Encode content in a QR code with optional caption.',
  generate_barcode: 'Render a shipping, retail or inventory barcode.',
};
function message(e: unknown) {
  if (e instanceof InputError) return e.message;
  if (e instanceof ZodError)
    return e.issues
      .slice(0, 4)
      .map((i) => [i.path.join('.'), i.message].join(' '))
      .join(', ');
  console.error('ImageForge operation failed', e);
  return 'Unable to complete request';
}

export function createMcpServer(services: Services = localServices) {
  const server = new McpServer(info);
  for (const name of actions) {
    server.registerTool(
      name,
      { description: descriptions[name], inputSchema: schemas[name] },
      async (args: unknown) => {
        try {
          const result = await execute(name, args, services);
          return {
            structuredContent: result,
            content: [{ type: 'text' as const, text: JSON.stringify(result) }],
          };
        } catch (e) {
          return { isError: true, content: [{ type: 'text' as const, text: message(e) }] };
        }
      },
    );
  }
  return server;
}
export function createApp(services: Services = localServices) {
  const app = express();
  app.disable('x-powered-by');
  app.get(['/', '/health'], (_req, res) => {
    res.json({ status: 'ok', server: info.name, version: info.version, tools: actions });
  });
  app.use(express.json({ limit: '15mb' }));
  app.post('/api/tools/:toolName', async (req, res) => {
    const name = req.params.toolName as Action;
    if (!actions.includes(name)) {
      res.status(404).json({ error: 'Unknown tool' });
      return;
    }
    res.json(await execute(name, req.body, services));
  });
  app.all('/mcp', async (req, res) => {
    if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
      res.sendStatus(405);
      return;
    }
    const server = createMcpServer(services);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.once('close', () => {
      void server.close().catch(console.warn);
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  const errors: ErrorRequestHandler = (e, _req, res, next) => {
    if (res.headersSent) return next(e);
    if (e.status === 413) {
      res.status(413).json({ error: 'Request exceeds 15 MB' });
      return;
    }
    if (e.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON' });
      return;
    }
    res
      .status(e instanceof ZodError || e instanceof InputError ? 400 : 500)
      .json({ error: message(e) });
  };
  app.use(errors);
  return app;
}
