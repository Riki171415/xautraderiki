// Backtest area BUY/SELL COP TAH per timeframe dan per sesi trading.
// Data: MT5 Exness XAUUSDc (docs/exness-support-audit-*.json). Jalankan: node docs/backtest_buy_sell_zones.mjs
// Level dihitung dengan calcRSMatrix aplikasi dari OHLC periode B + Open periode N (tanpa melihat masa depan).
// Jalur harga dalam periode memakai candle lebih kecil secara kronologis (H1 untuk H4–Month, M1 untuk M15–H1).
import fs from 'node:fs';
import {createRequire} from 'node:module';
const {calcRSMatrix}=createRequire(import.meta.url)('../backend/rule_engine.js');
const load=tf=>JSON.parse(fs.readFileSync(new URL(`./zone-history-${tf}.json`,import.meta.url))).bars.map(b=>({t:b.time*1000,open:b.open,high:b.high,low:b.low,close:b.close}));

const H1_REAL_FROM=Date.UTC(2017,2,1); // sebelum ini arsip H1 broker belum per jam
const h1=load('h1').filter(b=>b.t>=Date.UTC(2017,1,27));
const m1=load('m1'), m5=load('m5');
function aggregate(bars,ms){const out=[];for(const b of bars){const t=Math.floor(b.t/ms)*ms,last=out.at(-1);if(last&&last.t===t){last.high=Math.max(last.high,b.high);last.low=Math.min(last.low,b.low);last.close=b.close;last.n++;}else out.push({t,open:b.open,high:b.high,low:b.low,close:b.close,n:1});}return out;}
const since=(bars,t)=>bars.filter(b=>b.t>=t);

// [id, kunci rumus TF, label, candle periode, jalur harga, minimal candle jalur]
// Versi utama memakai jalur halus (M1/M5). H4/Daily juga diuji 10 tahun dengan jalur H1 (lebih kasar → dilaporkan sebagai rentang).
const plans=[
 ['15m','15m','M15',aggregate(m1,900000),m1,10],
 ['30m','30m','M30',aggregate(m1,1800000),m1,20],
 ['1h','1h','H1',since(load('h1'),m1[0].t),m1,40],
 ['4h','4h','H4',since(load('h4'),m5[0].t),m5,30],
 ['1d','1d','Daily',since(load('d1'),m5[0].t),m5,180],
 ['4h_10y','4h','H4 10th',since(load('h4'),H1_REAL_FROM),h1,3],
 ['1d_10y','1d','Daily 10th',since(load('d1'),H1_REAL_FROM),h1,15],
 ['1w','1w','Week',since(load('w1'),H1_REAL_FROM),h1,70],
 ['1M','1M','Month',since(load('mn1'),H1_REAL_FROM),h1,300],
];

const LADDER=['s4','s3','s2','s1','pivot','r1','r2','r3','r4'];
const NAME={s4:'S4',s3:'S3',s2:'S2',s1:'S1',pivot:'PV',r1:'R1',r2:'R2',r3:'R3',r4:'R4'};
const BUY_LEVELS=['pivot','s1','s2','s3'], SELL_LEVELS=['pivot','r1','r2','r3'];
export function sessionOf(t){const h=new Date(t+7*3600000).getUTCHours();return h>=6&&h<14?'ASIA':h>=14&&h<20?'EROPA':h>=20||h<4?'USA':'TRANSISI';}
const wibHour=t=>new Date(t+7*3600000).getUTCHours();
function lowerBound(bars,t){let lo=0,hi=bars.length;while(lo<hi){const m=(lo+hi)>>1;if(bars[m].t<t)lo=m+1;else hi=m;}return lo;}

