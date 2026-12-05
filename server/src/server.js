/* Starts the Ekigo API. Configuration comes from environment variables (see .env.example). */
'use strict';
const http = require('node:http');
const { load } = require('./config');
const { createApp } = require('./app');

let config;
try {
  config = load();
} catch (e) {
  console.error('Configuration error: ' + e.message);
  process.exit(1);
}
config.warnings.forEach((w) => console.warn('Warning: ' + w));

const app = createApp(config);
const server = http.createServer(app.handler);
server.headersTimeout = 15000;
server.requestTimeout = 20000;
server.keepAliveTimeout = 5000;
server.maxHeadersCount = 50;
server.listen(config.port, config.host, () => console.log(`Ekigo API listening on http://${config.host}:${config.port}`));

const timer = setInterval(() => { try { app.sweep(); } catch (e) { console.error('[sweep] ' + e.message); } }, 10 * 60 * 1000);
timer.unref();

function shutdown() {
  server.close(() => { app.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
