// Backtest v2: filter peningkat akurasi + walk-forward.
// Jalankan: node docs/backtest_zone_filters.mjs  (butuh docs/zone-history-*.json dari export_zone_history.py)
// Filter yang diuji: konfluensi level TF besar, JIKA TF besar searah, konfirmasi close, sesi EROPA/USA.
// Exit yang diuji: next (TP level berikutnya), busur (TP dua level), partial (50% di level berikutnya, sisa ke dua level, SL ke BE).
// Walk-forward: kombinasi dipilih di 60% data awal (TRAIN) lalu dinilai di 40% data akhir (TEST) yang tidak ikut dipilih.
import fs from 'node:fs';
import {createRequire} from 'node:module';
const {calcRSMatrix}=createRequire(import.meta.url)('../backend/rule_engine.js');
const load=tf=>JSON.parse(fs.readFileSync(new URL(`./zone-history-${tf}.json`,import.meta.url))).bars.map(b=>({t:b.time*1000,open:b.open,high:b.high,low:b.low,close:b.close}));
const SPREAD=0.24;
const H1_REAL_FROM=Date.UTC(2017,2,1);
function aggregate(bars,ms){const out=[];for(const b of bars){const t=Math.floor(b.t/ms)*ms,last=out.at(-1);if(last&&last.t===t){last.high=Math.max(last.high,b.high);last.low=Math.min(last.low,b.low);last.close=b.close;}else out.push({t,open:b.open,high:b.high,low:b.low,close:b.close});}return out;}
const m1=load('m1'),m5=load('m5'),h1=load('h1').filter(b=>b.t>=Date.UTC(2017,1,27));
const BARS={'15m':aggregate(m1,900000),'30m':aggregate(m1,1800000),'1h':load('h1'),'4h':load('h4'),'1d':load('d1'),'1w':load('w1'),'1M':load('mn1')};
const LABEL={'15m':'M15','30m':'M30','1h':'H1','4h':'H4','1d':'Daily','1w':'Week','1M':'Month'};
// [TF, jalur, minimal candle jalur per periode, TF besar untuk konfluensi & arah]
const PLANS=[
 ['15m',m1,10,['1h','4h']],
 ['30m',m1,20,['4h','1d']],
 ['1h',m5,10,['4h','1d']],
 ['4h',m5,40,['1d','1w']],
 ['1d',m5,200,['1w','1M']],
 ['1w',h1,70,['1M']],
];
const LADDER=['s4','s3','s2','s1','pivot','r1','r2','r3','r4'];
const NAME={s3:'S3',s2:'S2',s1:'S1',pivot:'PV',r1:'R1',r2:'R2',r3:'R3'};
const LEVELS={BUY:['pivot','s1','s2','s3'],SELL:['pivot','r1','r2','r3']};
const sessionOf=t=>{const h=new Date(t+7*3600000).getUTCHours();return h>=6&&h<14?'ASIA':h>=14&&h<20?'EROPA':h>=20||h<4?'USA':'TRANSISI';};
function lastAtOrBefore(bars,t){let lo=0,hi=bars.length-1,out=-1;while(lo<=hi){const m=(lo+hi)>>1;if(bars[m].t<=t){out=m;lo=m+1;}else hi=m-1;}return out;}
function lowerBound(bars,t){let lo=0,hi=bars.length;while(lo<hi){const m=(lo+hi)>>1;if(bars[m].t<t)lo=m+1;else hi=m;}return lo;}
function htfContext(tf,t){const bars=BARS[tf],i=lastAtOrBefore(bars,t);if(i<1)return null;const N=bars[i],B=bars[i-1];const rs=calcRSMatrix(B,{open:N.open},tf);if(!rs.available)return null;
 return {direction:N.open>B.open?'UP':N.open<B.open?'DOWN':'NEUTRAL',levels:['s3','s2','s1','pivot','r1','r2','r3'].map(k=>rs[k])};}

// Simulasi satu ide transaksi. confirm=true: setelah sentuhan, tunggu candle jalur menutup kembali di sisi level (BUY close > level) sebelum SL; entry di Close itu.
function simulate(path,side,level,tp1,tp2,sl,{confirm,exit}){
 const buy=side==='BUY';
 const hit=(b,p)=>buy?b.low<=p:b.high>=p, reach=(b,p)=>buy?b.high>=p:b.low<=p;
 let i=path.findIndex(b=>hit(b,level));if(i<0)return null;
 let entry=level,at=path[i].t,start=i;
 if(confirm){
  if(hit(path[i],sl))return null; // tembus sebelum konfirmasi: tidak masuk
  let j=i;while(j<path.length&&!(buy?path[j].close>level:path[j].close<level)){if(hit(path[j],sl))return null;j++;}
  if(j>=path.length)return null;
  entry=path[j].close;at=path[j].t;start=j+1;
  if(buy?entry>=tp1:entry<=tp1)return null;
 }else if(hit(path[i],sl))return {at,r:-1,risk:Math.abs(entry-sl)};
 const risk=Math.abs(entry-sl),R=p=>(buy?p-entry:entry-p)/risk;
 const target=exit==='busur'?tp2:tp1;
 let half=false,stop=sl;
 for(let j=start;j<path.length;j++){
  const b=path[j];
  if(hit(b,stop))return {at,r:half?0.5*R(tp1)+0.5*R(stop):R(stop),risk};
  if(exit==='partial'){
   if(!half&&reach(b,tp1)){half=true;stop=entry;if(reach(b,tp2))return {at,r:0.5*R(tp1)+0.5*R(tp2),risk};continue;}
   if(half&&reach(b,tp2))return {at,r:0.5*R(tp1)+0.5*R(tp2),risk};
  }else if(reach(b,target))return {at,r:R(target),risk};
 }
 const close=path.at(-1).close;return {at,r:half?0.5*R(tp1)+0.5*R(close):R(close),risk};
}

