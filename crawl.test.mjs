import test from 'node:test'; import assert from 'node:assert';
import { rate, tidy, blocked, shortTitle, destOf, vg } from './crawl.mjs';
const f = { type:'flight', from:'ICN', to:'NRT', trip:'roundtrip', route:'인천 → 도쿄(나리타)', travel_start:'2027-03-02', travel_end:'2027-03-05', price:100000, seller:'가', title:'' };
test('기록이 10일 모이기 전에는 할인율을 말하지 않는다', () => {
  const h = n => ({ k: Array.from({ length: n }, (_, i) => ({ d: `2027-01-${10 + i}`, p: 400000 })) });
  assert.equal(rate({ key:'k', price:100000 }, h(9), '2027-02-01').off, null); assert.equal(rate({ key:'k', price:100000 }, h(10), '2027-02-01').off, 75);
});
test('지난 여행은 빼고 같은 상품은 싼 것만', () => {
  assert.equal(tidy([f, { ...f, price:90000, to:'HND' }], '2027-01-01').length, 1); assert.equal(tidy([f], '2027-04-01').length, 0);
});
test('robots.txt', () => { assert.ok(blocked('User-agent: *\nDisallow: /a/', '/a/b')); assert.ok(!blocked('User-agent: x\nDisallow: /', '/a')); assert.ok(blocked('User-agent: *\nDisallow: /\nAllow: /c', '/a')); });
test('제목과 여행지', () => {
  assert.equal(shortTitle('[치앙마이/치앙라이] #백색사원 #도이수텝'), '치앙마이/치앙라이'); assert.equal(shortTitle('[노팁/노옵션] 다낭/호이안 4/5/6일'), '다낭/호이안 4/5/6일');
  assert.equal(destOf('', '푸꾸옥 패키지 빈펄사파리'), 'phuquoc');
});

import { tpRead } from './crawl.mjs';
test('Travelpayouts: 같은 달 다른 출발일과 비교하고 짧은 여행은 뺀다', () => {
  const row = (d, p, n = 4) => ({ origin:'SEL', destination:'DAD', price:p, airline:'VJ', departure_at:`2027-03-${d}T08:00:00+09:00`, return_at:`2027-03-${String(+d + n).padStart(2, '0')}T08:00:00+09:00`, transfers:0, return_transfers:0, link:'/search/SEL0103DAD05031?t=1' });
  const { items, months } = tpRead([...Array.from({ length: 12 }, (_, i) => row(String(i + 1).padStart(2, '0'), 400000)), row('20', 150000), row('21', 50000, 1)], 'DAD', '2027-01-01');
  assert.equal(items.length, 1); assert.equal(items[0].price, 150000); assert.equal(items[0].usual, 400000); assert.equal(months[3], 400000); assert.match(items[0].url, /^https:\/\/www\.aviasales\.com\/search\/.*marker=834211$/);
});

import { toCheck } from './crawl.mjs';
test('새 특가만 바로 확인하고, 확인한 것은 가격이 바뀔 때만 다시 본다', () => {
  const x = (k, price, off) => ({ key:k, seller:'가', price, travel_start:'2027-03-01', off }), low = Array.from({ length: 40 }, (_, i) => x('l' + i, 1000 + i, 10));
  const done = { day:'2027-01-01', good:['a|가|100|2027-03-01'], bad:['b|가|100|2027-03-01'] };
  assert.equal(toCheck([x('a', 100, 60), x('b', 100, 60), ...low], done, '2027-01-01').length, 0);
  assert.deepEqual(toCheck([x('a', 90, 64), x('c', 100, 50), ...low], done, '2027-01-01').map(y => y.key), ['a', 'c']);
  assert.equal(toCheck([x('a', 100, 60), ...low], done, '2027-01-02').length, 15);
});
