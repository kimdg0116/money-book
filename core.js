// 가계부 계산 (화면 없음). index.html 과 test_core.mjs 가 같이 쓴다.
// 자료 S = { tx, acc, hold, rec, snap, meta } : 모두 { id: 기록 } 모양. 기록마다 u(고친 시각), 지우면 del:true (연동 때 되살아나지 않게)
(function (root) {
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return ymd(d); };
// m 은 0부터, 넘쳐도 된다. 날짜는 그 달 말일을 넘지 않게 (31일 → 2월 28일)
const mk = (y, m, d) => { const b = new Date(y, m, 1), last = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate(); b.setDate(Math.min(d, last)); return ymd(b); };
const addMonths = (s, n) => { const [y, m, d] = s.split('-').map(Number); return mk(y, m - 1 + n, d); };
const today = () => ymd(new Date());

// 공휴일 (대체공휴일·선거일 포함). ponytail: 2028년까지만. 해마다 한 줄 더한다
const HOLIDAYS = new Set([
  '2025-01-01', '2025-01-28', '2025-01-29', '2025-01-30', '2025-03-01', '2025-03-03', '2025-05-05', '2025-05-06', '2025-06-03', '2025-06-06',
  '2025-08-15', '2025-10-03', '2025-10-05', '2025-10-06', '2025-10-07', '2025-10-08', '2025-10-09', '2025-12-25',
  '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-01', '2026-03-02', '2026-05-05', '2026-05-24', '2026-05-25', '2026-06-03',
  '2026-06-06', '2026-08-15', '2026-08-17', '2026-09-24', '2026-09-25', '2026-09-26', '2026-09-28', '2026-10-03', '2026-10-05', '2026-10-09', '2026-12-25',
  '2027-01-01', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-03-01', '2027-05-05', '2027-05-13', '2027-06-06', '2027-08-15',
  '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-03', '2027-10-04', '2027-10-09', '2027-10-11', '2027-12-25', '2027-12-27',
  '2028-01-01', '2028-01-25', '2028-01-26', '2028-01-27', '2028-03-01', '2028-04-12', '2028-05-02', '2028-05-05', '2028-06-06', '2028-08-15',
  '2028-10-02', '2028-10-03', '2028-10-04', '2028-10-05', '2028-10-09', '2028-12-25',
]);
const isHoliday = s => HOLIDAYS.has(s);
const isOff = s => { const w = toDate(s).getDay(); return w === 0 || w === 6 || HOLIDAYS.has(s); };
// 주말·공휴일이면 앞(before) 또는 뒤(after) 평일로
const shift = (s, how) => { if (how !== 'before' && how !== 'after') return s; while (isOff(s)) s = addDays(s, how === 'before' ? -1 : 1); return s; };

/* ── 기간. 모두 { from, to } 이고 to 는 그날을 빼고 (from <= 날짜 < to) ── */
const DEF_SET = { payDay: 21, payShift: 'before', budget: 0, goal: 0 };
const payday = (set, y, m) => shift(mk(y, m, set.payDay), set.payShift);
function payPeriod(set, y, m) { const b = new Date(y, m, 1); y = b.getFullYear(); m = b.getMonth(); return { y, m, from: payday(set, y, m), to: payday(set, y, m + 1) }; }
function payPeriodOf(set, s) { const [y, m] = s.split('-').map(Number); return s < payday(set, y, m - 1) ? payPeriod(set, y, m - 2) : payPeriod(set, y, m - 1); }
function calPeriod(y, m) { const b = new Date(y, m, 1); y = b.getFullYear(); m = b.getMonth(); return { y, m, from: mk(y, m, 1), to: mk(y, m + 1, 1) }; }
const calPeriodOf = s => { const [y, m] = s.split('-').map(Number); return calPeriod(y, m - 1); };
const weekOf = s => { const from = addDays(s, -toDate(s).getDay()); return { from, to: addDays(from, 7) }; };   // 일요일 시작
const inR = (d, r) => d >= r.from && d < r.to;

/* ── 기록 ── */
const live = o => Object.values(o || {}).filter(x => !x.del);
const SAVE_TYPES = ['save', 'invest'];
// 할부 나누기: 나머지는 첫 회에 (카드사와 같게)
function splits(amt, n) { n = Math.max(1, n | 0); const per = Math.floor(amt / n); return Array.from({ length: n }, (_, k) => k ? per : amt - per * (n - 1)); }
// 지출 항목: 할부는 산 날부터 한 달씩 나눠 잡는다 (통계·예산 기준)
function expenses(S) {
  const out = [];
  for (const t of live(S.tx)) if (t.kind === 'out') splits(t.amt, t.inst || 1).forEach((a, k) => out.push({ date: addMonths(t.date, k), amt: a, cat: t.cat, t, k }));
  return out;
}
// 기간 요약: 지출·수입·저축(예적금·증권 계좌로 옮긴 돈 - 뺀 돈)·분류별·날짜별
function summary(S, r, ex = expenses(S)) {
  const types = Object.fromEntries(live(S.acc).map(a => [a.id, a.type]));
  const res = { spend: 0, income: 0, save: 0, cat: {}, day: {} };
  for (const e of ex) if (inR(e.date, r)) { res.spend += e.amt; res.cat[e.cat] = (res.cat[e.cat] || 0) + e.amt; res.day[e.date] = (res.day[e.date] || 0) + e.amt; }
  for (const t of live(S.tx)) if (inR(t.date, r)) {
    if (t.kind === 'in') res.income += t.amt;
    if (t.kind === 'move') res.save += (SAVE_TYPES.includes(types[t.to]) ? t.amt : 0) - (SAVE_TYPES.includes(types[t.acc]) ? t.amt : 0);
  }
  return res;
}

/* ── 카드 ── 이용 기간: 결제달 M 이면 (M - back)월 startDay 일부터 한 달. 결제일이 쉬는 날이면 다음 평일 */
const mIdx = (y, m) => y * 12 + m;
function billIdx(card, d) { const [y, m, dd] = d.split('-').map(Number); return mIdx(y, m - 1) - (dd < (card.startDay || 1) ? 1 : 0) + (card.back || 1); }
const billDate = (card, i) => shift(mk(Math.floor(i / 12), i % 12, card.payDay || 14), 'after');
// 카드 한 장의 청구: [{ i, date, amt, inst(그중 할부분) }] 결제달 순서
function cardBills(S, card) {
  const m = {};
  for (const t of live(S.tx)) if (t.kind === 'out' && t.acc === card.id) {
    const i0 = billIdx(card, t.date), n = t.inst || 1;
    splits(t.amt, n).forEach((a, k) => { const b = m[i0 + k] || (m[i0 + k] = { i: i0 + k, date: billDate(card, i0 + k), amt: 0, inst: 0 }); b.amt += a; if (n > 1) b.inst += a; });
  }
  return Object.values(m).sort((a, b) => a.i - b.i);
}
// 할부 하나의 진행: 몇 회 냈고 얼마 남았나 (결제일 기준)
function instState(S, t, asOf) {
  const card = (S.acc || {})[t.acc], n = t.inst || 1, parts = splits(t.amt, n), i0 = card ? billIdx(card, t.date) : 0;
  const dates = parts.map((_, k) => card ? billDate(card, i0 + k) : addMonths(t.date, k + 1));
  const paid = dates.filter(d => d <= asOf).length;
  return { n, per: parts[n - 1], paid, left: parts.slice(paid).reduce((a, b) => a + b, 0), last: dates[n - 1], next: dates[paid] };
}

/* ── 잔고 (asOf 날까지) ── 카드 잔고는 갚을 돈이라 음수. 카드값은 결제일에 결제 계좌에서 빠진다 */
function balances(S, asOf = today()) {
  const bal = {};
  for (const a of live(S.acc)) bal[a.id] = 0;
  const add = (id, v) => { if (id in bal) bal[id] += v; };
  for (const t of live(S.tx)) if (t.date <= asOf) {
    if (t.kind === 'out') add(t.acc, -t.amt);
    else if (t.kind === 'in' || t.kind === 'adj') add(t.acc, t.amt);
    else if (t.kind === 'move') { add(t.acc, -t.amt); add(t.to, t.amt); }
  }
  for (const c of live(S.acc)) if (c.type === 'card' && c.bank)
    for (const b of cardBills(S, c)) if (b.date <= asOf) { add(c.bank, -b.amt); add(c.id, b.amt); }
  return bal;
}
// 증권 계좌의 종목 평가액. prices = { 'KRX:005930': { p, cur } }, fx = 달러 환율
function holdValue(S, prices, fx) {
  const res = {};
  for (const h of live(S.hold)) {
    const q = prices[h.ticker], rate = cur => cur === 'USD' ? (fx || 0) : 1, r = res[h.acc] || (res[h.acc] = { value: 0, cost: 0, missing: 0 });
    if (!q || !(q.p > 0)) { r.missing++; r.value += h.qty * h.avg * rate(h.cur); }   // 시세가 없으면 산 값으로
    else r.value += h.qty * q.p * rate(q.cur);
    r.cost += h.qty * h.avg * rate(h.cur || (q && q.cur));
  }
  return res;
}

/* ── 고정 지출·수입: 날짜가 된 것은 진짜 기록으로 만든다. id 가 달마다 정해져 있어서 폰·맥이 따로 만들어도 하나로 합쳐진다 ── */
function recurring(S, from, upto) {
  const out = [];
  for (const r of live(S.rec)) {
    const [sy, sm] = r.start.split('-').map(Number);
    for (let i = 0; i < 600; i++) {
      const raw = mk(sy, sm - 1 + i, r.day), d = shift(raw, r.shift);
      if (d > upto || (r.end && raw > r.end)) break;
      if (raw < r.start || d < from) continue;
      const id = `r-${r.id}-${raw.slice(0, 7)}`;
      if (!(S.tx || {})[id]) out.push({ id, kind: r.kind, date: d, amt: r.amt, cat: r.cat, acc: r.acc, to: r.to || '', memo: r.name, inst: 1, rec: r.id });
    }
  }
  return out;
}

/* ── 예산: 이번 월급 주기 ── */
function budget(S, set, asOf = today()) {
  const p = payPeriodOf(set, asOf), s = summary(S, p);
  const upcoming = recurring(S, addDays(asOf, 1), addDays(p.to, -1)).filter(t => t.kind === 'out').reduce((a, t) => a + t.amt, 0);
  const left = set.budget - s.spend - upcoming, days = Math.round((toDate(p.to) - toDate(asOf)) / 864e5);
  return { p, spend: s.spend, save: s.save, income: s.income, upcoming, left, days, daily: days > 0 ? Math.max(0, Math.floor(left / days)) : 0 };
}

/* ── 연동 합치기: 기록마다 나중에 고친 쪽 ── */
const COLS = ['tx', 'acc', 'hold', 'rec', 'snap', 'meta'];
function merge(a, b) {
  const m = {};
  for (const c of COLS) {
    m[c] = Object.assign({}, a[c]);
    for (const id in (b && b[c]) || {}) { const x = m[c][id], y = b[c][id]; if (!x || (y.u || 0) > (x.u || 0)) m[c][id] = y; }
  }
  return m;
}

root.Core = { ymd, toDate, addDays, addMonths, mk, today, isHoliday, isOff, shift, DEF_SET, payday, payPeriod, payPeriodOf, calPeriod, calPeriodOf, weekOf, inR,
  live, splits, expenses, summary, billIdx, billDate, cardBills, instState, balances, holdValue, recurring, budget, merge, COLS, SAVE_TYPES };
})(typeof window !== 'undefined' ? window : globalThis);
