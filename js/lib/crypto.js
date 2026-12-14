// 暗号化まわり。鍵は2つに分け、片方はリンクの「#」以降、片方はサーバーに置く。
// 両方そろわないと本文も返信も読めない。サーバーの鍵のかけらを消すとリンクは開けなくなる。
const te = new TextEncoder();
const td = new TextDecoder();

export function b64u(bytes) {
  let s = '';
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 0x8000) s += String.fromCharCode(...arr.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64u(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}

export function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

export function xor(a, b) {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i += 1) out[i] = a[i] ^ b[i];
  return out;
}

export async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

async function pipe(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

async function aesKey(raw) {
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// JSON を圧縮して AES-GCM で暗号化する。戻り値は iv + 暗号文
export async function sealJson(rawKey, obj) {
  const packed = await pipe(te.encode(JSON.stringify(obj)), new CompressionStream('deflate-raw'));
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(rawKey), packed));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return out;
}

export async function openJson(rawKey, sealed) {
  const iv = sealed.slice(0, 12);
  const ct = sealed.slice(12);
  const packed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await aesKey(rawKey), ct));
  return JSON.parse(td.decode(await pipe(packed, new DecompressionStream('deflate-raw'))));
}

// パスワードから鍵を作る（リンクの鍵のかけらをさらに包む）
async function passwordKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 310000 }, base, 256);
  return new Uint8Array(bits);
}

export async function wrapWithPassword(part, password) {
  const salt = randomBytes(16);
  const k = await passwordKey(password, salt);
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(k), part));
  return `${b64u(salt)}~${b64u(iv)}~${b64u(ct)}`;
}

export async function unwrapWithPassword(wrapped, password) {
  const [salt, iv, ct] = wrapped.split('~').map(unb64u);
  const k = await passwordKey(password, salt);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await aesKey(k), ct));
}

// 人に伝えやすいランダムなパスワード（紛らわしい文字は使わない）
export function makePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const r = randomBytes(9);
  const s = [...r].map((x) => chars[x % chars.length]).join('');
  return `${s.slice(0, 3)}-${s.slice(3, 6)}-${s.slice(6, 9)}`;
}

// 確認用リンクの「#」以降：v1.<id>.<p|w>.<鍵のかけら>.<暗号化した依頼>
export function buildFragment({ id, part, wrapped, sealed }) {
  return `v1.${id}.${wrapped ? `w.${wrapped}` : `p.${b64u(part)}`}.${b64u(sealed)}`;
}

export function parseFragment(hash) {
  const h = hash.replace(/^#/, '');
  const [v, id, mode, keyPart, sealed] = h.split('.');
  if (v !== 'v1' || !id || !keyPart || !sealed || !['p', 'w'].includes(mode)) return null;
  return { id, needsPassword: mode === 'w', keyPart, sealed: unb64u(sealed) };
}
