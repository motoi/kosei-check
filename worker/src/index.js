import { createHandler } from './app.js';

let handler;
export default {
  async fetch(request, env) {
    if (!handler) {
      handler = createHandler({
        kv: env.KOSEI,
        allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
      });
    }
    return handler(request);
  },
};
