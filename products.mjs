// 마이리얼트립이 공개한 공식 검색(MCP)으로 여행지별 투어·입장권과 숙소를 모아 products.json을 만든다.
// 한 번에 오래된 여행지부터 N곳씩. 분당 요청 제한을 지키려고 천천히 부른다.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const URL_ = 'https://mcp-servers.myrealtrip.com/mcp', wait = ms => new Promise(r => setTimeout(r, ms));
const GENERIC = new Set('시내 투어 야경 시장 해변 거리 공원 체험 맛집 카페 산책 온천 저녁 아침 점심 시티투어 버스 당일 반나절 하루 쇼핑 마사지 케이블카 유람선 크루즈 전망대 박물관 미술관 호수 바다 섬 등산 트레킹 서핑 스노클링 다이빙 입장 티켓 먹거리 자유 축제 드라이브 일몰 일출 스키 호핑투어 동굴 성당 사원 궁전 구시가 올드타운 디너 와인 쿠킹 클래스 요트 카약 낚시 골프 스파 리조트 호텔 도시 남부 북부 여름 겨울 자연 국립공원'.split(' '));
const FOREIGN = ['광저우', '황산', '선전', '중국', '일본', '베트남', '태국', '필리핀', '유럽', '미국'];
const uniq = a => [...new Set(a)];
export function tokens(spot){
  const name = uniq(spot.name.split(/[ ()·,]+/).filter(w => w.length >= 2 && !GENERIC.has(w)));
  const exp = uniq(spot.exp.flatMap(n => n.split(/[ ()·,+~\/]+/)).filter(w => w.length >= 3 && !GENERIC.has(w) && !/[0-9]|월$|투어$|체험$|시장$/.test(w)));
  return {name, exp};
}
export function relevant(title, spot, others){
  const {name, exp} = tokens(spot), own = name.some(w => title.includes(w));
  if(name.some(w => new RegExp(w + '\\s*(출발|왕복|발 )').test(title)) && others.some(w => title.includes(w))) return false; // 다른 곳으로 떠나는 상품
  if(!spot.intl && FOREIGN.some(w => title.includes(w))) return false;
  if(own) return true;
  if(others.some(w => title.includes(w))) return false;
  return exp.some(w => title.includes(w));
}
export const won = s => +(String(s).match(/([\d,]+)원/) || [, '0'])[1].replace(/,/g, '');
// 화면용 목록(ListView)에서 상품을 꺼낸다
export function parseList(text){
  let j; try { j = JSON.parse(text); } catch { return []; }
  if(j.stays) return j.stays.map(s => ({t: s.name, s: s.description, p: won(s.additionalPrice || s.price), r: +s.rating || 0, n: +String(s.reviewCount).replace(/\D/g, '') || 0, img: s.thumbnailUrl, u: 'https://accommodation.myrealtrip.com/union/products/' + s.gid}));
  return (j.widget?.children || []).map(it => {
    const o = {t: '', p: 0, r: 0, n: 0, img: '', u: it.onClickAction?.payload?.target?.url || ''};
    (function walk(x){ if(!x) return; if(x.type === 'Image' && !o.img) o.img = x.src; if(x.type === 'Text'){ const v = String(x.value); const m = v.match(/⭐\s*([\d.]+)\s*\(([\d,]+)\)/); if(m){ o.r = +m[1]; o.n = +m[2].replace(/,/g, ''); } else if(/원/.test(v) && won(v) && !o.p && o.t) o.p = won(v); else if(!o.t) o.t = v; } (x.children || []).forEach(walk); })(it);
    return o;
  });
}
const clean = l => { const seen = new Set(); return l.filter(x => x.t && x.p > 0 && /^https:\/\/([a-z-]+\.)?myrealtrip\.com\//.test(x.u) && /^https:\/\//.test(x.img) && !seen.has(x.u) && seen.add(x.u)); };
const short = x => ({...x, t: x.t.replace(/\s+/g, ' ').slice(0, 90), u: x.u.split('?')[0]});

let sid;
async function rpc(method, params, id = 1){
  const r = await fetch(URL_, {method: 'POST', signal: AbortSignal.timeout(40000), headers: {'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(sid ? {'mcp-session-id': sid} : {})}, body: JSON.stringify({jsonrpc: '2.0', ...(id ? {id} : {}), method, params})});
  sid = r.headers.get('mcp-session-id') || sid;
  const t = await r.text(); if(!t) return {};
  return JSON.parse(t.startsWith('{') ? t : t.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5)).join(''));
}
async function call(name, args){
  for(let i = 0; i < 4; i++){
    await wait(6500);
    const j = await rpc('tools/call', {name, arguments: args}, 2);
    if(j.code === 'RATE_LIMITED'){ await wait(((j.retryAfter || 60) + 2) * 1000); continue; }
    if(!j.result || j.result.isError) throw new Error(JSON.stringify(j).slice(0, 200));
    return (j.result.content || []).map(c => c.text || '').join('');
  }
  throw new Error('요청 제한');
}
async function main(){
  const N = +process.env.BATCH || 30, spots = JSON.parse(fs.readFileSync('spots.json', 'utf8'));
  const out = fs.existsSync('products.json') ? JSON.parse(fs.readFileSync('products.json', 'utf8')) : {dest: {}};
  const names = new Map(spots.map(s => [s.id, tokens(s).name]));
  const d0 = new Date(Date.now() + 33 * 3600e3 + 40 * 864e5), iso = d => d.toISOString().slice(0, 10), a = iso(d0), b = iso(new Date(+d0 + 864e5));
  const todo = [...spots].sort((x, y) => (out.dest[x.id]?.at || '').localeCompare(out.dest[y.id]?.at || '')).slice(0, N);
  await rpc('initialize', {protocolVersion: '2025-03-26', capabilities: {}, clientInfo: {name: '1mtrip', version: '1.0'}});
  let fail = 0;
  for(const s of todo){
    const mine = names.get(s.id), others = uniq([...names].filter(([k]) => k !== s.id).flatMap(x => x[1])).filter(w => !mine.some(m => m.includes(w) || w.includes(m)));
    const q = s.name.split(/ \(|·/)[0].trim();
    try {
      const tour = clean(parseList(await call('searchTnas', {query: q, perPage: 60}))).filter(x => relevant(x.t, s, others)).slice(0, 40).map(short);
      const stay = clean(parseList(await call('searchStays', {keyword: q, isDomestic: !s.intl, checkIn: a, checkOut: b, size: 20}))).filter(x => !x.r || x.r >= 3.5).slice(0, 10).map(short);
      out.dest[s.id] = {at: new Date().toISOString(), day: a, tour, stay};
      console.log(s.id, q, tour.length, stay.length); fail = 0;
    } catch(e){ console.log('실패', s.id, e.message); if(++fail >= 4) break; }
    out.updated = new Date().toISOString(); fs.writeFileSync('products.json', JSON.stringify(out));
  }
}
if(import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
