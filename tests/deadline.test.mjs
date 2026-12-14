import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlineOptions } from '../js/lib/deadline.js';

test('今日から2週間分の選択肢を作る', () => {
  const opts = deadlineOptions(new Date(2026, 11, 14, 21, 0));
  assert.equal(opts.length, 15);
  assert.deepEqual(opts[0], { value: '12月14日（月）', text: '12月14日（月） 今日' });
  assert.equal(opts[1].text, '12月15日（火） 明日');
  assert.equal(opts[3].text, '12月17日（木）');
  assert.equal(opts[14].value, '12月28日（月）');
});

test('月や年をまたいでも日付が正しい', () => {
  const opts = deadlineOptions(new Date(2026, 11, 25));
  assert.equal(opts[7].value, '1月1日（金）');
});