// Simulasi limit order: entry pada sentuhan pertama, TP = level berikutnya searah, SL = level berikutnya berlawanan.
// Konservatif: SL di candle entry atau TP+SL pada candle yang sama dihitung KALAH. Tidak kena keduanya → ditutup di Close periode.
function simulate(path,side,entry,tp,sl){
 const risk=Math.abs(entry-sl),reward=Math.abs(tp-entry);
 for(let i=0;i<path.length;i++){
  const b=path[i];
  const touched=side==='BUY'?b.low<=entry:b.high>=entry;
  if(!touched)continue;
  const at=b.t;
  const hitSl=x=>side==='BUY'?x.low<=sl:x.high>=sl, hitTp=x=>side==='BUY'?x.high>=tp:x.low<=tp;
  if(hitSl(b))return {at,result:'LOSS',r:-1,ambiguous:hitTp(b),rOpt:hitTp(b)?reward/risk:-1,risk};
  for(let j=i+1;j<path.length;j++){
   const c=path[j];
   if(hitSl(c))return {at,result:'LOSS',r:-1,ambiguous:hitTp(c),rOpt:hitTp(c)?reward/risk:-1,risk};
   if(hitTp(c))return {at,result:'WIN',r:reward/risk,risk};
  }
  const close=path.at(-1).close, pnl=side==='BUY'?close-entry:entry-close;
  return {at,result:'EXPIRED',r:pnl/risk,risk};
 }
 return null;
}

// Perkiraan biaya: median spread M5 XAUUSDc = 240 point = 0,24 USD per transaksi (komisi/slippage belum).
const SPREAD=0.24;
const blank=()=>({periods:0,entries:0,win:0,loss:0,expired:0,ambiguous:0,sumR:0,sumROpt:0,sumRisk:0});
const add=(s,o)=>{s.entries++;s[o.result==='WIN'?'win':o.result==='LOSS'?'loss':'expired']++;if(o.ambiguous)s.ambiguous++;s.sumR+=o.r;s.sumROpt+=o.rOpt??o.r;s.sumRisk+=o.risk;};
// avgR = konservatif (candle ambigu = kalah); avgROptimis = candle ambigu = menang. Hasil sebenarnya di antara keduanya.
const finish=s=>({...s,sumR:undefined,sumROpt:undefined,sumRisk:undefined,avgRisk:s.entries?+(s.sumRisk/s.entries).toFixed(3):null,netR:s.entries?+((s.sumR-SPREAD*s.entries/Math.max(1e-9,s.sumRisk/s.entries))/s.entries).toFixed(3):null,winRate:s.win+s.loss?+(100*s.win/(s.win+s.loss)).toFixed(1):null,touchRate:s.periods?+(100*s.entries/s.periods).toFixed(1):null,avgR:s.entries?+(s.sumR/s.entries).toFixed(3):null,avgROptimis:s.entries?+(s.sumROpt/s.entries).toFixed(3):null});

