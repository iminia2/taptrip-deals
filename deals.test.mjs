import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { judge, costOf, evidence, main } from './deals.mjs';
const base = { type:'flight', dest:'danang', trip:'oneway', nights:0, key:'flight:ICN-DAD:oneway', title:'인천 다낭 편도', route:'인천 → 다낭', price:90000, currency:'KRW', usual_currency:'KRW', total_included:true, usual_price:200000, usual_kind:'compare_site', usual_url:'https://www.skyscanner.co.kr/a', usual_note:'', url:'https://www.jejuair.net/ko/e?x=1', sale_end:'2027-01-05', travel_start:'', travel_end:'', conditions:'' };
const ev = evidence([{type:'web_search_tool_result',content:[{url:'https://www.jejuair.net/ko/e?x=1'},{url:'https://www.skyscanner.co.kr/a'},{url:'https://jejuair.net.evil.com/e'}]},{type:'web_fetch_tool_result',content:{url:'https://www.jejuair.net/ko/e?x=1',content:{source:{data:'편도 총액 90,000원'}}}}]);
const J = (o, h = {}) => judge({ ...base, ...o }, ev, h, '2027-01-01');
test('통과', () => { const j = J({}); assert.equal(j.off, 55); assert.equal(j.dest, 'danang'); assert.ok(J({trip:'none'}).drop); assert.equal(J({dest:'없는곳'}).dest, ''); assert.equal(j.page_checked, true); });
test('탈락', () => {
  for (const o of [{price:120000},{total_included:false},{usual_kind:'seller_list_price'},{sale_end:'2026-12-31'},{url:'https://jejuair.net.evil.com/e'},{url:'https://www.jejuair.net/made-up'},{usual_url:'https://www.skyscanner.co.kr/made-up'},{price:2000},{url:'http://www.jejuair.net/ko/e?x=1'}]) assert.ok(J(o).drop, JSON.stringify(o));
});
test('쌓인 기록이 모델의 평소 가격보다 우선', () => {
  const h = { [base.key]: Array.from({length:10}, (_, i) => ({ d:`2026-12-${10+i}`, p:110000 })) };
  assert.ok(J({}, h).drop);
});
test('비용', () => assert.ok(Math.abs(costOf({input_tokens:1e5,output_tokens:1e4,server_tool_use:{web_search_requests:8}}) - 0.38) < 1e-9));
test('전체 흐름: pause_turn, 저장, 한도', async () => {
  const cwd = process.cwd(); process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'd'))); process.env.ANTHROPIC_API_KEY = 'x'; process.env.MONTHLY_LIMIT_USD = '0.3';
  let n = 0; const call = async (u, o) => { if (u.includes('er-api')) return { json: async () => ({ rates:{USD:0.0007} }) }; n++; const b = JSON.parse(o.body); const usage = {input_tokens:1e5,output_tokens:0};
    const m = n === 1 ? { stop_reason:'pause_turn', usage, content:[{type:'web_search_tool_result',content:[{url:base.url},{url:base.usual_url}]}] } : (assert.equal(b.messages.length, 2), { stop_reason:'end_turn', usage, content:[{type:'text',text:JSON.stringify({deals:[base]})}] });
    return { ok:true, json: async () => m }; };
  const now = new Date('2027-01-01T01:00:00Z'); await main(call, now);
  assert.equal(JSON.parse(fs.readFileSync('deals.json')).deals.length, 1); assert.equal(JSON.parse(fs.readFileSync('state.json')).spend['2027-01'], 0.4);
  await main(call, now); assert.equal(n, 2); process.chdir(cwd);
});
test('외화 환산', () => { const j = judge({ ...base, price:70, currency:'USD', usual_price:200, usual_currency:'USD' }, ev, {}, '2027-01-01', { USD:0.0007 }); assert.equal(j.price, 100000); assert.equal(j.off, 64); assert.ok(judge({ ...base, currency:'XXX' }, ev, {}, '2027-01-01', {}).drop); });
test('소식 사이트 주소는 탈락', () => assert.ok(J({ url:'https://www.secretflying.com/a' }).drop));

import { clean, pick, trends } from './trends.mjs';
test('추세: 본 페이지의 숫자만', () => {
  const u = 'https://www.kayak.co.kr/a', e = evidence([{ type:'web_fetch_tool_result', content:{ url:u, content:{ source:{ data:'9월 286,813원 1월 520,000원' } } } }]);
  assert.deepEqual(clean({ id:'danang', months:[{month:9,price:286813},{month:1,price:520000},{month:5,price:333333}], lead_days:16, urls:[u] }, e, '2027-01-01').months, {1:520000,9:286813});
  assert.ok(!clean({ id:'x', months:[{month:9,price:286813},{month:1,price:520000}], lead_days:0, urls:['https://www.kayak.co.kr/b'] }, e, '2027-01-01').months);
  assert.equal(pick([{id:'a'},{id:'b'},{id:'c'}], { a:{tried:'2026-12-31'} }, '2027-01-01').map(x => x.id).join(), 'b,c');
});

import { keyless } from './auth.mjs';
test('키 없이 로그인: 출입증을 재사용하고 오래되면 새로 받는다', async () => {
  let now = 0, n = 0;
  const call = async u => ({ ok: true, json: async () => u.includes('oauth/token') ? { access_token: 'T' + ++n, expires_in: 600 } : { value: 'jwt' } });
  const k = keyless({ ACTIONS_ID_TOKEN_REQUEST_URL: 'https://g/?a=1' }, call, () => now);
  assert.equal((await k()).authorization, 'Bearer T1'); now = 299e3; assert.equal((await k()).authorization, 'Bearer T1');
  now = 301e3; assert.equal((await k()).authorization, 'Bearer T2');
});
