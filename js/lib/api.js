import { apiBase } from '../config.js';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function call(path, opts = {}) {
  const base = apiBase();
  if (!base) throw new ApiError(0, 'サーバーがまだ設定されていません');
  let res;
  try {
    res = await fetch(`${base.replace(/\/$/, '')}/api${path}`, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', ...opts });
  } catch {
    throw new ApiError(0, 'サーバーにつながりません');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error || `エラー（${res.status}）`);
  return body;
}

const jsonBody = (obj) => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(obj) });

export const api = {
  hasServer: () => Boolean(apiBase()),
  createRequest: (k2, ownerHash, ttlDays) => call('/requests', { method: 'POST', ...jsonBody({ k2, ownerHash, ttlDays }) }),
  getKey: (id) => call(`/requests/${encodeURIComponent(id)}/key`),
  postReply: (id, data) => call(`/requests/${encodeURIComponent(id)}/replies`, { method: 'POST', ...jsonBody({ data }) }),
  listReplies: (id, token) => call(`/requests/${encodeURIComponent(id)}/replies`, { headers: { 'x-owner-token': token } }),
  deleteRequest: (id, token) => call(`/requests/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'x-owner-token': token } }),
  checkerUrl: () => (apiBase() ? `${apiBase().replace(/\/$/, '')}/api/check` : ''),
};
