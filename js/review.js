import { openRequest, sendReply } from './lib/flow.js';
import { checkDates, findDateMentions } from './checks/dates.js';
import { checkJapanese } from './checks/japanese.js';
import { findNouns } from './checks/nouns.js';
import { paint, el, fmtDate } from './lib/highlight.js';
import { countChanges } from './lib/diff.js';

const $ = (id) => document.getElementById(id);
const ta = $('text');
let ctx = null; // { id, key, payload }
let verdict = '';

function showState(text) {
  $('state').textContent = text;
  $('state').hidden = false;
}

async function load(password = '') {
  try {
    const r = await openRequest(location.hash, password);
    if (r.needsPassword) { $('pw-form').hidden = false; return; }
    ctx = r;
    $('pw-form').hidden = true;
    render();
  } catch (e) {
    if (password) { $('pw-error').hidden = false; return; }
    if (e.status === 404) showState('このリンクは削除されたか、有効期限が切れています。依頼した人に確かめてください。');
    else if (e.status === 0) showState(`開けませんでした：${e.message}`);
    else showState('このリンクは開けませんでした。リンクが途中で切れていないか確かめてください。');
  }
}

function render() {
  const p = ctx.payload;
  $('main').hidden = false;
  document.title = `${p.title}｜確認する`;
  $('req-head').hidden = false;
  $('req-title').textContent = `確認のお願い：${p.title}`;
  $('req-meta').replaceChildren(
    p.deadline ? el('span', {}, 'いつまでに ', el('b', {}, p.deadline)) : '',
    el('span', {}, `このリンクは ${fmtDate(ctx.expiresAt)} まで開けます`));
  if (p.points) { $('points').hidden = false; $('points-body').textContent = p.points; }
  if (p.notes && p.notes.length) {
    $('notes').hidden = false;
    $('notes-body').replaceChildren(...p.notes.map((n) => el('div', {}, `「${n.text}」はわざとこのままにしています${n.reason ? `（${n.reason}）` : ''}`)));
  }
  ta.value = p.body;
  try { $('name').value = localStorage.getItem('kosei-name') || ''; } catch { /* なし */ }
  refresh();
  placePoints();
}

// 見てほしいポイント：横に並ぶ幅では右の列（本文の横）、縦に積む幅では本文の上に短くたたんで置く。
// 長いポイントが本文を下に押し出さないようにするため。
function placePoints() {
  const box = $('points');
  if (box.hidden) return;
  const side = document.querySelector('.col-side');
  const main = document.querySelector('.col-main');
  const wide = side.offsetTop === main.offsetTop;
  if (wide && box.parentElement !== side) side.prepend(box);
  if (!wide && box.parentElement !== main) main.prepend(box);
  box.classList.toggle('in-main', !wide);
  updateMore();
}

function updateMore() {
  const box = $('points');
  const body = $('points-body');
  const open = box.classList.contains('open');
  const over = body.scrollHeight > body.clientHeight + 2;
  $('points-more').hidden = !open && !over;
}

$('points-more').addEventListener('click', () => {
  const open = !$('points').classList.contains('open');
  $('points').classList.toggle('open', open);
  $('points-more').textContent = open ? 'たたむ' : '全部読む';
  $('points-more').setAttribute('aria-expanded', String(open));
  updateMore();
});
new ResizeObserver(() => placePoints()).observe($('main'));

function refresh() {
  const text = ta.value;
  const marks = [];
  [...checkDates(text), ...checkJapanese(text)].forEach((it, i) => marks.push({ start: it.start, end: it.end, cls: 'm-fix', num: String(i + 1) }));
  for (const n of [...findNouns(text), ...findDateMentions(text)]) marks.push({ start: n.start, end: n.end, cls: 'm-noun', tag: n.nounType });
  paint($('backdrop'), text, marks);
  $('backdrop').scrollTop = ta.scrollTop;
  const changes = countChanges(ctx.payload.body, text);
  $('edit-note').hidden = changes === 0;
  $('edit-note').textContent = `直した${changes}か所を含む`;
  $('reset').hidden = changes === 0;
  updateSend();
}

function updateSend() {
  const ok = $('name').value.trim() && verdict;
  $('send').disabled = !ok;
  $('send-note').textContent = ok ? '' : '名前と判定を入れると送信できます';
}

let timer;
ta.addEventListener('input', () => { $('backdrop').textContent = `${ta.value}\n `; clearTimeout(timer); timer = setTimeout(refresh, 250); });
ta.addEventListener('scroll', () => { $('backdrop').scrollTop = ta.scrollTop; });
$('name').addEventListener('input', updateSend);
$('reset').addEventListener('click', () => { if (confirm('直した所を消して、元の本文に戻しますか？')) { ta.value = ctx.payload.body; refresh(); } });

function pick(v) {
  verdict = v;
  $('v-ok').setAttribute('aria-pressed', String(v === 'ok'));
  $('v-back').setAttribute('aria-pressed', String(v === 'back'));
  updateSend();
}
$('v-ok').addEventListener('click', () => pick('ok'));
$('v-back').addEventListener('click', () => pick('back'));

$('eye').addEventListener('click', () => {
  const on = $('eye').getAttribute('aria-pressed') !== 'true';
  $('editor').classList.toggle('nomarks', !on);
  const label = on ? 'ハイライトと囲みを隠す' : 'ハイライトと囲みを表示';
  $('eye').setAttribute('aria-pressed', String(on));
  $('eye').setAttribute('aria-label', label);
  $('eye').title = label;
});

$('pw-form').addEventListener('submit', (e) => {
  e.preventDefault();
  $('pw-error').hidden = true;
  load($('pw').value.trim());
});

$('send').addEventListener('click', async () => {
  const btn = $('send');
  btn.disabled = true;
  btn.textContent = '送っています…';
  const name = $('name').value.trim();
  try { localStorage.setItem('kosei-name', name); } catch { /* なし */ }
  const edited = ta.value !== ctx.payload.body;
  const reply = { name, verdict, comment: $('comment').value.trim(), sentAt: Date.now() };
  if (edited) reply.body = ta.value;
  try {
    await sendReply(ctx.id, ctx.key, reply);
    $('sent').hidden = false;
    $('sent').textContent = `送信しました（${verdict === 'ok' ? 'OK' : '差し戻し'}${edited ? '・修正あり' : ''}）。依頼した人の一覧に届きます。直して送り直すこともできます。`;
    btn.textContent = '直して送り直す';
    btn.classList.remove('primary', 'large');
  } catch (e) {
    btn.textContent = '送信する';
    alert(`送れませんでした：${e.message}`);
  }
  btn.disabled = false;
});

if (!location.hash) showState('確認用リンクから開いてください。');
else load();
