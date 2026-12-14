// URLを見つけて、リンク先が開けるか確かめる。
// 本文は送らない。送るのは確かめたいURLだけ。
const URL_RE = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/g;

export function findUrls(text) {
  const out = [];
  let m;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text))) {
    let url = m[0];
    // 文末の句読点や閉じかっこは URL に含めない
    while (/[.,;:!?)\]'*]$/.test(url)) url = url.slice(0, -1);
    out.push({ start: m.index, end: m.index + url.length, text: url });
  }
  return out;
}

// checkerUrl を設定すると、URLだけを中継サーバーに渡して HTTP ステータスまで確かめる。
// 設定がないときは、ブラウザから直接つないで「つながるかどうか」だけを確かめる。
export async function probeUrl(url, { checkerUrl = '', timeoutMs = 8000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    if (checkerUrl) {
      const res = await fetch(`${checkerUrl}?url=${encodeURIComponent(url)}`, { signal: ctrl.signal });
      const data = await res.json();
      if (data.ok) return { state: 'ok', message: `開けました（${data.status}）` };
      if (data.status) return { state: 'ng', message: `リンク先が見つかりません（${data.status}）` };
      return { state: 'ng', message: 'リンク先につながりません' };
    }
    await fetch(url, { mode: 'no-cors', signal: ctrl.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    return { state: 'maybe', message: 'サーバーにはつながりました（ページがあるかは開いて確かめてください）' };
  } catch (e) {
    if (e.name === 'AbortError') return { state: 'ng', message: '時間内に応答がありません' };
    return { state: 'ng', message: 'リンク先につながりません' };
  } finally {
    clearTimeout(timer);
  }
}

export function urlWarnings(u) {
  if (u.text.startsWith('http://')) return '暗号化されていない http:// のURLです。https:// で開けるか確かめてください';
  return null;
}