const results={};
for(const [id,tf,label,bars,path,minPath] of plans){
 // Uji stabilitas: paruh pertama (dev) vs paruh kedua (cmp) periode yang punya jalur harga.
 const usable=bars.filter((b,i)=>i>0&&i<bars.length-1&&lowerBound(path,bars[i+1].t)-lowerBound(path,b.t)>=minPath);
 const SPLIT=usable.length?usable[Math.floor(usable.length/2)].t:Infinity;
 const levelStats={}, sessionStats={}, hourStats={};
 const key=(...p)=>p.join('|');
 const get=(store,k)=>store[k]||(store[k]=blank());
 let usedPeriods=0;
 for(let i=1;i<bars.length-1;i++){
  const B=bars[i-1],N=bars[i],end=bars[i+1].t;
  const from=lowerBound(path,N.t),to=lowerBound(path,end);
  if(to-from<minPath)continue;
  const rs=calcRSMatrix(B,{open:N.open},tf);if(!rs.available)continue;
  usedPeriods++;
  const segment=path.slice(from,to);
  const direction=N.open>B.open?'UP':N.open<B.open?'DOWN':'NEUTRAL';
  const era=N.t<SPLIT?'dev':'cmp';
  for(const side of ['BUY','SELL']){
   for(const lvl of side==='BUY'?BUY_LEVELS:SELL_LEVELS){
    const k=LADDER.indexOf(lvl),entry=rs[lvl],up=rs[LADDER[k+1]],down=rs[LADDER[k-1]];
    if(!(down<entry&&entry<up))continue; // urutan anomali: dilewati, tidak ditukar
    if(side==='BUY'?N.open<=entry:N.open>=entry)continue; // limit harus di sisi yang benar dari Open
    const align=direction==='NEUTRAL'?'NETRAL':(side==='BUY')===(direction==='UP')?'SEARAH':'LAWAN';
    const tp=side==='BUY'?up:down, sl=side==='BUY'?down:up;
    for(const filter of ['SEMUA',align]){for(const e of ['all',era])get(levelStats,key(side,NAME[lvl],filter,e)).periods++;}
    const o=simulate(segment,side,entry,tp,sl);if(!o)continue;
    for(const filter of ['SEMUA',align])for(const e of ['all',era])add(get(levelStats,key(side,NAME[lvl],filter,e)),o);
    const ses=sessionOf(o.at);
    for(const f of ['SEMUA',align]){add(get(sessionStats,key(ses,side,f,'all')),o);add(get(sessionStats,key(ses,side,f,era)),o);add(get(sessionStats,key(ses,'ALL',f,'all')),o);add(get(sessionStats,key(ses,'ALL',f,era)),o);}
    if(align==='SEARAH')add(get(hourStats,String(wibHour(o.at)).padStart(2,'0')),o);
   }
  }
 }
 const unpack=store=>Object.entries(store).map(([k,s])=>{const [a,b,c,d]=k.split('|');return {k:[a,b,c,d],...finish(s)};});
 results[id]={label,timeframe:tf,path:path===m1?'M1':path===m5?'M5':'H1',split:new Date(SPLIT).toISOString().slice(0,10),periods:usedPeriods,from:new Date(usable[0]?.t??bars[1].t).toISOString().slice(0,10),to:new Date(usable.at(-1)?.t??bars.at(-2).t).toISOString().slice(0,10),
  levels:unpack(levelStats).map(({k,...s})=>({side:k[0],level:k[1],filter:k[2],era:k[3],...s})),
  sessions:unpack(sessionStats).map(({k,...s})=>({session:k[0],side:k[1],filter:k[2],era:k[3],...s})),
  hours:unpack(hourStats).map(({k,...s})=>({hourWib:k[0],...s})).sort((a,b)=>a.hourWib.localeCompare(b.hourWib))};
}

// Ringkasan "terbaik": filter SEARAH JIKA, minimal sampel, diurutkan avgR (expectancy) lalu win rate,
// dan harus tetap positif pada kedua periode (pengembangan & pembanding) bila tersedia.
const MIN={'15m':40,'30m':30,'1h':25,'4h':60,'1d':25,'4h_10y':150,'1d_10y':80,'1w':30,'1M':15};
const summary={};
for(const [tf,r] of Object.entries(results)){
 const stableOf=(rows,match)=>{const dev=rows.find(y=>match(y)&&y.era==='dev'),cmp=rows.find(y=>match(y)&&y.era==='cmp');
  return {stable:(!!dev&&dev.entries>=8&&dev.avgR>0)&&(!!cmp&&cmp.entries>=8&&cmp.avgR>0),devAvgR:dev?.avgR??null,cmpAvgR:cmp?.avgR??null};};
 const pick=(side)=>{
  const rows=r.levels.filter(x=>x.side===side&&x.filter==='SEARAH'&&x.era==='all'&&x.entries>=MIN[tf]);
  const scored=rows.map(x=>({...x,...stableOf(r.levels,y=>y.side===side&&y.level===x.level&&y.filter==='SEARAH')}));
  scored.sort((a,b)=>(b.stable-a.stable)||(b.netR-a.netR)||(b.winRate-a.winRate));
  return scored[0]||null;
 };
 const ses=r.sessions.filter(x=>x.side==='ALL'&&x.filter==='SEARAH'&&x.era==='all'&&x.entries>=MIN[tf])
  .map(x=>({...x,...stableOf(r.sessions,y=>y.session===x.session&&y.side==='ALL'&&y.filter==='SEARAH')}))
  .sort((a,b)=>(b.stable-a.stable)||(b.netR-a.netR)||(b.winRate-a.winRate));
 summary[tf]={label:r.label,timeframe:r.timeframe,path:r.path,from:r.from,to:r.to,periods:r.periods,buy:pick('BUY'),sell:pick('SELL'),bestSession:ses[0]||null,worstSession:[...ses].sort((a,b)=>a.netR-b.netR)[0]||null,sessions:ses};
}

