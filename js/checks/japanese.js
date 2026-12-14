// 日本語のルールチェック（辞書なし・ルールベース）。本文はこの関数の外に出ない。

// ら抜き言葉：語幹＋「れ」＋活用。「見れば」のような仮定形は正しいので対象外。
const RANUKI_STEMS = [
  '見', '来', '出', '寝', '着', '居', '似', '煮', '干',
  '食べ', '考え', '決め', '起き', '借り', '信じ', '答え', '覚え', '教え', '始め',
  '集め', '調べ', '伝え', '続け', '受け', '助け', '届け', '投げ', '逃げ', '変え',
  '比べ', '迎え', '止め', '辞め', '見せ', '降り', '浴び', '生き', '感じ', '閉じ',
];
const RANUKI = new RegExp(`(${RANUKI_STEMS.join('|')})れ(る|ない|なかった|ます|ません|ました|た|て|そう)`, 'g');

// 補助動詞・形式名詞はひらがなが一般的（公用文の書き方に合わせる）
const HIRAGANA_RULES = [
  { re: /([てで])頂(き|く|け|いた|いて|ける|けます|けません|きます|きたい)/g, from: '頂', to: 'いただ', why: '「〜ていただく」はひらがなが一般的です' },
  { re: /([てで])下さ(い|る|った|いませ)/g, from: '下さ', to: 'くださ', why: '「〜てください」はひらがなが一般的です' },
  { re: /([てで])欲し(い|く|かった)/g, from: '欲し', to: 'ほし', why: '「〜てほしい」はひらがなが一般的です' },
  { re: /([てで])頂戴/g, from: null, why: '「〜て頂戴」はくだけた表現です' },
  { re: /宜しく/g, from: '宜しく', to: 'よろしく', why: '「よろしく」はひらがなが一般的です' },
  { re: /([てで])致し(ます|ました|ません)/g, from: '致し', to: 'いたし', why: '補助動詞の「いたします」はひらがなが一般的です' },
  { re: /出来(る|ます|ません|ない|た|て|れば)/g, from: '出来', to: 'でき', why: '「できる」はひらがなが一般的です' },
];

// 重ね言葉
const REDUNDANT = [
  ['まず最初に', '最初に'], ['一番最初', '最初'], ['後で後悔', '後悔'], ['頭痛が痛い', '頭が痛い'],
  ['過半数を超える', '過半数に達する'], ['あらかじめ予約', '予約'], ['予め予約', '予約'],
  ['必ず必要', '必要'], ['今現在', '現在'], ['各ご家庭', '各家庭'], ['違和感を感じ', '違和感を覚え'],
  ['返事を返', '返事をし'], ['挙式を挙げ', '式を挙げ'], ['被害を被', '被害を受け'],
];

export function checkJapanese(text) {
  const issues = [];

  RANUKI.lastIndex = 0;
  let m;
  while ((m = RANUKI.exec(text))) {
    const stemEnd = m.index + m[1].length;
    issues.push({
      kind: 'ja', start: m.index, end: m.index + m[0].length, text: m[0],
      message: `「${m[0]}」はら抜き言葉です →「${m[1]}られ${m[2]}」`,
      fix: { start: stemEnd, end: stemEnd, replacement: 'ら', label: `「${m[1]}られ${m[2]}」に直す` },
    });
  }

  for (const rule of HIRAGANA_RULES) {
    rule.re.lastIndex = 0;
    while ((m = rule.re.exec(text))) {
      const pos = rule.from ? text.indexOf(rule.from, m.index) : -1;
      const issue = {
        kind: 'ja', start: m.index, end: m.index + m[0].length, text: m[0], message: rule.why,
      };
      if (pos >= 0) {
        const fixed = m[0].replace(rule.from, rule.to);
        issue.message = `${rule.why} →「${fixed}」`;
        issue.fix = { start: pos, end: pos + rule.from.length, replacement: rule.to, label: `「${fixed}」に直す` };
      }
      issues.push(issue);
    }
  }

  for (const [bad, good] of REDUNDANT) {
    let from = 0;
    let i;
    while ((i = text.indexOf(bad, from)) >= 0) {
      issues.push({
        kind: 'ja', start: i, end: i + bad.length, text: bad,
        message: `「${bad}」は意味が重なっています →「${good}」`,
        fix: { start: i, end: i + bad.length, replacement: good, label: `「${good}」に直す` },
      });
      from = i + bad.length;
    }
  }

  // 句読点の重複
  const dup = /([、。，．！？!?])\1+/g;
  while ((m = dup.exec(text))) {
    if (/[！？!?]/.test(m[1])) continue;
    issues.push({
      kind: 'ja', start: m.index, end: m.index + m[0].length, text: m[0],
      message: `「${m[1]}」が重なっています`,
      fix: { start: m.index, end: m.index + m[0].length, replacement: m[1], label: '1つにする' },
    });
  }

  // 同じ助詞の連続（「をを」「がが」）
  const particle = /(を|が)\1/g;
  while ((m = particle.exec(text))) {
    issues.push({
      kind: 'ja', start: m.index, end: m.index + 2, text: m[0],
      message: `「${m[0]}」と助詞が重なっています`,
      fix: { start: m.index, end: m.index + 2, replacement: m[1], label: '1つにする' },
    });
  }

  // 全角英数字
  const zenkaku = /[０-９Ａ-Ｚａ-ｚ]+/g;
  while ((m = zenkaku.exec(text))) {
    const half = m[0].replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    issues.push({
      kind: 'ja', start: m.index, end: m.index + m[0].length, text: m[0],
      message: `英数字が全角です →「${half}」`,
      fix: { start: m.index, end: m.index + m[0].length, replacement: half, label: '半角にする' },
    });
  }

  return issues;
}
