// 탭여행 '지금 특가' 수집기. 소넷이 찾고, 통과 여부는 이 코드가 판정한다.
import { keyless } from './auth.mjs';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MODEL = 'claude-sonnet-5-6';
export const PRICE = { in: 2, out: 10, write5m: 2.5, write1h: 4, read: 0.1, search: 10 / 1000 }; // 달러, 토큰은 100만 개당
export const MIN_OFF = 0.5;   // 최저선. 목표는 75%이고 앱에서 75% 이상을 강조한다
const MAX_SEARCH = 8, MAX_FETCH = 5, MAX_TURNS = 4;
const TYPES = ['flight', 'package', 'stay', 'ticket'];

// 파는 곳: 항공사 공식 + 대형 여행사/예약 사이트만
export const KR = {
  'koreanair.com':'대한항공','flyasiana.com':'아시아나항공','jejuair.net':'제주항공','jinair.com':'진에어','twayair.com':'트리니티항공(옛 티웨이)',
  'eastarjet.com':'이스타항공','airbusan.com':'에어부산','flyairseoul.com':'에어서울','airpremia.com':'에어프레미아','parataair.com':'파라타항공',
  'hanatour.com':'하나투어','modetour.com':'모두투어','ybtour.co.kr':'노랑풍선','verygoodtour.com':'참좋은여행','ttang.com':'땡처리닷컴',
  'priviatravel.com':'프리비아 여행','myrealtrip.com':'마이리얼트립'
};
export const WORLD = {
  'airasia.com':'에어아시아','flyscoot.com':'스쿠트','vietjetair.com':'비엣젯항공','vietnamairlines.com':'베트남항공','cebupacificair.com':'세부퍼시픽','philippineairlines.com':'필리핀항공',
  'flypeach.com':'피치항공','zipair.net':'집에어','ana.co.jp':'전일본공수(ANA)','jal.co.jp':'일본항공(JAL)','hkexpress.com':'홍콩익스프레스','cathaypacific.com':'캐세이퍼시픽',
  'evaair.com':'에바항공','china-airlines.com':'중화항공','tigerairtw.com':'타이거에어 타이완','singaporeair.com':'싱가포르항공','thaiairways.com':'타이항공',
  'emirates.com':'에미레이트항공','qatarairways.com':'카타르항공','etihad.com':'에티하드항공','turkishairlines.com':'터키항공','finnair.com':'핀에어','lufthansa.com':'루프트한자','airfrance.co.kr':'에어프랑스','klm.co.kr':'KLM',
  'united.com':'유나이티드항공','delta.com':'델타항공','aircanada.com':'에어캐나다','jetstar.com':'젯스타','qantas.com':'콴타스',
  'trip.com':'트립닷컴','agoda.com':'아고다','booking.com':'부킹닷컴','expedia.com':'익스피디아','expedia.co.kr':'익스피디아','hotels.com':'호텔스닷컴','klook.com':'클룩','kkday.com':'KKday','getyourguide.com':'겟유어가이드'
};
export const SELLERS = { ...KR, ...WORLD };
// 해외 특가 소식만 알아내는 곳. 여기 주소는 게시판에 올리지 않는다
export const TIPS = ['secretflying.com','travelzoo.com'];
// 평소 가격을 확인하는 곳 (가격 비교 사이트)
export const COMPARE = ['skyscanner.co.kr','kayak.co.kr','hotelscombined.co.kr','naver.com','google.com','skyscanner.com','skyscanner.net','kayak.com'];

const host = u => { try { const x = new URL(u); return x.protocol === 'https:' ? x.hostname.toLowerCase() : ''; } catch { return ''; } };
export const inList = (u, list) => { const h = host(u); return list.find(d => h === d || h.endsWith('.' + d)) || null; };
export const norm = u => { try { const x = new URL(u); x.hash = ''; return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/$/, '') + x.search).toLowerCase(); } catch { return ''; } };
export const today = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

