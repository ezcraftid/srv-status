import { loadAppConfig } from './config/index.js';
import { createServer } from './app.js';

let server;

async function main() {
  const config = loadAppConfig();
  server = await createServer({ config, deferInitialProbes: true });

  await server.listen({
    host: config.env.HOST,
    port: config.env.PORT,
  });

  // Run initial service probes AFTER HTTP port is bound so self-probes never false-fail on boot
  await server.monitorEngine.collectServicesTick();
  server.monitorEngine.start();

  const envLabel = server.monitorEngine.envInfo?.environmentLabel || 'Linux';
  console.log(
    `[localsrv-status] Listening on http://${config.env.HOST}:${config.env.PORT} (${envLabel})`,
  );
}

async function shutdown(signal) {
  console.log(`[localsrv-status] Received ${signal}, shutting down gracefully...`);
  try {
    if (server) {
      await server.close();
    }
    process.exit(0);
  } catch (err) {
    console.error('[localsrv-status] Shutdown error:', err);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  console.error('[localsrv-status] Unhandled promise rejection:', reason);
});

main().catch((err) => {
  console.error('[localsrv-status] Failed to start:', err.message);
  process.exit(1);
});