// Kumpulkan semua kandidat transaksi sekali, lalu tiap kombinasi filter cukup menyaring daftar ini.
const FILTERS=['conf','htf','confirm','session'];
const EXITS=['next','busur','partial'];
const trades=[];
for(const [tf,path,minPath,htfs] of PLANS){
 const bars=BARS[tf].filter(b=>b.t>=Math.max(path[0].t,H1_REAL_FROM));
 for(let i=1;i<bars.length-1;i++){
  const B=bars[i-1],N=bars[i],from=lowerBound(path,N.t),to=lowerBound(path,bars[i+1].t);
  if(to-from<minPath)continue;
  const rs=calcRSMatrix(B,{open:N.open},tf);if(!rs.available)continue;
  const dir=N.open>B.open?'UP':N.open<B.open?'DOWN':'NEUTRAL';if(dir==='NEUTRAL')continue;
  const side=dir==='UP'?'BUY':'SELL'; // hanya searah JIKA
  const ctx=htfs.map(h=>htfContext(h,N.t)).filter(Boolean);
  const htfOk=ctx.length===htfs.length&&ctx.every(c=>c.direction===dir);
  const segment=path.slice(from,to);
  for(const lvl of LEVELS[side]){
   const k=LADDER.indexOf(lvl),dn=k-1,up=k+1;
   const level=rs[lvl],tp1=side==='BUY'?rs[LADDER[up]]:rs[LADDER[dn]],tp2=side==='BUY'?rs[LADDER[up+1]]:rs[LADDER[dn-1]],sl=side==='BUY'?rs[LADDER[dn]]:rs[LADDER[up]];
   if(![level,tp1,tp2,sl].every(Number.isFinite))continue;
   if(side==='BUY'?!(sl<level&&level<tp1&&tp1<tp2):!(sl>level&&level>tp1&&tp1>tp2))continue;
   if(side==='BUY'?N.open<=level:N.open>=level)continue;
   const tol=0.15*Math.abs(level-sl);
   const confOk=ctx.some(c=>c.levels.some(v=>Math.abs(v-level)<=tol));
   for(const confirm of [false,true])for(const exit of EXITS){
    const o=simulate(segment,side,level,tp1,tp2,sl,{confirm,exit});if(!o)continue;
    const ses=sessionOf(o.at);
    trades.push({tf,t:N.t,side,level:NAME[lvl],confirm,exit,conf:confOk,htf:htfOk,session:ses==='EROPA'||ses==='USA',ses,r:o.r,net:o.r-SPREAD/o.risk});
   }
  }
 }
}

const stat=list=>{const n=list.length;if(!n)return {n:0};const wins=list.filter(x=>x.net>0).length,sum=list.reduce((s,x)=>s+x.net,0);
 let peak=0,eq=0,dd=0;for(const x of [...list].sort((a,b)=>a.t-b.t)){eq+=x.net;peak=Math.max(peak,eq);dd=Math.max(dd,peak-eq);}
 return {n,winRate:+(100*wins/n).toFixed(1),netR:+(sum/n).toFixed(3),totalR:+sum.toFixed(1),maxDD:+dd.toFixed(1)};};
