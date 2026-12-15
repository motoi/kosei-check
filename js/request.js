import { api } from './lib/api.js';
import { createRequest, deleteRequest } from './lib/flow.js';
import { makePassword } from './lib/crypto.js';
import { store } from './lib/store.js';
import { copyText, titleOf } from './lib/highlight.js';
import { deadlineOptions } from './lib/deadline.js';

const $ = (id) => document.getElementById(id);
let draft = null;
try { draft = JSON.parse(sessionStorage.getItem('kosei-draft') || 'null'); } catch { draft = null; }

if (!draft || !draft.body) {
  $('no-draft').hidden = false;
} else if (!api.hasServer()) {
  $('no-server').hidden = false;
} else {
  $('form-area').hidden = false;
  $('preview').textContent = draft.body;
}

// いつまでに：既定は今日。直近2週間から選ぶ
for (const o of deadlineOptions()) $('deadline').append(new Option(o.text, o.value));
$('deadline').append(new Option('指定しない', ''));

let password = '';
let made = null;

function setPw(on) {
  password = on ? makePassword() : '';
  $('pw').textContent = password;
  $('pw-on').hidden = !on;
  $('pw-off').hidden = on;
  if (made) invalidate();
}
$('use-pw').addEventListener('change', (e) => setPw(e.target.checked));
$('new-pw').addEventListener('click', () => setPw(true));
$('copy-pw').addEventListener('click', (e) => copyText(password, e.target));

// 設定を変えたら、作ったリンクは使わずに作り直してもらう
function invalidate() {
  if (made) {
    const old = made;
    deleteRequest({ id: old.id, ownerToken: old.ownerToken }).catch(() => {});
    store.remove(old.id).catch(() => {});
  }
  made = null;
  $('result').hidden = true;
  $('make').hidden = false;
  $('make').textContent = '確認用リンクを作る';
  $('make').disabled = false;
}
for (const id of ['deadline', 'points', 'ttl']) $(id).addEventListener('input', () => { if (made) invalidate(); });

function message(link) {
  const lines = [`「${titleOf(draft.body)}」の確認をお願いします。`];
  const deadline = $('deadline').value.trim();
  if (deadline) lines.push(`期限：${deadline}`);
  const points = $('points').value.trim();
  if (points) lines.push(`見てほしいところ：\n${points}`);
  if (password) lines.push('パスワードは別にお伝えします。');
  lines.push(link);
  return lines.join('\n');
}

$('make').addEventListener('click', async () => {
  const btn = $('make');
  btn.disabled = true;
  btn.textContent = '作っています…';
  try {
    const payload = {
      v: 1,
      title: titleOf(draft.body),
      body: draft.body,
      points: $('points').value.trim(),
      deadline: $('deadline').value.trim(),
      notes: draft.notes || [],
      createdAt: Date.now(),
    };
    const ttlDays = Number($('ttl').value);
    const r = await createRequest({ payload, ttlDays, password });
    const link = `${new URL('review.html', location.href).href}#${r.fragment}`;
    await store.put({
      id: r.id, key: r.key, ownerToken: r.ownerToken, expiresAt: r.expiresAt,
      title: payload.title, body: payload.body, points: payload.points, deadline: payload.deadline,
      createdAt: payload.createdAt, link, hasPassword: Boolean(password), replies: [], done: false, gone: false,
    });
    made = r;
    $('msg').textContent = message(link);
    $('result').hidden = false;
    btn.hidden = true;
    $('copy-msg').focus();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = '確認用リンクを作る';
    alert(`リンクを作れませんでした：${e.message}`);
  }
});

$('copy-msg').addEventListener('click', (e) => copyText($('msg').textContent, e.target));
