// 어느 특가 페이지가 프로그램으로 읽히는지 확인. robots.txt가 막은 곳은 열지 않는다.
const UA='TapTripBot/0.1 (+https://github.com/iminia2/taptrip-deals)';
const urls=`https://www.ttang.com/ttangair/search/discount/index.do
https://mm.ttang.com/ttangair/index.do
https://mm.ttang.com/product/pkg/index.do
https://fly.ybtour.co.kr/booking/findDiscountAir.lts?efcTpCode=INV&efcCode=INV
https://big.hanatour.com/v2/airline
https://www.hanatour.com/mma/smn/EX00000021
https://www.modetour.com/
https://www.verygoodtour.com/
https://www.jejuair.net/ko/event/event.do
https://www.jinair.com/promotion/nowLeave
https://www.twayair.com/app/promotion/event/being
https://www.eastarjet.com/newstar/PGWIB00001
https://www.airbusan.com/content/common/flynjoy/flyNEvent/
https://flyairseoul.com/
https://www.airpremia.com/
https://www.myrealtrip.com/
https://www.hotelscombined.co.kr/flight-routes/Seoul-SEL/Fukuoka-FUK.ksp
https://www.kayak.co.kr/flight-routes/Seoul-SEL/Fukuoka-FUK
https://www.skyscanner.co.kr/routes/sela/fuk/seoul-to-fukuoka.html
https://www.secretflying.com/feed/
https://www.trip.com/flights/seoul-to-fukuoka/airfares-sel-fuk/
https://www.flypeach.com/kr
https://www.klook.com/ko/promo/`.split('\n');
const get=async u=>{const r=await fetch(u,{headers:{'user-agent':UA,'accept-language':'ko'},redirect:'follow',signal:AbortSignal.timeout(20000)});return{s:r.status,t:await r.text(),u:r.url}};
function allowed(txt,path){const g=[];let cur=null,last='';for(let l of txt.split(/\r?\n/)){l=l.replace(/#.*/,'').trim();const m=/^([\w-]+)\s*:\s*(.*)$/.exec(l);if(!m)continue;const k=m[1].toLowerCase(),v=m[2];if(k==='user-agent'){if(last!=='user-agent')g.push(cur={a:[],r:[]});cur.a.push(v.toLowerCase())}else if(cur&&(k==='allow'||k==='disallow')&&v)cur.r.push([k,v]);last=k}
 const rs=g.filter(x=>x.a.includes('*')).flatMap(x=>x.r);let best=['allow',''];for(const[k,v]of rs){const re=new RegExp('^'+v.replace(/[.+?^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/\\\$$/,'$'));if(re.test(path)&&(v.length>best[1].length||(v.length===best[1].length&&k==='allow')))best=[k,v]}return best}
for(const u of urls){const x=new URL(u);let rb='없음';try{const r=await get(x.origin+'/robots.txt');if(r.s===200&&!/<html/i.test(r.t)){const b=allowed(r.t,x.pathname+x.search);rb=b.join(' ')||'허용';if(b[0]==='disallow'){console.log('막음 ',u,rb);continue}}else rb='robots '+r.s;if(r.s>=500||r.s===403){console.log('보류 ',u,rb);continue}}catch(e){console.log('실패 ',u,e.cause?.code||e.message);continue}
 try{const r=await get(u);const t=r.t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');const p=t.match(/\d{1,3}(,\d{3})+\s*원?|₩\s*[\d,]+/g)||[];const raw=(r.t.match(/"[\w]*(?:price|amt|fare)[\w]*"\s*:\s*"?\d{4,}/gi)||[]);console.log('열림 ',r.s,u,rb,'본문',t.length,'가격',p.length,'데이터',raw.length,'|',p.slice(0,4).join(' '),'|',raw.slice(0,3).join(' '));}catch(e){console.log('실패 ',u,e.cause?.code||e.message)}}
