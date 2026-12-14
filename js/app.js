import { checkDates, findDateMentions } from './checks/dates.js';
import { checkJapanese } from './checks/japanese.js';
import { findNouns } from './checks/nouns.js';
import { findUrls, probeUrl, urlWarnings } from './checks/urls.js';
import { api } from './lib/api.js';

// URLのステータスまで確かめる中継サーバーのアドレス（未設定なら簡易確認）
const CHECKER_URL = api.checkerUrl();

const $ = (id) => document.getElementById(id);
const ta = $('text');
const backdrop = $('backdrop');
const editor = $('editor');

const state = {
  kept: new Map(), // 署名 → 理由（「このままでよい」を選んだ指摘）
  nounsOk: new Set(), // 署名（目で確かめた固有名詞）
  urlStatus: new Map(), // URL → { state, message }
  marks: true,
  view: { issues: [], nouns: [], urls: [] },
};

// 同じ文字列が何度も出てくるときに区別するための署名
function sign(list) {
  const count = new Map();
  for (const it of list) {
    const key = `${it.kind}|${it.text}|${it.message || ''}`;
    const n = count.get(key) || 0;
    count.set(key, n + 1);
    it.sig = `${key}|${n}`;
  }
  return list;
}

function analyze() {
  const text = ta.value;
  const issues = sign([...checkDates(text), ...checkJapanese(text)].sort((a, b) => a.start - b.start));
  const nouns = sign([...findNouns(text), ...findDateMentions(text)].sort((a, b) => a.start - b.start));
  const urls = findUrls(text).map((u) => ({ ...u, kind: 'url', status: state.urlStatus.get(u.text), warn: urlWarnings(u) }));
  sign(urls);
  state.view = { issues, nouns, urls };
}

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function urlNeedsWork(u) {
  if (state.kept.has(u.sig)) return false;
  return !u.status || u.status.state === 'ng';
}