const str = { type: 'string' }, int = { type: 'integer' }, bool = { type: 'boolean' };
const item = {
  type: { type: 'string', enum: TYPES }, dest: str, trip: { type: 'string', enum: ['oneway', 'roundtrip', 'none'] }, nights: int, key: str, title: str, route: str, price: { type: 'number' }, currency: str, total_included: bool,
  usual_price: { type: 'number' }, usual_currency: str, usual_kind: { type: 'string', enum: ['compare_site', 'same_product_other_dates', 'seller_list_price', 'unknown'] },
  usual_url: str, usual_note: str, url: str, sale_end: str, travel_start: str, travel_end: str, conditions: str
};
const SCHEMA = { type: 'object', additionalProperties: false, required: ['deals'], properties: { deals: { type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(item), properties: item } } } };

const PLACES = (() => { try { return JSON.parse(fs.readFileSync(new URL('./places.json', import.meta.url), 'utf8')); } catch { return {}; } })();
export const prompt = (day, scope = 'kr') => `오늘은 ${day} (한국시간)입니다. 한국에서 출발하거나 한국인이 살 수 있는 여행 특가를 찾아 주세요. ${scope === 'kr' ? '이번에는 한국 항공사와 한국 여행사에서 찾습니다.' : '이번에는 외국 항공사와 해외 예약 사이트에서 찾습니다. 영어로도 검색하세요. 항공권은 한국 공항에서 출발하는 것만, 숙소와 투어는 어느 나라든 됩니다. secretflying.com과 travelzoo.com은 소식을 알아내는 데만 쓰고, url에는 실제 판매처 주소를 적습니다.'}  종류는 항공권(flight), 패키지(package), 숙소(stay), 투어·입장권(ticket)입니다.

찾는 법
1. 항공사 공식 특가 페이지와 여행사의 땡처리·긴급모객·타임세일 페이지를 검색합니다.
2. 평소보다 75% 이상 싼 것을 가장 먼저 찾고, 그다음은 절반 이하인 것을 찾습니다.
3. 싸 보이는 후보는 평소 가격을 따로 확인합니다. 같은 노선·비슷한 시기의 일반 가격을 가격 비교 사이트에서 찾거나, 같은 상품의 다른 출발일 가격을 찾습니다.
4. 판매 페이지를 열어 가격과 판매 마감일을 확인합니다.

적는 법
- price와 usual_price는 1인 기준 총액(숙소는 1박 객실 기준)이고, 페이지에 나온 통화 그대로 적습니다. currency와 usual_currency에는 KRW, USD, JPY처럼 통화 코드를 적습니다. 환산하지 않습니다. 항공권은 유류할증료와 공항세를 더한 금액으로 적고, 편도는 편도끼리, 왕복은 왕복끼리 비교합니다. 둘 다 총액이면 total_included는 true입니다.
- 항공사가 광고하는 "최대 94% 할인"은 세금을 뺀 운임 기준이 많으므로 근거로 쓰지 않습니다.
- usual_kind: 비교 사이트에서 확인했으면 compare_site, 같은 상품의 다른 날짜 가격이면 same_product_other_dates, 판매자가 적어 둔 정가뿐이면 seller_list_price, 모르면 unknown.
- usual_url은 평소 가격을 실제로 본 페이지, url은 판매 페이지의 주소입니다. 검색 결과나 열어 본 페이지에 나온 주소만 씁니다.
- key는 같은 상품의 가격을 모아 비교하기 위한 이름입니다. 예: flight:ICN-DAD:oneway, package:danang:5d
- dest는 아래 여행지 목록의 코드입니다. 맞는 곳이 없으면 빈 문자열입니다. 여러 노선을 한꺼번에 파는 특가는 가격을 확인한 노선마다 하나씩 나눠 적습니다.
- trip은 항공권이면 oneway(편도) 또는 roundtrip(왕복), 나머지는 none입니다. nights는 패키지의 박 수이고, 해당 없으면 0입니다.
- title은 20자 안팎, conditions는 꼭 알아야 할 조건(위탁수하물 없음, 2인 이상, 쇼핑 횟수 등)을 짧게 적습니다.
- 날짜는 YYYY-MM-DD이고, 페이지에 없으면 빈 문자열입니다.
- 확인하지 못한 숫자는 짐작해서 채우지 않습니다. 
- 지금 살 수 있고 총액이 실제로 보이는 상품은 크게 싸지 않아도 모두 적습니다(많으면 싼 순서로 20개까지). 특가인지는 따로 판정하고, 나머지는 가격 기록으로 쌓아 나중에 비교합니다. 평소 가격을 모르면 usual_price는 0, usual_kind는 unknown, usual_url은 빈 문자열입니다. 총액이 보이는 상품이 하나도 없으면 deals를 빈 배열로 둡니다.

여행지 코드: ${Object.entries(PLACES).map(([k, v]) => k + '=' + v).join(', ')}`;

