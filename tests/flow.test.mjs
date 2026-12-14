import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDev, memoryKv } from '../worker/dev.mjs';

const PORT = 18787;
globalThis.localStorage = { getItem: (k) => (k === 'kosei-api' ? `http://localhost:${PORT}` : null) };
const { createRequest, openRequest, sendReply, fetchReplies, deleteRequest } = await import('../js/lib/flow.js');

let server;
const kv = memoryKv();
before(async () => { server = await startDev(PORT, kv); });
after(() => server.close());

const payload = { title: '年次報告会', body: '山田 太郎 様\n本文', points: '宛名を見て', notes: [] };

test('依頼→開く→返信→本人だけが読める→削除で開けなくなる', async () => {
  const req = await createRequest({ payload });
  // サーバーには本文が置かれていない
  const stored = [...kv._map.values()].map((v) => v.value).join('');
  assert.ok(!stored.includes('山田') && !stored.includes('本文'));

  const opened = await openRequest(`#${req.fragment}`);
  assert.deepEqual(opened.payload, payload);

  await sendReply(opened.id, opened.key, { name: '高橋', verdict: 'ok', comment: '漢字ちがい', body: '山田 太朗 様\n本文' });
  await sendReply(opened.id, opened.key, { name: '田中', verdict: 'back', comment: '' });
  const rec = { id: req.id, key: req.key, ownerToken: req.ownerToken };
  const replies = await fetchReplies(rec);
  assert.deepEqual(replies.map((r) => r.name), ['高橋', '田中']);
  assert.ok(!JSON.stringify([...kv._map.values()]).includes('高橋'));

  await assert.rejects(fetchReplies({ ...rec, ownerToken: 'wrong' }), (e) => e.status === 403);

  await deleteRequest(rec);
  await assert.rejects(openRequest(`#${req.fragment}`), (e) => e.status === 404);
  assert.equal(kv._map.size, 0);
});

test('パスワード付きリンク', async () => {
  const req = await createRequest({ payload, password: 'K7m-Q2x-9Rf' });
  assert.deepEqual(await openRequest(`#${req.fragment}`), { needsPassword: true });
  await assert.rejects(openRequest(`#${req.fragment}`, 'wrong-pass'));
  assert.deepEqual((await openRequest(`#${req.fragment}`, 'K7m-Q2x-9Rf')).payload, payload);
});

test('鍵のかけらがないと読めない（リンクだけでは開けない）', async () => {
  const req = await createRequest({ payload });
  const id = req.fragment.split('.')[1];
  await kv.delete(`req:${id}`);
  await assert.rejects(openRequest(`#${req.fragment}`));
});