const out={generatedAt:new Date().toISOString(),source:'MT5 Exness XAUUSDc',method:{levels:'calcRSMatrix aplikasi, OHLC B + Open N',entry:'Limit pada sentuhan pertama level; BUY hanya bila level < Open N, SELL bila level > Open N',exit:'TP = level berikutnya searah (mis. BUY S1 → PV), SL = level berikutnya berlawanan (BUY S1 → S2); kedua tersentuh di candle sama = KALAH; tidak kena keduanya = tutup di Close periode',metrics:'winRate = menang/(menang+kalah); avgR = rata-rata hasil per entry dalam satuan risiko (1R = jarak entry–SL); touchRate = entry/periode yang memenuhi syarat',sessions:'Sesi diambil dari jam candle entry (WIB): ASIA 06–14, EROPA 14–20, USA 20–04, TRANSISI 04–06',costs:'avgR/winRate tanpa biaya; netR = avgR dikurangi spread median 0,24 USD dibagi risiko rata-rata. Komisi & slippage belum dihitung',split:'Stabil = avgR positif pada paruh pertama DAN paruh kedua periode uji (masing-masing ≥8 entry)',paths:'M15–H1 jalur M1 (~3 bulan), H4/Daily jalur M5 (~1,4 tahun), H4/Daily 10 tahun & Week/Month jalur H1'},summary,results};
fs.writeFileSync(new URL('./buy-sell-zone-backtest.json',import.meta.url),JSON.stringify(out,null,1));
// Ringkasan ringan untuk ditampilkan aplikasi.
const verdict=x=>!x?null:x.netR>0.05&&x.stable?'UNGGUL':x.netR>0&&x.stable?'TIPIS':'TIDAK UNGGUL';
const slimLevel=x=>x&&{level:x.level,winRate:x.winRate,avgR:x.avgR,netR:x.netR,avgRisk:x.avgRisk,avgROptimis:x.avgROptimis,entries:x.entries,devAvgR:x.devAvgR,cmpAvgR:x.cmpAvgR,stable:x.stable,verdict:verdict(x)};
const slimSes=x=>x&&{session:x.session,winRate:x.winRate,avgR:x.avgR,netR:x.netR,avgROptimis:x.avgROptimis,entries:x.entries,stable:x.stable};
const slimOf=s=>({label:s.label,path:s.path,from:s.from,to:s.to,periods:s.periods,
 buy:slimLevel(s.buy),sell:slimLevel(s.sell),bestSession:slimSes(s.bestSession),worstSession:slimSes(s.worstSession),sessions:s.sessions.map(slimSes)});
const slim=Object.fromEntries(Object.entries(summary).filter(([id])=>!id.endsWith('_10y')).map(([id,s])=>[id,{...slimOf(s),tenYear:summary[`${id}_10y`]?slimOf(summary[`${id}_10y`]):null}]));
fs.writeFileSync(new URL('../frontend/src/zoneBacktestSummary.json',import.meta.url),JSON.stringify({generatedAt:out.generatedAt,source:out.source,costs:out.method.costs,timeframes:slim},null,1));
for(const [tf,s] of Object.entries(summary))console.log(tf.padEnd(7),s.path,`n=${s.periods}`,'| BUY',s.buy?`${s.buy.level} wr ${s.buy.winRate}% R ${s.buy.avgR}/${s.buy.avgROptimis} n ${s.buy.entries} ${s.buy.stable?'stabil':'-'} (${s.buy.devAvgR}|${s.buy.cmpAvgR})`:'—','| SELL',s.sell?`${s.sell.level} wr ${s.sell.winRate}% R ${s.sell.avgR}/${s.sell.avgROptimis} n ${s.sell.entries} ${s.sell.stable?'stabil':'-'} (${s.sell.devAvgR}|${s.sell.cmpAvgR})`:'—','| sesi',s.sessions.map(x=>`${x.session} ${x.avgR}${x.stable?'*':''}`).join(' '));






