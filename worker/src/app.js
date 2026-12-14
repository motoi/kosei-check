// 校正チェックの小さなサーバー。置くのは「鍵のかけら」と「暗号化された返信」だけで、本文は受け取らない。
// Cloudflare Workers でも、手元の Node（dev.mjs）でも同じコードで動く。

const MAX_REPLY_BYTES = 300 * 1024;
const MAX_REPLIES = 30;
const B64U = /^[A-Za-z0-9_-]+$/;

function b64u(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hashToken(token) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return b64u(new Uint8Array(d));
}

function randomId() {
  return b64u(crypto.getRandomValues(new Uint8Array(16)));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i += 1) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function createHandler({ kv, allowedOrigins = [] }) {
  function cors(req) {
    const origin = req.headers.get('origin') || '';
    const ok = allowedOrigins.includes('*') || allowedOrigins.includes(origin);
    return ok ? {
      'access-control-allow-origin': origin || '*',
      'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
      'access-control-allow-headers': 'content-type, x-owner-token',
      'access-control-max-age': '86400',
      vary: 'origin',
    } : {};
  }

  function json(req, status, body) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...cors(req) },
    });
  }

  async function readJson(req, limit) {
    const text = await req.text();
    if (text.length > limit) throw new Error('too large');
    return JSON.parse(text);
  }

  async function loadReq(id) {
    if (!B64U.test(id) || id.length > 32) return null;
    const raw = await kv.get(`req:${id}`);
    return raw ? JSON.parse(raw) : null;
  }

  async function isOwner(req, rec) {
    const token = req.headers.get('x-owner-token') || '';
    if (!token) return false;
    return timingSafeEqual(await hashToken(token), rec.ownerHash);
  }

  async function listReplyKeys(id) {
    const keys = [];
    let cursor;
    do {
      const page = await kv.list({ prefix: `rep:${id}:`, cursor });
      keys.push(...page.keys.map((k) => k.name));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return keys.sort();
  }

  async function checkUrl(req, url) {
    let u;
    try { u = new URL(url); } catch { return json(req, 400, { error: 'bad url' }); }
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return json(req, 400, { error: 'bad url' });
    try {
      const res = await fetch(u.toString(), {
        method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(8000),
        headers: { 'user-agent': 'kosei-check-link-checker' },
      });
      try { await res.body?.cancel(); } catch { /* 本文は読まない */ }
      return json(req, 200, { ok: res.ok, status: res.status });
    } catch {
      return json(req, 200, { ok: false, status: 0 });
    }
  }

  return async function handle(req) {
    const url = new URL(req.url);
    const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (parts[0] !== 'api') return json(req, 404, { error: 'not found' });

    try {
      // URLの確認（URLだけを受け取る）
      if (parts[1] === 'check' && req.method === 'GET') return await checkUrl(req, url.searchParams.get('url') || '');

      // 依頼を作る：鍵のかけらと、持ち主確認用トークンのハッシュだけを預かる
      if (parts[1] === 'requests' && parts.length === 2 && req.method === 'POST') {
        const body = await readJson(req, 2000);
        const { k2, ownerHash } = body;
        const ttlDays = Math.min(30, Math.max(1, Number(body.ttlDays) || 7));
        if (!B64U.test(k2 || '') || k2.length !== 43 || !B64U.test(ownerHash || '') || ownerHash.length !== 43) {
          return json(req, 400, { error: 'bad request' });
        }
        const id = randomId();
        const expiresAt = Date.now() + ttlDays * 86400000;
        await kv.put(`req:${id}`, JSON.stringify({ k2, ownerHash, expiresAt }), { expirationTtl: ttlDays * 86400 });
        return json(req, 201, { id, expiresAt });
      }

      const id = parts[2];
      if (parts[1] !== 'requests' || !id) return json(req, 404, { error: 'not found' });
      const rec = await loadReq(id);
      if (!rec) return json(req, 404, { error: 'gone' });

      // 鍵のかけらを渡す（リンクの「#」側のかけらと合わせて初めて読める）
      if (parts[3] === 'key' && req.method === 'GET') return json(req, 200, { k2: rec.k2, expiresAt: rec.expiresAt });

      // 返信を預かる（暗号化済み）
      if (parts[3] === 'replies' && req.method === 'POST') {
        const body = await readJson(req, MAX_REPLY_BYTES + 100);
        if (!B64U.test(body.data || '')) return json(req, 400, { error: 'bad request' });
        const keys = await listReplyKeys(id);
        if (keys.length >= MAX_REPLIES) return json(req, 429, { error: 'too many replies' });
        const ttl = Math.max(60, Math.floor((rec.expiresAt - Date.now()) / 1000));
        const at = Date.now();
        await kv.put(`rep:${id}:${String(at).padStart(14, '0')}:${randomId().slice(0, 6)}`, JSON.stringify({ at, data: body.data }), { expirationTtl: ttl });
        return json(req, 201, { at });
      }

      // 返信を読む・依頼を消す：依頼した本人だけ
      if (parts[3] === 'replies' && req.method === 'GET') {
        if (!(await isOwner(req, rec))) return json(req, 403, { error: 'forbidden' });
        const keys = await listReplyKeys(id);
        const replies = [];
        for (const k of keys) {
          const raw = await kv.get(k);
          if (raw) replies.push(JSON.parse(raw));
        }
        return json(req, 200, { replies });
      }

      if (parts.length === 3 && req.method === 'DELETE') {
        if (!(await isOwner(req, rec))) return json(req, 403, { error: 'forbidden' });
        for (const k of await listReplyKeys(id)) await kv.delete(k);
        await kv.delete(`req:${id}`);
        return json(req, 200, { deleted: true });
      }

      return json(req, 404, { error: 'not found' });
    } catch {
      return json(req, 400, { error: 'bad request' });
    }
  };
}