export function costOf(u) {
  const c = u.cache_creation || {}, w1h = c.ephemeral_1h_input_tokens || 0, w5 = (u.cache_creation_input_tokens || 0) - w1h;
  return ((u.input_tokens || 0) * PRICE.in + (u.output_tokens || 0) * PRICE.out + w5 * PRICE.write5m + w1h * PRICE.write1h + (u.cache_read_input_tokens || 0) * PRICE.read) / 1e6
    + ((u.server_tool_use || {}).web_search_requests || 0) * PRICE.search;
}

// 응답에서 실제로 본 주소와 본문을 모은다 (지어낸 주소 차단용)
export function evidence(blocks) {
  const urls = new Set(), pages = {};
  for (const b of blocks) {
    if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) if (r.url) urls.add(norm(r.url));
    if (b.type === 'web_fetch_tool_result' && b.content && b.content.url) {
      const k = norm(b.content.url); urls.add(k);
      pages[k] = String(b.content.content?.source?.data || '').replace(/[,\s]/g, '');
    }
  }
  return { urls, pages };
}

// 진짜 특가 판정. 통과하면 게시판용 항목, 아니면 { drop: 이유 }
export function toKRW(n, cur, rates) { const c = String(cur || '').toUpperCase(); if (c === 'KRW') return Math.round(n); const r = (rates || {})[c]; return r > 0 ? Math.round(n / r) : 0; } // rates: 1원당 외화
export function judge(d0, ev, history, day, rates = {}) {
  const d = { ...d0, price: toKRW(d0.price, d0.currency, rates), usual_price: toKRW(d0.usual_price, d0.usual_currency, rates) };
  const seller = inList(d.url, Object.keys(SELLERS));
  if (!TYPES.includes(d.type)) return { drop: '종류 없음' };
  if (!seller) return { drop: '신뢰 목록에 없는 판매처' };
  if (!ev.urls.has(norm(d.url))) return { drop: '실제로 본 주소가 아님' };
  if (!(d.price >= 1000)) return { drop: '가격 없음' };
  if (!d.total_included) return { drop: '세금 포함 총액이 아님' };
  if (isDate(d.sale_end) && d.sale_end < day) return { drop: '판매 끝남' };
  if (isDate(d.travel_end) && d.travel_end < day) return { drop: '여행 기간 지남' };
  // 우리가 쌓은 가격 기록이 충분하면(서로 다른 날 10일 이상) 그것을 평소 가격으로 쓴다
  const past = (history[d.key] || []).filter(h => h.d < day);
  let usual, basis;
  if (new Set(past.map(h => h.d)).size >= 10) { usual = Math.round(median(past.map(h => h.p))); basis = '그동안 기록한 가격의 중간값'; }
  else {
    if (!['compare_site', 'same_product_other_dates'].includes(d.usual_kind)) return { drop: '판매자 정가뿐이라 평소 가격을 알 수 없음' };
    if (!inList(d.usual_url, [...COMPARE, ...Object.keys(SELLERS)])) return { drop: '평소 가격 출처가 신뢰 목록에 없음' };
    if (!ev.urls.has(norm(d.usual_url))) return { drop: '평소 가격 출처를 실제로 보지 않음' };
    if (d.usual_kind === 'compare_site' && !inList(d.usual_url, COMPARE)) return { drop: '비교 사이트가 아님' };
    usual = d.usual_price; basis = d.usual_kind === 'compare_site' ? '가격 비교 사이트의 평소 가격' : '같은 상품의 다른 날짜 가격';
  }
  const off = 1 - d.price / usual;
  if (!(usual > 0) || off < MIN_OFF) return { drop: `실제 할인율 ${Math.round(off * 100)}%` };
  if (off > 0.97) return { drop: '가격 오류로 의심됨' };
  const page = ev.pages[norm(d.url)];
  if (d.type === 'flight' && d.trip === 'none') return { drop: '편도인지 왕복인지 모름' };
  return { type: d.type, dest: PLACES[d.dest] ? d.dest : '', trip: d.trip, nights: d.nights > 0 ? d.nights : 0, key: d.key, foreign: String(d0.currency).toUpperCase() !== 'KRW', title: d.title.slice(0, 40), route: d.route.slice(0, 60), price: d.price, usual, off: Math.floor(off * 100 + 1e-6), basis,
    url: d.url, seller: SELLERS[seller], sale_end: isDate(d.sale_end) ? d.sale_end : '', travel_start: isDate(d.travel_start) ? d.travel_start : '', travel_end: isDate(d.travel_end) ? d.travel_end : '',
    conditions: d.conditions.slice(0, 80), page_checked: !!page && page.includes(String(d0.price)) };
}

