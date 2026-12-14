import { api } from './lib/api.js';
import { fetchReplies, deleteRequest } from './lib/flow.js';
import { store } from './lib/store.js';
import { el, copyText, fmtDate, titleOf } from './lib/highlight.js';
import { diffChars } from './lib/diff.js';

const $ = (id) => document.getElementById(id);
let items = [];
let selected = null;
let filter = 'all';

// 同じ人が送り直したときは最新だけを使う
function latestByName(replies) {
  const m = new Map();
  for (const r of replies) {
    const prev = m.get(r.name);
    if (!prev || (r.receivedAt || 0) >= (prev.receivedAt || 0)) m.set(r.name, r);
  }
  return [...m.values()].sort((a, b) => (a.receivedAt || 0) - (b.receivedAt || 0));
}

function statusOf(rec) {
  if (rec.done) return { key: 'done', label: '完了', cls: 'done' };
  const rs = latestByName(rec.replies || []);
  if (rec.gone) return { key: 'expired', label: '期限切れ', cls: 'expired' };
  if (!rs.length) return { key: 'wait', label: '確認待ち', cls: 'wait' };
  if (rs.some((r) => r.verdict === 'back')) return { key: 'back', label: '差し戻しあり', cls: 'back' };
  if (rs.some((r) => r.body)) return { key: 'ok', label: 'OK（修正あり）', cls: 'ok' };
  return { key: 'ok', label: 'OK', cls: 'ok' };
}

const FILTERS = [['all', 'すべて'], ['wait', '確認待ち'], ['back', '差し戻しあり'], ['ok', 'OK'], ['done', '完了']];

function renderFilters() {
  const count = (k) => (k === 'all' ? items.length : items.filter((r) => statusOf(r).key === k).length);
  $('filters').replaceChildren(...FILTERS.map(([k, label]) => el('button', {
    type: 'button', 'aria-pressed': String(filter === k), onclick: () => { filter = k; render(); },
  }, `${label} ${count(k)}`)));
}

// 前に保存した依頼も同じ長さで見せるため、件名は本文からその場で作る
const shortTitle = (rec) => (rec.body ? titleOf(rec.body) : rec.title);

function renderRows() {
  const list = items.filter((r) => filter === 'all' || statusOf(r).key === filter)
    .sort((a, b) => b.createdAt - a.createdAt);
  $('empty').hidden = items.length > 0;
  $('rows').replaceChildren(...list.map((rec) => {
    const st = statusOf(rec);
    const names = latestByName(rec.replies || []).map((r) => r.name);
    return el('button', {
      type: 'button', class: 'trow item', role: 'row', 'aria-current': String(selected === rec.id),
      onclick: () => { location.hash = `r=${rec.id}`; },
    },
    el('div', { role: 'cell' }, el('b', {}, shortTitle(rec))),
    el('div', { role: 'cell', class: 'date' }, fmtDate(rec.createdAt)),
    el('div', { role: 'cell' }, names.length ? `${names.join('・')}（${names.length}人）` : 'まだなし'),
    el('div', { role: 'cell' }, rec.deadline || '—'),
    el('div', { role: 'cell' }, el('span', { class: `badge ${st.cls}` }, st.label)));
  }));
}

// 文字ごとの差分は細切れで読みにくいので、変更のあいだに挟まった1〜2文字の一致は変更にまとめる
// 例：「なければだめという」→「ないとだめって」を、ひとかたまりの置き換えとして見せる
function tidyDiff(parts) {
  const out = [];
  let del = '';
  let ins = '';
  const flush = () => {
    if (del) out.push({ type: 'del', text: del });
    if (ins) out.push({ type: 'ins', text: ins });
    del = ''; ins = '';
  };
  parts.forEach((p, i) => {
    if (p.type === 'del') del += p.text;
    else if (p.type === 'ins') ins += p.text;
    else {
      const between = (del || ins) && i < parts.length - 1 && [...p.text].length <= 2 && !p.text.includes('\n');
      if (between) { del += p.text; ins += p.text; } else { flush(); out.push(p); }
    }
  });
  flush();
  return out;
}

