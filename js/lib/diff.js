// 文字単位の差分（Myers 法）。返り値は [{ type: 'eq'|'del'|'ins', text }]
export function diffChars(a, b) {
  const A = [...a];
  const B = [...b];
  const n = A.length;
  const m = B.length;
  const max = n + m;
  const v = new Map([[1, 0]]);
  const trace = [];
  let found = false;
  for (let d = 0; d <= max && !found; d += 1) {
    trace.push(new Map(v));
    for (let k = -d; k <= d; k += 2) {
      let x = (k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1))) ? (v.get(k + 1) ?? 0) : (v.get(k - 1) ?? 0) + 1;
      let y = x - k;
      while (x < n && y < m && A[x] === B[y]) { x += 1; y += 1; }
      v.set(k, x);
      if (x >= n && y >= m) { found = true; break; }
    }
  }
  // 逆にたどって操作列を作る
  const ops = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d -= 1) {
    const vv = trace[d];
    const k = x - y;
    const prevK = (k === -d || (k !== d && (vv.get(k - 1) ?? -1) < (vv.get(k + 1) ?? -1))) ? k + 1 : k - 1;
    const prevX = vv.get(prevK) ?? 0;
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { ops.push(['eq', A[x - 1]]); x -= 1; y -= 1; }
    if (d > 0) {
      if (x === prevX) ops.push(['ins', B[y - 1]]);
      else ops.push(['del', A[x - 1]]);
    }
    x = prevX;
    y = prevY;
  }
  ops.reverse();
  const out = [];
  for (const [type, ch] of ops) {
    const last = out[out.length - 1];
    if (last && last.type === type) last.text += ch;
    else out.push({ type, text: ch });
  }
  return out;
}

export function countChanges(a, b) {
  const d = diffChars(a, b);
  let n = 0;
  for (let i = 0; i < d.length; i += 1) {
    if (d[i].type === 'eq') continue;
    if (d[i].type === 'del' && d[i + 1]?.type === 'ins') i += 1;
    n += 1;
  }
  return n;
}
