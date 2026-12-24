import { Actor } from 'apify';
import { createApp } from './mcp.js';
import { runBatch, apifyServices, localServices } from './execute.js';

const { APIFY_META_ORIGIN, MCP_SERVER_MODE, ACTOR_WEB_SERVER_PORT, APIFY_CONTAINER_PORT } =
  process.env;
if (APIFY_META_ORIGIN === 'STANDBY' || MCP_SERVER_MODE === '1') {
  const cloud = Actor.isAtHome();
  if (cloud) await Actor.init();
  const port = Number(ACTOR_WEB_SERVER_PORT || APIFY_CONTAINER_PORT || 8080);
  createApp(cloud ? apifyServices : localServices).listen(port, () =>
    console.log('ImageForge listening on', port),
  );
} else {
  await Actor.init();
  try {
    await runBatch(await Actor.getInput());
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await Actor.exit({ exitCode: process.exitCode === 1 ? 1 : 0 });
  }
}