// 本文の裏にハイライトを描く
function paintBackdrop() {
  const text = ta.value;
  const marks = [];
  let n = 0;
  for (const it of state.view.issues) {
    if (state.kept.has(it.sig)) continue;
    n += 1;
    it.no = n;
    marks.push({ start: it.start, end: it.end, cls: 'm-fix', num: String(n) });
  }
  for (const u of state.view.urls) {
    if (u.status && u.status.state === 'ng' && !state.kept.has(u.sig)) {
      marks.push({ start: u.start, end: u.end, cls: 'm-fix', num: 'URL' });
    }
  }
  for (const nn of state.view.nouns) marks.push({ start: nn.start, end: nn.end, cls: 'm-noun', tag: nn.nounType });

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
  backdrop.scrollTop = ta.scrollTop;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

function select(it) {
  ta.focus();
  ta.setSelectionRange(it.start, it.end);
  // 選んだ所が見えるようにおおよその位置へスクロール
  const before = ta.value.slice(0, it.start).split('\n').length;
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 34;
  ta.scrollTop = Math.max(0, (before - 3) * lh);
}

function applyFix(fix) {
  ta.focus();
  ta.setSelectionRange(fix.start, fix.end);
  // execCommand を使うと Ctrl+Z / ⌘Z で元に戻せる
  const ok = document.execCommand && document.execCommand('insertText', false, fix.replacement);
  if (!ok) ta.setRangeText(fix.replacement, fix.start, fix.end, 'end');
  refresh();
}

function keptLine(it, label) {
  const reason = el('input', {
    class: 'reason', type: 'text', value: state.kept.get(it.sig) || '',
    placeholder: '理由（確認者に伝わります・任意）', 'aria-label': `${label}をこのままにする理由`,
    oninput: (e) => state.kept.set(it.sig, e.target.value),
  });
  return el('div', { class: 'card done' },
    el('div', { class: 'card-kind' }, label),
    el('div', { class: 'card-row' },
      el('span', {}, `✓ このままにしました：${it.text}`),
      el('button', { class: 'btn small ghost right', type: 'button', onclick: () => { state.kept.delete(it.sig); refresh(); } }, '元に戻す')),
    el('div', { class: 'card-row' }, reason));
}

const KIND_LABEL = { date: '日程', ja: '日本語', url: 'URL' };

function renderIssues() {
  const box = $('issues');
  box.replaceChildren();
  const { issues } = state.view;
  for (const it of issues) {
    if (state.kept.has(it.sig)) { box.append(keptLine(it, KIND_LABEL[it.kind])); continue; }
    const row = el('div', { class: 'card-row' });
    if (it.fix) row.append(el('button', { class: 'btn small fix', type: 'button', onclick: () => applyFix(it.fix) }, it.fix.label));
    row.append(el('button', { class: 'btn small ghost', type: 'button', onclick: () => { state.kept.set(it.sig, ''); refresh(); } }, 'このままでよい'));
    box.append(el('div', { class: 'card' },
      el('div', { class: 'card-kind' }, KIND_LABEL[it.kind]),
      el('button', { class: 'jump', type: 'button', onclick: () => select(it), title: '本文のこの場所を選ぶ' },
        el('b', {}, String(it.no)), el('span', { class: 'jump-text' }, it.message)),
      row));
  }
  if (!issues.length && ta.value.trim()) box.append(el('p', { class: 'empty' }, '日程と日本語の指摘はありません'));
}

function renderUrls() {
  const { urls } = state.view;
  $('url-card').hidden = urls.length === 0;
  const box = $('urls');
  box.replaceChildren();
  for (const u of urls) {
    const kept = state.kept.has(u.sig);
    const st = u.status;
    const stateText = kept ? `✓ このままにしました${state.kept.get(u.sig) ? `（${state.kept.get(u.sig)}）` : ''}` : st ? st.message : 'まだ確かめていません';
    const row = el('div', { class: 'url-row' },
      el('button', { class: 'jump url-text', type: 'button', onclick: () => select(u) }, u.text),
      el('div', { class: `url-state${st && st.state === 'ng' && !kept ? ' ng' : ''}` }, stateText));
    if (u.warn) row.append(el('div', { class: 'url-state' }, u.warn));
    if (st && st.state === 'ng' && !kept) {
      const reason = el('input', { class: 'reason', type: 'text', placeholder: '理由（例：公開前のため）', 'aria-label': 'このままにする理由' });
      row.append(el('div', { class: 'card-row' }, reason,
        el('button', { class: 'btn small ghost', type: 'button', onclick: () => { state.kept.set(u.sig, reason.value.trim()); refresh(); } }, 'このままでよい')));
    } else if (kept) {
      row.append(el('div', { class: 'card-row' },
        el('button', { class: 'btn small ghost', type: 'button', onclick: () => { state.kept.delete(u.sig); refresh(); } }, '元に戻す')));
    }
    box.append(row);
  }
}

function renderNouns() {
  const { nouns } = state.view;
  $('noun-card').hidden = nouns.length === 0;
  const box = $('nouns');
  box.replaceChildren();
  for (const nn of nouns) {
    const id = `n-${nn.sig.replace(/[^\w]/g, '_')}-${nn.start}`;
    const cb = el('input', { type: 'checkbox', id, checked: state.nounsOk.has(nn.sig) });
    cb.addEventListener('change', () => {
      if (cb.checked) state.nounsOk.add(nn.sig); else state.nounsOk.delete(nn.sig);
      renderSummary();
    });
    const label = nn.note ? `${nn.text} → ${nn.note}` : nn.text;
    box.append(el('label', { for: id }, cb, label, el('small', {}, nn.nounType)));
  }
  $('noun-count').textContent = `${nouns.filter((x) => state.nounsOk.has(x.sig)).length}/${nouns.length}`;
}

function renderSummary() {
  const { issues, nouns, urls } = state.view;
  const fixLeft = issues.filter((i) => !state.kept.has(i.sig)).length;
  const urlLeft = urls.filter(urlNeedsWork).length;
  const nounLeft = nouns.filter((x) => !state.nounsOk.has(x.sig)).length;
  const total = issues.length + urls.length + nouns.length;
  const left = fixLeft + urlLeft + nounLeft;
  $('noun-count').textContent = `${nouns.length - nounLeft}/${nouns.length}`;
  const hasText = ta.value.trim().length > 0;
  $('summary').classList.toggle('all-done', hasText && left === 0);
  if (!hasText) $('summary').textContent = '';
  else if (left === 0) $('summary').textContent = '✓ すべて片付きました';
  else {
    const parts = [];
    if (fixLeft) parts.push(`要修正 ${fixLeft}`);
    if (urlLeft) parts.push(`URL ${urlLeft}`);
    if (nounLeft) parts.push(`目で確認 ${nounLeft}`);
    $('summary').textContent = `${parts.join(' ・ ')} が残っています`;
  }
  $('bar').style.width = total ? `${Math.round(((total - left) / total) * 100)}%` : '0%';
  const ready = hasText && left === 0;
  $('request').disabled = !ready;
  $('request-note').textContent = !hasText ? '' : ready ? '' : `残り ${left} 件を片付けると依頼できます`;
}

function refresh() {
  analyze();
  paintBackdrop();
  renderIssues();
  renderUrls();
  renderNouns();
  renderSummary();
}

let timer;
ta.addEventListener('input', () => {
  paintBackdropQuick();
  clearTimeout(timer);
  timer = setTimeout(refresh, 250);
});
// 打っている間は位置がずれないよう、古い印を消して文字だけ合わせる
function paintBackdropQuick() {
  backdrop.textContent = `${ta.value}\n `;
}
ta.addEventListener('scroll', () => { backdrop.scrollTop = ta.scrollTop; });

$('clear').addEventListener('click', () => {
  if (ta.value && !window.confirm('本文を消しますか？')) return;
  ta.value = '';
  state.kept.clear();
  state.nounsOk.clear();
  state.urlStatus.clear();
  refresh();
  ta.focus();
});

$('eye').addEventListener('click', () => {
  state.marks = !state.marks;
  editor.classList.toggle('nomarks', !state.marks);
  const label = state.marks ? 'ハイライトと囲みを隠す' : 'ハイライトと囲みを表示';
  $('eye').setAttribute('aria-pressed', String(state.marks));
  $('eye').setAttribute('aria-label', label);
  $('eye').title = label;
});

for (const b of document.querySelectorAll('.sizes button')) {
  b.addEventListener('click', () => {
    document.documentElement.style.setProperty('--fs', `${b.dataset.size}px`);
    document.querySelectorAll('.sizes button').forEach((x) => x.classList.toggle('on', x === b));
    try { localStorage.setItem('kosei-fs', b.dataset.size); } catch { /* 保存できなくても動く */ }
  });
}
try {
  const fs = localStorage.getItem('kosei-fs');
  if (fs) document.querySelector(`.sizes button[data-size="${fs}"]`)?.click();
} catch { /* 何もしない */ }

$('probe').addEventListener('click', async () => {
  const btn = $('probe');
  btn.disabled = true;
  btn.textContent = '確かめています…';
  const targets = [...new Set(state.view.urls.map((u) => u.text))];
  await Promise.all(targets.map(async (url) => {
    state.urlStatus.set(url, await probeUrl(url, { checkerUrl: CHECKER_URL }));
  }));
  btn.disabled = false;
  btn.textContent = 'もう一度確かめる';
  refresh();
});

$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(ta.value);
    $('copy').textContent = 'コピーしました';
  } catch {
    ta.select();
    document.execCommand('copy');
    $('copy').textContent = 'コピーしました';
  }
  setTimeout(() => { $('copy').textContent = '本文をコピー'; }, 1500);
});

// 確認を依頼する：本文と「このままでよい」の理由だけを、このタブの中で次の画面へ渡す
$('request').addEventListener('click', () => {
  const notes = [...state.view.issues, ...state.view.urls]
    .filter((it) => state.kept.has(it.sig))
    .map((it) => ({ text: it.text, reason: state.kept.get(it.sig) || '' }));
  sessionStorage.setItem('kosei-draft', JSON.stringify({ body: ta.value, notes }));
  location.href = 'request.html';
});

// 依頼一覧の「もう一度チェック」から戻ってきたとき
const recheckBody = sessionStorage.getItem('kosei-recheck');
if (recheckBody) {
  sessionStorage.removeItem('kosei-recheck');
  ta.value = recheckBody;
}

refresh();
