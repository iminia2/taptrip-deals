// 항공권 월별 가격 추세 수집. 가격 비교 사이트가 공개한 월별 평균만 적는다.
import { COMPARE, inList, norm, evidence, post } from './deals.mjs';
export const PER_RUN = 2, REFRESH_DAYS = 45;
const n = { type: 'integer' }, s = { type: 'string' };
const SCHEMA = { type: 'object', additionalProperties: false, required: ['routes'], properties: { routes: { type: 'array', items: { type: 'object', additionalProperties: false,
  required: ['id', 'months', 'lead_days', 'urls'], properties: { id: s, lead_days: n, urls: { type: 'array', items: s },
    months: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['month', 'price'], properties: { month: n, price: n } } } } } } } };
export const prompt = list => `서울에서 떠나는 왕복 항공권의 월별 평균 가격을 조사해 주세요.

노선: ${list.map(d => `${d.id} (${d.name}, ${d.country})`).join(', ')}
목적지가 여러 도시면 가장 많이 이용하는 공항 하나로 조사합니다.

카약, 호텔스컴바인, 스카이스캐너의 "서울 출발 ○○행 항공권" 페이지를 찾아 열고, 월별 평균 왕복 요금을 적습니다. 반대 방향(○○ 출발 서울행)이나 편도 가격은 쓰지 않습니다.
- months: 페이지에 금액이 나온 달만 적습니다(1인 왕복, 원화). 가장 싼 달과 비싼 달만 나와 있으면 그 두 달만 적습니다. 나머지를 짐작해서 채우지 않습니다.
- 여러 사이트의 숫자를 섞지 말고, 달이 가장 많이 나온 사이트 하나의 숫자만 씁니다.
- lead_days: "출발 며칠 전 예약이 싸다"는 안내가 있으면 그 날수, 없으면 0
- urls: 숫자를 본 페이지 주소
찾지 못한 노선은 months를 빈 배열로 둡니다.`;

export function pick(dests, data, day) {
  const age = d => data[d.id] ? (new Date(day) - new Date(data[d.id].tried)) / 864e5 : Infinity;
  return dests.filter(d => age(d) >= REFRESH_DAYS).slice(0, PER_RUN);
}
export function clean(r, ev, day) {
  const urls = r.urls.filter(u => inList(u, COMPARE) && ev.urls.has(norm(u)));
  if (!urls.length) return { tried: day };
  const text = urls.map(u => ev.pages[norm(u)] || '').join('');
  const months = {};
  for (const m of r.months) {
    if (!(m.month >= 1 && m.month <= 12) || !(m.price >= 30000 && m.price <= 10e6)) continue;
    if (text && !text.includes(String(m.price))) continue; // 열어 본 페이지에 없는 숫자는 버린다
    months[m.month] = m.price;
  }
  const v = Object.values(months);
  if (v.length < 2 || Math.max(...v) > Math.min(...v) * 6) return { tried: day };
  return { tried: day, at: day, months, lead: r.lead_days > 0 && r.lead_days < 300 ? r.lead_days : 0, src: urls[0] };
}
export async function trends(key, dests, data, day, call) {
  const list = pick(dests, data, day);
  if (!list.length) return { cost: 0, n: 0 };
  const r = await post(key, prompt(list), SCHEMA, COMPARE, 4, 5, call);
  let ok = 0;
  for (const d of list) {
    const x = r.data.routes.find(y => y.id === d.id), got = x ? clean(x, r.ev, day) : { tried: day };
    data[d.id] = got.months ? got : { ...(data[d.id] || {}), tried: day };
    if (got.months) ok++;
    console.log(`추세 ${d.name}: ${got.months ? Object.keys(got.months).length + '개월' : '못 찾음'}`);
  }
  return { cost: r.cost, n: ok };
}
