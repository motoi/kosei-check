// 日付と曜日のチェック。本文はこの関数の外に出ない。
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
const NUM = '[0-9０-９]';

function toHalf(s) {
  return s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
}

function isValidDate(y, m, d) {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// 曜日の書き方：「（木）」「(木曜日)」「木曜」「木」。
// かっこも「曜」もない1文字は、月・日と紛れるので火〜土だけにし、後ろが漢字なら曜日とみなさない（「15日金沢」など）
const WD = `(?:[（(]\\s*([日月火水木金土])(?:曜日?)?\\s*[）)]|([日月火水木金土])曜日?|([火水木金土])(?![一-龠々]))`;

// 「2027年1月15日（木）」「1月15日木曜」「1/15（木）」「2027/1/15 木」
const PATTERNS = [
  new RegExp(`(?:(${NUM}{4})年\\s*)?(${NUM}{1,2})月\\s*(${NUM}{1,2})日\\s*${WD}`, 'gd'),
  new RegExp(`(?:(${NUM}{4})[/／.])?(?<![0-9０-９/／.])(${NUM}{1,2})[/／](${NUM}{1,2})\\s*${WD}`, 'gd'),
];

// 「2027年（令和9年）」「令和9年（2027年）」
const ERA_PATTERNS = [
  new RegExp(`(${NUM}{4})年\\s*[（(]\\s*令和(${NUM}{1,2}|元)年\\s*[）)]`, 'gd'),
  new RegExp(`令和(${NUM}{1,2}|元)年\\s*[（(]\\s*(${NUM}{4})年\\s*[）)]`, 'gd'),
];

// 月が書かれていない「15火」「15日（火）」「16(水)」
const DAY_ONLY = new RegExp(`(?<![0-9０-９/／.第毎])(${NUM}{1,2})(日)?\\s*${WD}`, 'gd');

// 日付のない「土曜日」「金曜」
const WEEKDAY_ONLY = /(?<!毎週)(?<!第[0-9０-９一二三四五])(?<![毎何同各])([日月火水木金土])曜日?/gd;

// 正規表現の結果から曜日の文字とその位置を取り出す
function weekdayOf(m, first) {
  for (let i = first; i < first + 3; i += 1) if (m[i]) return { wd: m[i], at: m.indices[i] };
  return null;
}

function overlaps(ranges, s, e) {
  return ranges.some(([a, b]) => s < b && e > a);
}

// 月が書かれていない日付は、今日以降でいちばん近い月の日として読む
function guessMonth(day, base) {
  let y = base.getFullYear();
  let mo = base.getMonth() + 1;
  if (day < base.getDate()) mo += 1;
  for (let i = 0; i < 12; i += 1) {
    if (mo > 12) { mo -= 12; y += 1; }
    if (isValidDate(y, mo, day)) return { year: y, month: mo };
    mo += 1;
  }
  return null;
}

function nextWeekday(wd, base) {
  const d = new Date(base);
  d.setDate(d.getDate() + ((WEEKDAYS.indexOf(wd) - d.getDay() + 7) % 7));
  return d;
}

function mismatch(m, year, month, day, w, note) {
  const actual = WEEKDAYS[new Date(year, month - 1, day).getDay()];
  if (actual === w.wd) return null;
  return {
    kind: 'date', start: m.index, end: m.index + m[0].length, text: m[0],
    message: `${year}年${month}月${day}日は${actual}曜日です（本文は${w.wd}曜日${note}）`,
    fix: { start: w.at[0], end: w.at[1], replacement: actual, label: `（${actual}）に直す` },
  };
}

// 本文の中の日付表記をまとめて読む。checkDates と findDateMentions が使う
function scanDates(text, today) {
  const base = startOfDay(today);
  const issues = [];
  const mentions = [];
  const taken = [];

  for (const re of PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const end = m.index + m[0].length;
      if (overlaps(taken, m.index, end)) continue;
      taken.push([m.index, end]);
      const hasYear = Boolean(m[1]);
      const month = Number(toHalf(m[2]));
      const day = Number(toHalf(m[3]));
      const w = weekdayOf(m, 4);
      let year = hasYear ? Number(toHalf(m[1])) : base.getFullYear();

      if (!isValidDate(year, month, day)) {
        issues.push({ kind: 'date', start: m.index, end, text: m[0], message: `${month}月${day}日という日付はありません` });
        continue;
      }
      // 年が書かれていないときは、今日より前なら来年とみなす
      if (!hasYear && new Date(year, month - 1, day) < base) year += 1;
      const bad = mismatch(m, year, month, day, w, hasYear ? '' : `。${year}年として確認`);
      if (bad) issues.push(bad);
      else if (hasYear && new Date(year, month - 1, day) < base) {
        issues.push({ kind: 'date', start: m.index, end, text: m[0], message: `${year}年${month}月${day}日は過去の日付です` });
      }
    }
  }

  DAY_ONLY.lastIndex = 0;
  let m;
  while ((m = DAY_ONLY.exec(text))) {
    const end = m.index + m[0].length;
    if (overlaps(taken, m.index, end)) continue;
    const day = Number(toHalf(m[1]));
    const w = weekdayOf(m, 3);
    if (day < 1 || day > 31) continue;
    taken.push([m.index, end]);
    const g = guessMonth(day, base);
    const note = `。月が書かれていないので${g.year}年${g.month}月として確認`;
    const bad = mismatch(m, g.year, g.month, day, w, note);
    if (bad) issues.push(bad);
    else {
      mentions.push({
        start: m.index, end, text: m[0],
        note: `${g.month}月${day}日（${w.wd}）として読みました`,
      });
    }
  }

  WEEKDAY_ONLY.lastIndex = 0;
  while ((m = WEEKDAY_ONLY.exec(text))) {
    const end = m.index + m[0].length;
    if (overlaps(taken, m.index, end)) continue;
    const d = nextWeekday(m[1], base);
    mentions.push({
      start: m.index, end, text: m[0],
      note: `日付がありません（次の${m[1]}曜日は${d.getMonth() + 1}月${d.getDate()}日）`,
    });
  }

  return { issues, mentions };
}

export function checkDates(text, today = new Date()) {
  const { issues } = scanDates(text, today);

  ERA_PATTERNS.forEach((re, i) => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const west = Number(toHalf(i === 0 ? m[1] : m[2]));
      const eraRaw = i === 0 ? m[2] : m[1];
      const era = eraRaw === '元' ? 1 : Number(toHalf(eraRaw));
      const expected = west - 2018;
      if (expected !== era) {
        issues.push({
          kind: 'date', start: m.index, end: m.index + m[0].length, text: m[0],
          message: `${west}年は令和${expected === 1 ? '元' : expected}年です（本文は令和${eraRaw}年）`,
        });
      }
    }
  });

  return issues;
}

// 正しく読めたが、月や日付が書かれていないので目で確かめてほしい日付表記
export function findDateMentions(text, today = new Date()) {
  return scanDates(text, today).mentions
    .sort((a, b) => a.start - b.start)
    .map((it) => ({ kind: 'noun', nounType: '日付', ...it, message: `「${it.text}」は${it.note}` }));
}
