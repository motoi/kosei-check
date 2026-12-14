import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffChars, countChanges } from '../js/lib/diff.js';

const rebuild = (d, side) => d.filter((x) => x.type === 'eq' || x.type === side).map((x) => x.text).join('');

test('差分から元の文と新しい文を組み立て直せる', () => {
  for (const [a, b] of [['山田 太郎 様', '山田 太朗 様'], ['', 'abc'], ['abc', ''], ['あいうえお', 'あいXうえYお'], ['同じ', '同じ']]) {
    const d = diffChars(a, b);
    assert.equal(rebuild(d, 'del'), a);
    assert.equal(rebuild(d, 'ins'), b);
  }
});

test('直した箇所の数を数える', () => {
  assert.equal(countChanges('山田 太郎 様', '山田 太朗 様'), 1);
  assert.equal(countChanges('abc', 'abc'), 0);
  assert.equal(countChanges('1月15日（木）と見れる', '1月15日（金）と見られる'), 2);
});
