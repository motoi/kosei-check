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

// 「2027年1月15日（木）」「1月15日(木)」「1/15（木）」「2027/1/15（木曜日）」
const PATTERNS = [
  new RegExp(`(?:(${NUM}{4})年\\s*)?(${NUM}{1,2})月\\s*(${NUM}{1,2})日\\s*[（(]\\s*([日月火水木金土])(?:曜日?)?\\s*[）)]`, 'gd'),
  new RegExp(`(?:(${NUM}{4})[/／.])?(${NUM}{1,2})[/／](${NUM}{1,2})\\s*[（(]\\s*([日月火水木金土])(?:曜日?)?\\s*[）)]`, 'gd'),
];

// 「2027年（令和9年）」「令和9年（2027年）」
const ERA_PATTERNS = [
  new RegExp(`(${NUM}{4})年\\s*[（(]\\s*令和(${NUM}{1,2}|元)年\\s*[）)]`, 'gd'),
  new RegExp(`令和(${NUM}{1,2}|元)年\\s*[（(]\\s*(${NUM}{4})年\\s*[）)]`, 'gd'),
];

export function checkDates(text, today = new Date()) {
  const issues = [];
  const base = startOfDay(today);
  const seen = new Set();

  for (const re of PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      if (seen.has(m.index)) continue;
      seen.add(m.index);
      const hasYear = Boolean(m[1]);
      const month = Number(toHalf(m[2]));
      const day = Number(toHalf(m[3]));
      const wd = m[4];
      let year = hasYear ? Number(toHalf(m[1])) : base.getFullYear();

      if (!isValidDate(year, month, day)) {
        issues.push({
          kind: 'date', start: m.index, end: m.index + m[0].length, text: m[0],
          message: `${month}月${day}日という日付はありません`,
        });
        continue;
      }
      // 年が書かれていないときは、今日より前なら来年とみなす
      if (!hasYear && new Date(year, month - 1, day) < base) year += 1;

      const date = new Date(year, month - 1, day);
      const actual = WEEKDAYS[date.getDay()];
      const yearNote = hasYear ? '' : `（${year}年として確認）`;
      if (actual !== wd) {
        const [ws, we] = m.indices[4];
        issues.push({
          kind: 'date', start: m.index, end: m.index + m[0].length, text: m[0],
          message: `${year}年${month}月${day}日は${actual}曜日です（本文は${wd}曜日）${yearNote}`,
          fix: { start: ws, end: we, replacement: actual, label: `（${actual}）に直す` },
        });
      } else if (hasYear && date < base) {
        issues.push({
          kind: 'date', start: m.index, end: m.index + m[0].length, text: m[0],
          message: `${year}年${month}月${day}日は過去の日付です`,
        });
      }
    }
  }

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
