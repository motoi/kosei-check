// 依頼を作る・開く・返信するの組み立て。画面とは切り離してテストできるようにしている。
import { api } from './api.js';
import { b64u, unb64u, randomBytes, xor, sha256, sealJson, openJson, wrapWithPassword, unwrapWithPassword, buildFragment, parseFragment } from './crypto.js';

export async function createRequest({ payload, ttlDays = 7, password = '' }) {
  const key = randomBytes(32);
  const part1 = randomBytes(32);
  const part2 = xor(key, part1);
  const ownerToken = b64u(randomBytes(32));
  const ownerHash = b64u(await sha256(new TextEncoder().encode(ownerToken)));
  const { id, expiresAt } = await api.createRequest(b64u(part2), ownerHash, ttlDays);
  const sealed = await sealJson(key, payload);
  const wrapped = password ? await wrapWithPassword(part1, password) : '';
  const fragment = buildFragment({ id, part: part1, wrapped, sealed });
  return { id, expiresAt, key: b64u(key), ownerToken, fragment };
}

export async function openRequest(hash, password = '') {
  const f = parseFragment(hash);
  if (!f) throw new Error('リンクの形が正しくありません');
  if (f.needsPassword && !password) return { needsPassword: true };
  const part1 = f.needsPassword ? await unwrapWithPassword(f.keyPart, password) : unb64u(f.keyPart);
  const { k2, expiresAt } = await api.getKey(f.id);
  const key = xor(part1, unb64u(k2));
  const payload = await openJson(key, f.sealed);
  return { id: f.id, key, payload, expiresAt };
}

export async function sendReply(id, key, reply) {
  const sealed = await sealJson(key, reply);
  return api.postReply(id, b64u(sealed));
}

export async function fetchReplies(rec) {
  const { replies } = await api.listReplies(rec.id, rec.ownerToken);
  const key = unb64u(rec.key);
  const out = [];
  for (const r of replies) {
    try { out.push({ ...(await openJson(key, unb64u(r.data))), receivedAt: r.at }); } catch { /* 読めないものは飛ばす */ }
  }
  return out;
}

export function deleteRequest(rec) {
  return api.deleteRequest(rec.id, rec.ownerToken);
}