// 검색 도구를 단 소넷 호출 한 번. 비용은 실패해도 e.cost로 돌려준다
// 무엇을 찾고 열었는지 기록 (막힌 곳을 알아내기 위해)
function trace(m, cost) {
  if (!process.env.GITHUB_ACTIONS) return;
  for (const b of m.content) {
    if (b.type === 'server_tool_use') console.log(b.name === 'web_search' ? '검색:' : '열기:', b.input?.query || b.input?.url);
    else if (b.type === 'web_search_tool_result') console.log('  결과', Array.isArray(b.content) ? b.content.length + '개 ' + b.content.slice(0, 5).map(x => x.url).join(' ') : b.content?.error_code);
    else if (b.type === 'web_fetch_tool_result') console.log('  본문', b.content?.error_code || String(b.content?.content?.source?.data || '').length + '자');
  }
  const u = m.usage || {}; console.log(`사용: 입력 ${u.input_tokens} 저장 ${u.cache_creation_input_tokens || 0} 재사용 ${u.cache_read_input_tokens || 0} 출력 ${u.output_tokens} 검색 ${u.server_tool_use?.web_search_requests || 0} → $${cost.toFixed(3)}`);
}
export async function post(key, text, schema, domains, searches, fetches, call = fetch) {
  const messages = [{ role: 'user', content: text }], blocks = []; let cost = 0;
  const fail = m => Object.assign(new Error(m), { cost });
  for (let t = 0; t < MAX_TURNS; t++) {
    const res = await call('https://api.anthropic.com/v1/messages', { method: 'POST',
      headers: { 'content-type': 'application/json', ...(typeof key === 'function' ? await key().catch(e => { throw fail(e.message); }) : { 'x-api-key': key }), 'anthropic-version': '2026-10-21' },
      body: JSON.stringify({ model: MODEL, max_tokens: 16000, messages, output_config: { format: { type: 'json_schema', schema } },
        tools: searches ? [
          { type: 'web_search_20260318', name: 'web_search', max_uses: searches, allowed_callers: ['direct'], allowed_domains: domains, user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' } },
          { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: fetches, allowed_callers: ['direct'], allowed_domains: domains, max_content_tokens: 6000 }
        ] : undefined }) });
    if (!res.ok) {
      const msg = await res.text();
      // 사이트가 Claude의 접속을 막아 둔 경우: 그 사이트만 빼고 다시
      const shut = res.status === 400 && /not accessible to our user agent: \[([^\]]*)\]/.exec(msg)?.[1].match(/[a-z0-9.-]+\.[a-z]+/g);
      const left = shut && domains.filter(d => !shut.includes(d));
      if (left?.length && left.length < domains.length) { console.log('접속을 막은 사이트 제외:', shut.join(', ')); domains = left; t--; continue; }
      throw fail(`API ${res.status}: ${msg.slice(0, 400)}`);
    }
    const m = await res.json(); cost += costOf(m.usage || {}); blocks.push(...m.content);
    trace(m, costOf(m.usage || {}));
    if (m.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: m.content }); continue; }
    if (m.stop_reason !== 'end_turn') throw fail('답이 끝나지 않음: ' + m.stop_reason);
    try { return { data: JSON.parse(m.content.filter(b => b.type === 'text').at(-1).text), ev: evidence(blocks), cost }; } catch { throw fail('JSON이 아님'); }
  }
  throw fail('검색이 너무 길어짐');
}
export async function ask(key, day, call = fetch, scope = 'kr') {
  const domains = scope === 'kr' ? [...Object.keys(KR), ...COMPARE] : [...Object.keys(WORLD), ...COMPARE, ...TIPS];
  const r = await post(key, prompt(day, scope), SCHEMA, domains, MAX_SEARCH, MAX_FETCH, call);
  return { deals: r.data.deals, ev: r.ev, cost: r.cost };
}