// 修正前と修正後を左右に並べ、変わった文字に印をつける（左：消した文字に取り消し線、右：直した文字に黄色）
function renderCompare(before, after) {
  const norm = (t) => t.replace(/\r\n?/g, '\n');
  const left = el('div', { class: 'cmp-text before' });
  const right = el('div', { class: 'cmp-text after', tabindex: '0', 'aria-label': '修正後の本文' });
  let changes = 0;
  for (const part of tidyDiff(diffChars(norm(before), norm(after)))) {
    if (part.type === 'del') { left.append(el('del', { title: '消した文字' }, part.text)); changes += 1; }
    else if (part.type === 'ins') { right.append(el('mark', { class: 'ins', title: '直した文字' }, part.text)); changes += 1; }
    else { left.append(part.text); right.append(part.text); }
  }
  return { node: el('div', { class: 'cmp' },
    el('div', { class: 'cmp-col' }, el('div', { class: 'cmp-h' }, '修正前（元の本文）'), left),
    el('div', { class: 'cmp-col' }, el('div', { class: 'cmp-h' }, '修正後（校正者が直した本文）'), right)), changes };
}

function renderReply(rec, r) {
  const ok = r.verdict === 'ok';
  const label = ok ? (r.body ? 'OK（修正あり）' : 'OK') : '差し戻し';
  const card = el('section', { class: 'reply-card', 'aria-label': `${r.name}さんの返信` },
    el('header', { class: 'reply-head' },
      el('span', { class: 'who' }, `${r.name}さん`),
      el('span', { class: `badge ${ok ? 'ok' : 'back'}` }, label),
      el('time', {}, fmtDate(r.receivedAt || r.sentAt))));
  if (r.comment) {
    card.append(el('div', { class: 'block' },
      el('h3', { class: 'block-h' }, 'コメント'),
      el('blockquote', { class: 'comment' }, r.comment)));
  }
  if (r.body) {
    const { node } = renderCompare(rec.body, r.body);
    card.append(el('div', { class: 'block' },
      el('div', { class: 'block-row' },
        el('h3', { class: 'block-h' }, '本文の修正'),
        el('span', { class: 'legend' },
          el('del', {}, '消した文字'), el('mark', { class: 'ins' }, '直した文字'))),
      node,
      el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn primary', onclick: (e) => copyText(r.body, e.target) }, '修正後の本文をコピー'))));
  }
  return card;
}

function renderDetail() {
  const rec = items.find((r) => r.id === selected);
  // 1件を選んだら一覧を隠して、詳細を画面いっぱいに出す
  document.querySelector('.cols').classList.toggle('detail-mode', !!rec);
  if (!rec) { $('detail').replaceChildren(); return; }
  const st = statusOf(rec);
  const rs = latestByName(rec.replies || []);
  const revised = [...rs].reverse().find((r) => r.body);
  const nodes = [
    el('button', { type: 'button', class: 'btn small ghost back', onclick: closeDetail }, '← 一覧に戻る'),
    el('header', { class: 'detail-head' },
      el('h2', { class: 'detail-title' }, shortTitle(rec)),
      el('div', { class: 'detail-meta' },
        el('span', { class: `badge ${st.cls}` }, st.label),
        el('span', {}, `${fmtDate(rec.createdAt)} に依頼`),
        el('span', {}, `リンクの期限 ${fmtDate(rec.expiresAt)}`),
        rec.hasPassword ? el('span', {}, 'パスワードあり') : null)),
  ];
  if (rec.gone) nodes.push(el('p', { class: 'note' }, 'サーバー上の鍵がなくなったため、このリンクはもう開けません（期限切れか削除済み）。'));

  const replies = el('div', { class: 'replies' }, el('h2', { class: 'section-h' }, `校正者からの返信（${rs.length}件）`));
  for (const r of rs) replies.append(renderReply(rec, r));
  if (!rs.length && !rec.gone) {
    replies.append(el('div', { class: 'reply-card' }, el('p', { class: 'note' }, 'まだ返信はありません。確認用リンクをもう一度送るときは、下のボタンでコピーできます。'),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'btn', onclick: (e) => copyText(rec.link, e.target) }, '確認用リンクをコピー'))));
  }
  nodes.push(replies);

  nodes.push(el('section', { class: 'next-step', 'aria-label': 'この依頼をどうするか' },
    el('h2', { class: 'section-h' }, 'この依頼をどうするか'),
    el('div', { class: 'row' },
      el('button', {
        type: 'button', class: rec.done ? 'btn' : 'btn primary', onclick: async () => { rec.done = !rec.done; await store.put(rec); render(); },
      }, rec.done ? '完了を取り消す' : '完了にする'),
      // もう一度チェックは1つだけ。修正後の本文があればそれを、なければ元の本文をセルフチェックに戻す
      el('button', { type: 'button', class: 'btn', onclick: () => recheck(revised ? revised.body : rec.body) },
        revised ? '修正後の本文で、もう一度チェック →' : '直して、もう一度チェック →')),
    el('p', { class: 'note' }, '「完了」にするのは依頼した本人です。'),
    el('div', { class: 'danger-zone' },
      el('button', { type: 'button', class: 'link-danger', onclick: () => remove(rec) }, 'この依頼を削除する'),
      el('span', { class: 'note' }, '削除すると返信も消え、確認用リンクは開けなくなります。'))));
  $('detail').replaceChildren(...nodes);
}