const combos=[];for(let mask=0;mask<16;mask++)combos.push(FILTERS.filter((_,i)=>mask&(1<<i)));
const MIN_TRAIN={'15m':40,'30m':30,'1h':60,'4h':40,'1d':12,'1w':15};
const report={};
for(const [tf] of PLANS){
 const all=trades.filter(x=>x.tf===tf);if(!all.length)continue;
 const times=[...new Set(all.map(x=>x.t))].sort((a,b)=>a-b),cut=times[Math.floor(times.length*0.6)];
 const rows=[];
 for(const level of ['PV','S1','S2','S3','R1','R2','R3','*'])for(const exit of EXITS)for(const f of combos){
  const pick=all.filter(x=>x.exit===exit&&(level==='*'||x.level===level)&&x.confirm===f.includes('confirm')&&(!f.includes('conf')||x.conf)&&(!f.includes('htf')||x.htf)&&(!f.includes('session')||x.session));
  const train=stat(pick.filter(x=>x.t<cut)),test=stat(pick.filter(x=>x.t>=cut));
  rows.push({level,exit,filters:f.join('+')||'tanpa filter',train,test,all:stat(pick)});
 }
 // Baseline = aturan lama (tanpa filter, exit next) per level.
 const base=rows.filter(r=>r.filters==='tanpa filter'&&r.exit==='next');
 // Pemilihan HANYA dari TRAIN: n cukup, netR train tertinggi. TEST dilihat setelahnya.
 const eligible=rows.filter(r=>r.train.n>=MIN_TRAIN[tf]);
 eligible.sort((a,b)=>b.train.netR-a.train.netR);
 const chosen=eligible.slice(0,5);
 // Efek tiap filter (semua level, exit next): rata-rata perubahan netR.
 const effect=Object.fromEntries(FILTERS.map(f=>{const w=rows.filter(r=>r.level==='*'&&r.exit==='next'&&r.filters===f),wo=rows.find(r=>r.level==='*'&&r.exit==='next'&&r.filters==='tanpa filter');return [f,{with:w[0]?.all,without:wo?.all}];}));
 const exitEffect=Object.fromEntries(EXITS.map(e=>[e,rows.find(r=>r.level==='*'&&r.exit===e&&r.filters==='tanpa filter')?.all]));
 report[tf]={label:LABEL[tf],from:new Date(times[0]).toISOString().slice(0,10),cut:new Date(cut).toISOString().slice(0,10),to:new Date(times.at(-1)).toISOString().slice(0,10),baseline:base,chosen,filterEffect:effect,exitEffect,rows};
}
const slimRow=r=>r&&{level:r.level,exit:r.exit,filters:r.filters,train:r.train,test:r.test};
const pickSummary=(rows,filters)=>{const r=rows.find(x=>x.level==='*'&&x.exit==='next'&&x.filters===filters);return r?{train:r.train,test:r.test,all:r.all}:null;};
const filterSummary={
 generatedAt:new Date().toISOString(),
 source:'MT5 Exness XAUUSDc',
 spread:SPREAD,
 timeframes:Object.fromEntries(Object.entries(report).map(([tf,r])=>[tf,{
  label:r.label,from:r.from,cut:r.cut,to:r.to,
  baseline:pickSummary(r.rows,'tanpa filter'),
  combos:Object.fromEntries(['htf','session','htf+session','conf+htf+session'].map(f=>[f,pickSummary(r.rows,f)]))
 }]))
};
fs.writeFileSync(new URL('../frontend/src/zoneFilterSummary.json',import.meta.url),JSON.stringify(filterSummary,null,1));
fs.writeFileSync(new URL('./zone-filter-backtest.json',import.meta.url),JSON.stringify({generatedAt:new Date().toISOString(),source:'MT5 Exness XAUUSDc',spread:SPREAD,method:{selection:'Kombinasi dipilih dari TRAIN (60% periode awal) berdasar netR; TEST (40% akhir) tidak ikut memilih',conf:'Level berjarak ≤ 15% risiko dari salah satu level PV/S1–S3/R1–R3 TF besar yang sedang berjalan',htf:'JIKA semua TF besar acuan searah',confirm:'Setelah sentuhan, candle jalur menutup kembali di sisi level sebelum SL; entry di Close itu',session:'Entry hanya pada sesi EROPA atau USA (WIB)',exits:'next = TP level berikutnya; busur = TP dua level; partial = 50% di level berikutnya, SL ke BE, sisa ke dua level'},
 report:Object.fromEntries(Object.entries(report).map(([tf,r])=>[tf,{...r,rows:undefined,chosen:r.chosen.map(slimRow),baseline:r.baseline.map(slimRow)}])),rows:Object.fromEntries(Object.entries(report).map(([tf,r])=>[tf,r.rows.filter(x=>x.all.n>0)]))},null,1));
for(const [tf,r] of Object.entries(report)){
 console.log(`== ${r.label} ${r.from}..${r.cut}..${r.to}`);
 const b=r.rows.find(x=>x.level==='*'&&x.exit==='next'&&x.filters==='tanpa filter');console.log('  baseline semua level/next: train',JSON.stringify(b.train),'test',JSON.stringify(b.test));
 for(const [f,v] of Object.entries(r.filterEffect))console.log('  +'+f.padEnd(8),'all',JSON.stringify(v.with));
 for(const [e,v] of Object.entries(r.exitEffect))console.log('  exit '+e.padEnd(8),JSON.stringify(v));
 for(const c of r.chosen)console.log('  PILIH',c.level,c.exit,c.filters.padEnd(28),'train',c.train.n,c.train.winRate+'%',c.train.netR,'| TEST',c.test.n,c.test.winRate+'%',c.test.netR);
}
