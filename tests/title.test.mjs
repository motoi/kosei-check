import test from 'node:test';
import assert from 'node:assert/strict';
import { titleOf } from '../js/lib/highlight.js';

test('件名の行があればそれを使う', () => {
  assert.equal(titleOf('件名：年末の打ち合わせ\n\n山田様'), '年末の打ち合わせ');
});

test('宛名・あいさつ・名乗りの行は飛ばす', () => {
  assert.equal(titleOf('山田様\n\nお世話になっております。\n佐藤です。\n12月22日の忘年会のご案内です。'), '12月22日の忘年会のご案内です。');
  assert.equal(titleOf('株式会社サンプル 営業部各位\nお疲れ様です。\n資料を共有します'), '資料を共有します');
});

test('全部あいさつなら最初の行、長ければ20字で切る', () => {
  assert.equal(titleOf('山田様'), '山田様');
  assert.equal(titleOf('あいうえおかきくけこさしすせそたちつてとなにぬ'), 'あいうえおかきくけこさしすせそたちつてと…');
});