function recheck(body) {
  sessionStorage.setItem('kosei-recheck', body);
  location.href = './';
}

async function remove(rec) {
  if (!confirm(`「${shortTitle(rec)}」を削除しますか？確認用リンクも開けなくなります。`)) return;
  try {
    if (!rec.gone) await deleteRequest(rec);
  } catch (e) {
    if (e.status !== 404 && !confirm(`サーバーで消せませんでした（${e.message}）。この一覧からだけ消しますか？`)) return;
  }
  await store.remove(rec.id);
  if (selected === rec.id) closeDetail();
  await reloadLocal();
}

function closeDetail() {
  if (location.hash) history.pushState(null, '', location.pathname + location.search);
  selected = null;
  render();
}

function readHash() {
  const m = location.hash.match(/^#r=(.+)$/);
  selected = m ? decodeURIComponent(m[1]) : null;
}
window.addEventListener('hashchange', () => { readHash(); render(); window.scrollTo(0, 0); });
window.addEventListener('popstate', () => { readHash(); render(); });
readHash();

function render() {
  renderFilters();
  renderRows();
  renderDetail();
}

async function reloadLocal() {
  items = await store.all();
  render();
}

let syncing = false;
async function sync() {
  if (syncing || !api.hasServer()) return;
  syncing = true;
  try {
    for (const rec of items) {
      if (rec.gone || rec.done) continue;
      try {
        rec.replies = await fetchReplies(rec);
        await store.put(rec);
      } catch (e) {
        if (e.status === 404) { rec.gone = true; await store.put(rec); }
      }
    }
    $('updated').textContent = `校正者の返信は自動でここに届きます ・ 最終更新 ${fmtDate(Date.now()).split('）')[1]}`;
  } finally {
    syncing = false;
    render();
  }
}

$('reload').addEventListener('click', sync);
$('export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify({ v: 1, exportedAt: Date.now(), items }, null, 1)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `kosei-check-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$('import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    let n = 0;
    for (const rec of data.items || []) {
      if (rec && rec.id && rec.key && rec.ownerToken) { await store.put(rec); n += 1; }
    }
    alert(`${n}件を読み込みました`);
    await reloadLocal();
    sync();
  } catch {
    alert('読み込めませんでした。書き出したファイルを選んでください。');
  }
  e.target.value = '';
});

if (!api.hasServer()) $('no-server').hidden = false;
await reloadLocal();
sync();
setInterval(sync, 60000);
window.addEventListener('focus', sync);