const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const write = (f, d) => fs.writeFileSync(f, JSON.stringify(d, null, 1) + '\n');

export async function main(call = fetch, now = new Date()) {
  const limit = Number(process.env.MONTHLY_LIMIT_USD || 99), day = today(now), mon = day.slice(0, 7);
  const key = process.env.ANTHROPIC_FEDERATION_RULE_ID && process.env.ACTIONS_ID_TOKEN_REQUEST_URL ? keyless() : process.env.ANTHROPIC_API_KEY;
  if (!key) { console.log('Claude API 연결 정보가 없어 쉽니다'); return; }
  const st = read('state.json', { spend: {}, history: {} }), old = read('deals.json', { deals: [] });
  const spent = st.spend[mon] || 0;
  if (spent >= limit) { console.log(`이번 달 한도 $${limit}에 닿아 쉽니다 ($${spent.toFixed(2)})`); return; }
  // 07시, 18시는 국내 업체, 12시, 23시는 해외 업체 (한국시간)
  const hour = (now.getUTCHours() + 9) % 24;
  const scope = ['kr', 'world'].includes(process.env.SCOPE) ? process.env.SCOPE : (hour >= 10 && hour < 16) || hour >= 21 || hour < 4 ? 'world' : 'kr';
  let rates = st.rates || {};
  try { const x = await (await call('https://open.er-api.com/v6/latest/KRW')).json(); if (x.rates?.USD) rates = st.rates = x.rates; } catch { console.log('환율을 못 받아 지난 환율을 씁니다'); }
  let r;
  try { r = await ask(key, day, call, scope); } catch (e) { st.spend[mon] = +(spent + (e.cost || 0)).toFixed(4); write('state.json', st); throw e; }
  st.spend[mon] = +(spent + r.cost).toFixed(4);
  const ok = [];
  for (const d of r.deals) {
    const j = judge(d, r.ev, st.history, day, rates), krw = toKRW(d.price, d.currency, rates);
    console.log(j.drop ? `탈락 [${j.drop}]` : `통과 ${j.off}%`, d.title);
    if (!j.drop) ok.push(j);
    // 가격 기록 쌓기: 믿을 수 있는 판매처의 총액만, 하루 한 번
    if (d.key && krw >= 1000 && d.total_included && inList(d.url, Object.keys(SELLERS)) && r.ev.urls.has(norm(d.url))) {
      const h = st.history[d.key] ||= []; const same = h.find(x => x.d === day);
      if (same) same.p = Math.min(same.p, krw); else h.push({ d: day, p: krw });
      st.history[d.key] = h.slice(-120);
    }
  }
  // 이전 회차에서 통과한 것은 마감 전이고 24시간 이내에 본 것만 유지
  const stamp = now.toISOString(), seen = new Set(ok.map(x => x.url + x.key));
  ok.forEach(x => x.seen = stamp);
  const keep = (old.deals || []).filter(x => !seen.has(x.url + x.key) && now - new Date(x.seen) < 24 * 3600e3 && (!x.sale_end || x.sale_end >= day));
  write('deals.json', { updated: stamp, deals: [...ok, ...keep].sort((a, b) => b.off - a.off).slice(0, 40) });
  write('state.json', st);
  // 월별 가격 추세도 몇 곳씩 (한도가 남았을 때만)
  const dests = read('dests.json', []), tr = read('trends.json', { updated: '', dest: {} });
  if (dests.length && st.spend[mon] < limit) {
    const { trends } = await import('./trends.mjs'); let c = 0;
    try { const t = await trends(key, dests, tr.dest, day, call); c = t.cost; if (t.n) tr.updated = stamp; write('trends.json', tr); } catch (e) { c = e.cost || 0; console.log('추세 실패:', e.message); }
    st.spend[mon] = +(st.spend[mon] + c).toFixed(4); write('state.json', st);
  }
  console.log(`${scope === 'kr' ? '국내' : '해외'} 검색, 통과 ${ok.length}개, 이번 회 $${r.cost.toFixed(3)}, 이번 달 $${st.spend[mon].toFixed(2)}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e.message); process.exit(1); });
