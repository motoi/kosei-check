// 本文の裏側にハイライトを描く（セルフチェックと同じ見た目）
export function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// marks: [{ start, end, cls, num?, tag? }]
export function paint(backdrop, text, marks) {
  const cuts = new Set([0, text.length]);
  for (const m of marks) { cuts.add(m.start); cuts.add(m.end); }
  const points = [...cuts].sort((a, b) => a - b);
  let html = '';
  for (let i = 0; i < points.length - 1; i += 1) {
    const s = points[i];
    const e = points[i + 1];
    const seg = escapeHtml(text.slice(s, e));
    const on = marks.filter((m) => m.start <= s && m.end >= e && m.start < m.end);
    if (!on.length) { html += seg; continue; }
    const cls = [...new Set(on.map((m) => m.cls))];
    let attrs = '';
    const numMark = on.find((m) => m.num && m.start === s);
    const tagMark = on.find((m) => m.tag && m.end === e);
    if (numMark) { cls.push('has-num'); attrs += ` data-num="${escapeHtml(numMark.num)}"`; }
    if (tagMark) { cls.push('has-tag'); attrs += ` data-tag="${escapeHtml(tagMark.tag)}"`; }
    html += `<span class="${cls.join(' ')}"${attrs}>${seg}</span>`;
  }
  backdrop.innerHTML = `${html}\n `;
}

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children) if (c != null && c !== false) node.append(c);
  return node;
}

export async function copyText(text, button, done = 'コピーしました') {
  const label = button.textContent;
  try { await navigator.clipboard.writeText(text); } catch {
    const t = el('textarea', {}, text);
    document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  button.textContent = done;
  setTimeout(() => { button.textContent = label; }, 1500);
}

// 宛名・あいさつ・名乗りの行は件名に向かないので飛ばす
const NOT_TITLE = [
  /(様|さま|さん|殿|御中|各位|先生)[、。,.]?$/,
  /^(いつも|大変|たいへん)?(お世話|おせわ)に?なっております/,
  /^お疲れ(様|さま)です/,
  /^(こんにちは|こんばんは|おはようございます)/,
  /^\S{1,12}(です|と申します)[。.]?$/,
];
const isGreeting = (l) => NOT_TITLE.some((re) => re.test(l));

// 件名は手で入れず、本文から自動で作る（「件名：」の行があればそれ、なければ宛名・あいさつを飛ばした最初の行）。長いと一覧が読みにくいので20字まで
export function titleOf(body, max = 20) {
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
  const subject = lines.find((l) => /^件名[：:]/.test(l));
  const t = subject ? subject.replace(/^件名[：:]\s*/, '')
    : lines.find((l) => !isGreeting(l)) || lines[0] || '（件名なし）';
  const chars = [...t];
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : t;
}

export function fmtDate(ms) {
  const d = new Date(ms);
  const w = '日月火水木金土'[d.getDay()];
  return `${d.getMonth() + 1}/${d.getDate()}（${w}）${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
