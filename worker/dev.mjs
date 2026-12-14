// 手元で試すためのサーバー：node worker/dev.mjs [port]
// データはメモリにだけ置き、止めると消える。
import http from 'node:http';
import { createHandler } from './src/app.js';

export function memoryKv() {
  const m = new Map();
  const alive = (k) => {
    const v = m.get(k);
    if (v && v.exp && v.exp < Date.now()) { m.delete(k); return null; }
    return v;
  };
  return {
    async get(k) { return alive(k)?.value ?? null; },
    async put(k, value, opt = {}) { m.set(k, { value, exp: opt.expirationTtl ? Date.now() + opt.expirationTtl * 1000 : 0 }); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix) && alive(k)).map((name) => ({ name })), list_complete: true }; },
    _map: m,
  };
}

export function startDev(port = 8787, kv = memoryKv()) {
  const handle = createHandler({ kv, allowedOrigins: ['*'] });
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const request = new Request(`http://localhost:${port}${req.url}`, {
      method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
    });
    const r = await handle(request);
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  return new Promise((ok) => server.listen(port, () => ok(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2]) || 8787;
  await startDev(port);
  console.log(`dev api: http://localhost:${port}/api`);
}
