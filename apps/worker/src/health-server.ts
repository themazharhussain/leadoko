import { createServer, type Server } from 'node:http';

// Loopback only: the health check is for PM2 and monitoring on this machine, never for the internet.
const HEALTH_HOST = '127.0.0.1';

/** Answers GET /health with 200 while the engine process is up; every other request gets 404. */
export function startHealthServer(port: number): Promise<Server> {
  const server = createServer((request, response) => {
    const isHealth = request.method === 'GET' && request.url === '/health';
    response.writeHead(isHealth ? 200 : 404, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    response.end(isHealth ? '{"status":"ok"}' : '{"status":"not_found"}');
  });
  // The engine's own shutdown decides when the process ends; an open health port must never keep it alive.
  server.unref();
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HEALTH_HOST, () => resolve(server));
  });
}
