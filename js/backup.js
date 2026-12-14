// 保存と復元：依頼一覧をファイルに書き出す・読み込む
import { store } from './lib/store.js';
import { el } from './lib/highlight.js';

const $ = (id) => document.getElementById(id);

async function showCount() {
  const n = (await store.all()).length;
  $('backup-state').textContent = `このブラウザの依頼一覧：${n}件`;
}

$('export').addEventListener('click', async () => {
  const items = await store.all();
  const blob = new Blob([JSON.stringify({ v: 1, exportedAt: Date.now(), items }, null, 1)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `kosei-check-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  $('backup-state').textContent = `${items.length}件を書き出しました。ダウンロードフォルダを見てください。`;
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
    $('backup-state').textContent = `${n}件を読み込みました。「依頼一覧」で確かめてください。`;
  } catch {
    $('backup-state').textContent = '読み込めませんでした。書き出したファイルを選んでください。';
  }
  e.target.value = '';
});

showCount();
