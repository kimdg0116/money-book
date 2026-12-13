// node test_core.mjs  - 월급일·기간·카드 청구·할부·잔고·고정 지출·합치기
import './core.js';
import assert from 'node:assert/strict';
const C = globalThis.Core, set = { ...C.DEF_SET };

// 월급일: 21일이 주말이면 앞 평일
assert.equal(C.payday(set, 2026, 1), '2026-02-20');            // 2/21 토
assert.equal(C.payday(set, 2026, 5), '2026-06-19');            // 6/21 일
assert.equal(C.payday(set, 2026, 11), '2026-12-21');           // 월
assert.equal(C.shift('2026-09-26', 'before'), '2026-09-23');   // 추석 연휴 + 토
const p = C.payPeriodOf(set, '2026-12-14');
assert.deepEqual([p.from, p.to, p.m], ['2026-11-20', '2026-12-21', 10]);
assert.equal(C.payPeriodOf(set, '2026-12-21').from, '2026-12-21');
assert.deepEqual(C.weekOf('2026-12-16'), { from: '2026-12-13', to: '2026-12-20' });   // 일요일 시작
assert.equal(C.addMonths('2026-01-31', 1), '2026-02-28');

// 할부 나누기
assert.deepEqual(C.splits(100000, 3), [33334, 33333, 33333]);

// 카드: 14일 결제, 전월 1일~말일 사용
const S = { tx: {}, acc: {}, hold: {}, rec: {}, snap: {}, meta: {} };
S.acc.bank = { id: 'bank', type: 'bank', name: '급여' };
S.acc.card = { id: 'card', type: 'card', name: '신한', bank: 'bank', payDay: 14, startDay: 1, back: 1 };
S.acc.sv = { id: 'sv', type: 'save', name: '적금' };
S.tx.a = { id: 'a', kind: 'adj', date: '2026-11-01', amt: 3000000, acc: 'bank' };
S.tx.b = { id: 'b', kind: 'out', date: '2026-11-10', amt: 50000, cat: '식비', acc: 'card', inst: 1 };
S.tx.c = { id: 'c', kind: 'out', date: '2026-11-20', amt: 1200000, cat: '쇼핑', acc: 'card', inst: 6 };
S.tx.d = { id: 'd', kind: 'move', date: '2026-11-25', amt: 500000, acc: 'bank', to: 'sv' };
S.tx.e = { id: 'e', kind: 'out', date: '2026-11-26', amt: 9000, cat: '카페', acc: 'bank', inst: 1, del: true };
assert.equal(C.billDate(S.acc.card, C.billIdx(S.acc.card, '2026-11-10')), '2026-12-14');
const bills = C.cardBills(S, S.acc.card);
assert.deepEqual(bills.slice(0, 2).map(b => [b.date, b.amt]), [['2026-12-14', 250000], ['2027-01-14', 200000]]);
let bal = C.balances(S, '2026-12-13');
assert.deepEqual([bal.bank, bal.card, bal.sv], [2500000, -1250000, 500000]);
bal = C.balances(S, '2026-12-14');                              // 결제일: 통장에서 빠지고 카드 빚이 준다
assert.deepEqual([bal.bank, bal.card], [2250000, -1000000]);
const is = C.instState(S, S.tx.c, '2026-12-14');
assert.deepEqual([is.paid, is.left, is.last], [1, 1000000, '2027-05-14']);

// 통계: 할부는 산 날부터 한 달씩, 저축은 적금으로 옮긴 돈
const nov = C.summary(S, C.calPeriod(2026, 10));
assert.deepEqual([nov.spend, nov.save, nov.cat['쇼핑']], [250000, 500000, 200000]);
assert.equal(C.summary(S, C.calPeriod(2027, 3)).spend, 200000);

// 고정 지출: 달마다 정해진 id, 지운 것은 다시 안 만든다
S.rec.r1 = { id: 'r1', name: '통신비', kind: 'out', amt: 55000, cat: '주거·통신', acc: 'bank', day: 25, shift: '', start: '2026-10-01' };
let due = C.recurring(S, '2000-01-01', '2026-12-14');
assert.deepEqual(due.map(t => t.id), ['r-r1-2026-10', 'r-r1-2026-11']);
S.tx['r-r1-2026-10'] = { ...due[0], del: true };
assert.deepEqual(C.recurring(S, '2000-01-01', '2026-12-14').map(t => t.date), ['2026-11-25']);

// 예산: 남은 돈 = 예산 - 쓴 돈 - 이번 주기에 남은 고정 지출
let b = C.budget(S, { ...set, budget: 1000000 }, '2026-12-14');
assert.deepEqual([b.p.to, b.upcoming], ['2026-12-21', 0]);     // 12/25 통신비는 다음 주기
b = C.budget(S, { ...set, budget: 1000000 }, '2026-12-22');
assert.deepEqual([b.upcoming, b.spend, b.left, b.days], [55000, 200000, 745000, 30]);   // 할부 3회차 1/20

// 합치기: 나중에 고친 쪽, 지운 표시도 이긴다
const A = { tx: { x: { id: 'x', amt: 1, u: 1 }, y: { id: 'y', amt: 1, u: 5 } } }, B = { tx: { x: { id: 'x', amt: 2, u: 2 }, y: { id: 'y', del: true, u: 3 }, z: { id: 'z', u: 1 } } };
const M = C.merge(A, B);
assert.deepEqual([M.tx.x.amt, M.tx.y.del, !!M.tx.z], [2, undefined, true]);
console.log('core ok');
