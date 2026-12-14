// 「いつまでに」の選択肢：今日から2週間分（今日を含めて15日）
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

export function deadlineLabel(d) {
  return `${d.getMonth() + 1}月${d.getDate()}日（${WEEK[d.getDay()]}）`;
}

export function deadlineOptions(now = new Date(), days = 14) {
  const out = [];
  for (let i = 0; i <= days; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const label = deadlineLabel(d);
    const hint = i === 0 ? '今日' : i === 1 ? '明日' : i === 2 ? 'あさって' : '';
    out.push({ value: label, text: hint ? `${label} ${hint}` : label });
  }
  return out;
}
