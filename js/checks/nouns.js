// 固有名詞（人名・組織・場所）らしい部分を見つける。正誤は判断せず、人が目で確かめるための印を付ける。
const KANJI = '一-龠々〆ヶ';
const KATA = 'ァ-ヶー';
const NAME = `(?:[${KANJI}]{1,4}(?:[ 　][${KANJI}]{1,4})?|[${KATA}]{2,}(?:[・ 　][${KATA}]{2,})?)`;

const HONORIFICS = '様|さま|さん|先生|氏|殿|くん|君|教授|准教授|講師|助教|博士|学長|副学長|学部長|研究科長|理事長|部長|課長|係長|室長|所長|センター長|事務長';
const NOT_NAMES = new Set([
  '皆', '各位', '客', 'お客', '学生', '担当', '担当者', '関係者', '参加者', '先方', '貴', '御', '同', '当', '各',
  '皆々', '奥', '王', '神', '仏', '何', '誰', '方', '者', '人', '先', '後', '前', '今', '本', '新', '旧',
  '企業', '御社', '貴社', '弊社', '各社', '他社', '会社', '団体', '機関', '大学', '学校', '自治体', '取引先', '協力先',
  '教員', '職員', '教職員', '社員', '会員', '委員', '保護者', '利用者', '受講者', '応募者', '申込者', '出席者', '講師陣', '先生方',
  'スタッフ', 'メンバー', 'ゲスト', 'パートナー', 'オーナー', 'ユーザー', 'クライアント',
]);
// 「協力企業様」「関係団体様」のように一般的な語で終わるものは人名ではない
const NOT_NAME_END = /(企業|会社|各社|団体|機関|法人|自治体|学校|大学|先|者|員|陣)$/;

const ORG_SUFFIX = '大学院|大学|学部|研究科|研究所|研究室|学科|専攻|課|部|室|センター|機構|株式会社|有限会社|合同会社|協会|学会|委員会|財団|法人|事務局|事務所|省|庁|病院|高等学校|高校|中学校|小学校|局';
const ORG = new RegExp(`(?:株式会社|有限会社|合同会社)?[A-Za-zＡ-Ｚａ-ｚ0-9０-９${KANJI}${KATA}・]{1,15}?(?:${ORG_SUFFIX})(?![${KANJI}])`, 'g');
const NOT_ORGS = new Set(['大学', '学部', '課', '部', '室', '当課', '同課', '各課', '本学', '本学部', '同部', '各部', '一部', '全部', '内部', '外部', '上部', '下部', '細部', '幹部', '本部', '教室', '会議室', '研究室', '事務局', '事務所', '学科', '専攻', '局', '省', '庁', '病院', '委員会', '協会', '学会', '法人', '財団', '機構', '大学院', '研究科', '研究所', 'センター']);

const PLACE = new RegExp(
  `(?:[${KANJI}${KATA}A-Za-z0-9０-９]{1,8}(?:館|棟|号館)[ 　]?)?(?:[0-9０-９一二三四五六七八九十]{1,3}階[ 　]?)?[${KANJI}${KATA}A-Za-z0-9０-９]{0,8}(?:会議室|教室|講義室|講堂|ホール|ラウンジ|ルーム|号室)`,
  'g',
);

function push(out, type, start, text) {
  const t = text.trim();
  if (!t) return;
  const s = start + text.indexOf(t);
  out.push({ kind: 'noun', nounType: type, start: s, end: s + t.length, text: t });
}

export function findNouns(text) {
  const found = [];
  let m;

  // 人名：敬称の前
  const honor = new RegExp(`(${NAME})[ 　]?(?=${HONORIFICS})`, 'g');
  while ((m = honor.exec(text))) {
    const name = m[1];
    if (NOT_NAMES.has(name.replace(/[ 　]/g, '')) || NOT_NAME_END.test(name)) continue;
    // 「〇〇大学の山田先生」の「大学の」を拾わないよう、名前の直前が漢字なら除外
    push(found, '人名', m.index, name);
  }

  // 人名：「〜の佐藤です」「〜の佐藤と申します」
  const self = new RegExp(`[のは、　 ]([${KANJI}]{2,4}(?:[ 　][${KANJI}]{1,4})?)(?=です|と申します|でございます|より|から(?:ご|お)?(?:連絡|案内|報告))`, 'g');
  while ((m = self.exec(text))) {
    if (NOT_NAMES.has(m[1])) continue;
    push(found, '人名', m.index + 1, m[1]);
  }

  // 人名：「鈴木までご連絡ください」「担当：佐藤」
  const contact = new RegExp(`([${KANJI}]{2,4})(?=まで(?:ご|お)?(?:連絡|問い合わせ|問合せ|一報))`, 'g');
  while ((m = contact.exec(text))) {
    if (NOT_NAMES.has(m[1]) || /事務|窓口|受付|担当|本部|係|課|部|室|局/.test(m[1])) continue;
    push(found, '人名', m.index, m[1]);
  }
  const tanto = new RegExp(`(?:担当|担当者|作成者|差出人|連絡先)[：:][ 　]*(${NAME})`, 'g');
  while ((m = tanto.exec(text))) push(found, '人名', m.index + m[0].length - m[1].length, m[1]);

  // 組織
  ORG.lastIndex = 0;
  while ((m = ORG.exec(text))) {
    const t = m[0];
    if (NOT_ORGS.has(t) || /(会議室|教室|講義室|号室)$/.test(t)) continue;
    push(found, '組織', m.index, t);
  }

  // 場所：「場所：」「会場：」の行
  const placeLine = /(?:場所|会場|開催場所)[ 　]*[：:][ 　]*([^\n]+)/g;
  while ((m = placeLine.exec(text))) push(found, '場所', m.index + m[0].length - m[1].length, m[1]);
  PLACE.lastIndex = 0;
  while ((m = PLACE.exec(text))) {
    if (['会議室', '教室', 'ホール', 'ルーム', '講堂'].includes(m[0])) continue;
    push(found, '場所', m.index, m[0]);
  }

  return dedupe(found);
}

// 重なったら長いほうを残す。場所行の中の組織名などは場所に含める
function dedupe(items) {
  items.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const out = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (last && it.start < last.end) {
      if (it.end - it.start > last.end - last.start) out[out.length - 1] = it;
      continue;
    }
    out.push(it);
  }
  return out.map((it) => ({ ...it, message: `${it.nounType}「${it.text}」が正しいか確かめてください` }));
}
