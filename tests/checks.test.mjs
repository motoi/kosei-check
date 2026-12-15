import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDates, findDateMentions } from '../js/checks/dates.js';
import { checkJapanese } from '../js/checks/japanese.js';
import { findNouns } from '../js/checks/nouns.js';
import { findUrls } from '../js/checks/urls.js';

const SAMPLE = `件名：【ご案内】年次報告会の日程について

山田 太郎 様

いつもお世話になっております。AK大学 企画課の佐藤です。
年次報告会を下記のとおり開催いたします。

日時：2027年1月15日（木）14:00〜16:00
場所：本館3階 大会議室
資料：https://example.ac.jp/report2026

当日の資料は事前に見れるようにしておきます。
ご不明な点がございましたら、鈴木までご連絡ください。`;

const TODAY = new Date(2026, 11, 14);

test('曜日のまちがいを見つけて直し方を出す', () => {
  const r = checkDates(SAMPLE, TODAY);
  assert.equal(r.length, 1);
  assert.match(r[0].message, /金曜日/);
  assert.equal(r[0].fix.replacement, '金');
  assert.equal(SAMPLE.slice(r[0].fix.start, r[0].fix.end), '木');
});

test('正しい曜日は何も出さない', () => {
  assert.equal(checkDates('2027年1月15日（金）', TODAY).length, 0);
  assert.equal(checkDates('1/15（金曜日）', TODAY).length, 0);
});

test('年がないときは今日以降の日付として見る', () => {
  const r = checkDates('1月15日（木）', TODAY);
  assert.match(r[0].message, /2027年として確認/);
});

test('ない日付と過去の日付と和暦', () => {
  assert.match(checkDates('2027年2月30日（火）', TODAY)[0].message, /ありません/);
  assert.match(checkDates('2025年1月15日（水）', TODAY)[0].message, /過去/);
  assert.match(checkDates('2027年（令和8年）', TODAY)[0].message, /令和9年/);
  assert.equal(checkDates('2027年（令和9年）', TODAY).length, 0);
});

test('月のない日付やかっこのない曜日も読む', () => {
  const text = 'サンフレさんは15火の13時まで。土曜日におくってる。金曜日のMTG。16(水)中に連絡';
  assert.equal(checkDates(text, TODAY).length, 0);
  const got = findDateMentions(text, TODAY).map((d) => d.text + d.note);
  assert.deepEqual(got, [
    '15火12月15日（火）として読みました',
    '土曜日日付がありません（次の土曜日は12月19日）',
    '金曜日日付がありません（次の金曜日は12月18日）',
    '16(水)12月16日（水）として読みました',
  ]);
});

test('雑な書き方でも曜日のずれは直し方を出す', () => {
  const r = checkDates('15木までに', TODAY);
  assert.match(r[0].message, /火曜日.*12月として確認/);
  assert.equal(r[0].fix.replacement, '火');
  assert.match(checkDates('1月15日 木曜', TODAY)[0].message, /金曜日/);
  assert.match(checkDates('3日(水)', TODAY)[0].message, /2027年1月/);
});

test('日付でないものは拾わない', () => {
  for (const t of ['12月に会議', '3日に', '15日金沢', '毎週火曜日', '第3土曜', '2024年度']) {
    assert.equal(checkDates(t, TODAY).length + findDateMentions(t, TODAY).length, 0, t);
  }
});

test('ら抜きを見つけ、仮定形は見逃す', () => {
  const r = checkJapanese(SAMPLE);
  assert.equal(r.length, 1);
  assert.match(r[0].message, /見られる/);
  assert.equal(checkJapanese('見れば分かります').length, 0);
});

test('補助動詞のひらがな・重ね言葉・全角英数字', () => {
  assert.match(checkJapanese('確認させて頂きます')[0].message, /いただき/);
  assert.match(checkJapanese('まず最初に')[0].message, /最初に/);
  assert.match(checkJapanese('ＡＢＣ１２３')[0].message, /ABC123/);
});

test('固有名詞を人名・組織・場所に分ける', () => {
  const got = findNouns(SAMPLE).map((n) => `${n.nounType}:${n.text}`);
  assert.deepEqual(got, ['人名:山田 太郎', '組織:AK大学', '組織:企画課', '人名:佐藤', '場所:本館3階 大会議室', '人名:鈴木']);
});

test('皆様やお客様は人名にしない', () => {
  assert.equal(findNouns('皆様、お客様、各位').length, 0);
});

test('URLの末尾の句読点を外す', () => {
  const u = findUrls('こちら https://example.ac.jp/a. と（https://example.ac.jp/b）');
  assert.deepEqual(u.map((x) => x.text), ['https://example.ac.jp/a', 'https://example.ac.jp/b']);
});

test('企業様・協力企業様などの一般的な語は人名にしない', () => {
  const got = findNouns('学生との雇用契約は、企業様と学生個人との間で締結いただきます。協力企業様、保護者様、教職員様、緒方様、山田 太郎様')
    .filter((n) => n.nounType === '人名').map((n) => n.text);
  assert.deepEqual(got, ['緒方', '山田 太郎']);
});
