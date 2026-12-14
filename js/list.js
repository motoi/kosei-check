import { api } from './lib/api.js';
import { fetchReplies, deleteRequest } from './lib/flow.js';
import { store } from './lib/store.js';
import { el, copyText, fmtDate } from './lib/highlight.js';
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
    el('div', { role: 'cell' }, el('b', {}, rec.title)),
    el('div', { role: 'cell' }, names.length ? `${names.join('・')}（${names.length}人）` : 'まだなし'),
    el('div', { role: 'cell' }, rec.deadline || '—'),
    el('div', { role: 'cell' }, el('span', { class: `badge ${st.cls}` }, st.label)));
  }));
}

// 修正版は「変わったところ」と「修正版の全文」を左右に並べる。全文はそのまま選んで自分でコピーできる
function renderRevised(before, after) {
  const diffBox = el('div', { class: 'diff' });
  for (const part of diffChars(before, after)) {
    if (part.type === 'del') diffBox.append(el('del', {}, part.text));
    else if (part.type === 'ins') diffBox.append(el('ins', {}, part.text));
    else diffBox.append(part.text);
  }
  const fullBox = el('div', { class: 'diff full', tabindex: '0', 'aria-label': '修正版の全文' }, after);
  return el('div', { class: 'revised' },
    el('div', { class: 'pane' }, el('div', { class: 'pane-h' }, '変わったところ（取り消し線が元、下線が直した文字）'), diffBox),
    el('div', { class: 'pane' }, el('div', { class: 'pane-h' }, '修正版の全文'), fullBox));
}

function renderDetail() {
  const rec = items.find((r) => r.id === selected);
  // 1件を選んだら一覧を隠して、詳細を画面いっぱいに出す
  document.querySelector('.cols').classList.toggle('detail-mode', !!rec);
  if (!rec) { $('detail').replaceChildren(); return; }
  const st = statusOf(rec);
  const rs = latestByName(rec.replies || []);
  const nodes = [
    el('button', { type: 'button', class: 'btn small ghost back', onclick: closeDetail }, '← 一覧に戻る'),
    el('div', { class: 'card-kind' }, '選んだ依頼'),
    el('div', { class: 'h' }, rec.title),
    el('div', { class: 'note' }, `${fmtDate(rec.createdAt)} に依頼 ・ リンクの期限 ${fmtDate(rec.expiresAt)}${rec.hasPassword ? ' ・ パスワードあり' : ''}`),
    el('div', {}, el('span', { class: `badge ${st.cls}` }, st.label)),
  ];
  if (rec.gone) nodes.push(el('p', { class: 'note' }, 'サーバー上の鍵がなくなったため、このリンクはもう開けません（期限切れか削除済み）。'));
  for (const r of rs) {
    const block = el('div', { class: 'reply' },
      el('div', { class: 'reply-head' }, `${r.name}さん`,
        el('span', { class: `badge ${r.verdict === 'ok' ? 'ok' : 'back'}` }, r.verdict === 'ok' ? (r.body ? 'OK（修正あり）' : 'OK') : '差し戻し'),
        el('time', {}, fmtDate(r.receivedAt || r.sentAt))));
    if (r.comment) block.append(el('div', {}, r.comment));
    if (r.body) {
      block.append(renderRevised(rec.body, r.body));
      block.append(el('div', { class: 'row' },
        el('button', { type: 'button', class: 'btn small', onclick: (e) => copyText(r.body, e.target) }, '修正版の本文をコピー'),
        el('button', { type: 'button', class: 'btn small ghost', onclick: () => recheck(r.body) }, '修正版をもう一度チェック')));
    }
    nodes.push(block);
  }
  if (!rs.length && !rec.gone) {
    nodes.push(el('div', { class: 'reply' }, el('div', { class: 'note' }, 'まだ返信はありません。確認用リンクをもう一度送るときは、下のボタンでコピーできます。'),
      el('button', { type: 'button', class: 'btn small', onclick: (e) => copyText(rec.link, e.target) }, '確認用リンクをコピー')));
  }
  const actions = el('div', { class: 'row' });
  actions.append(el('button', { type: 'button', class: 'btn', onclick: () => recheck(rec.body) }, '直して、もう一度チェック →'));
  actions.append(el('button', {
    type: 'button', class: 'btn', onclick: async () => { rec.done = !rec.done; await store.put(rec); render(); },
  }, rec.done ? '完了を取り消す' : '自分の判断で完了にする'));
  actions.append(el('button', { type: 'button', class: 'btn ghost', onclick: () => remove(rec) }, '削除（リンクも開けなくなる）'));
  nodes.push(actions);
  nodes.push(el('p', { class: 'note' }, '最後に「完了」にするのは依頼した本人です。削除すると、サーバーの鍵のかけらと返信も消え、確認用リンクは開けなくなります。'));
  $('detail').replaceChildren(...nodes);
}

function recheck(body) {
  sessionStorage.setItem('kosei-recheck', body);
  location.href = './';
}

async function remove(rec) {
  if (!confirm(`「${rec.title}」を削除しますか？確認用リンクも開けなくなります。`)) return;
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
