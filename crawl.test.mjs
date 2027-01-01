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
