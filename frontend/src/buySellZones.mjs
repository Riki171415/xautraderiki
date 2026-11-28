// Area BUY / SELL per timeframe mengikuti Hukum Busur COP TAH:
//  - JIKA UP   (Open N > Open B) → BUY LIMIT di S1, SL S2  → area BUY  = S2…S1 (utama)
//  - JIKA DOWN (Open N < Open B) → SELL LIMIT di R1, SL R2 → area SELL = R1…R2 (utama)
// Area sisi lain tetap ditampilkan sebagai area lawan arah JIKA (bukan perintah transaksi).
import {newsWindowStatus} from './zoneRegime.mjs';

export const ZONE_TF_LABELS={'1m':'M1','5m':'M5','15m':'M15','30m':'M30','1h':'H1','4h':'H4',market:'Market','1d':'Daily','1w':'Week','1M':'Month','3M':'Quarter','6M':'Semester','1Y':'Year'};
export const ZONE_PARENT_TFS={'15m':['1h','4h'],'30m':['4h','1d'],'1h':['4h','1d'],'4h':['1d','1w'],'1d':['1w','1M'],'1w':['1M']};
// Syarat lanjutan yang lolos uji walk-forward (train.netR > 0 && test.netR > base.test.netR && test.n >= 15).
export const ZONE_ADV_RULES={'15m':['calmVol','bos','noNews'],'1h':['adxTrend','bos','noNews'],'4h':['calmVol'],'1d':[],'1w':['calmVol','bos']};
export const ZONE_LADDER=['sup4','sup3','sup2','sup1','pivot','res1','res2','res3','res4'];
export const ZONE_KEY_LABEL={sup4:'S4',sup3:'S3',sup2:'S2',sup1:'S1',pivot:'PV',res1:'R1',res2:'R2',res3:'R3',res4:'R4'};
const TESTED_CANDIDATES={
 '15m':{BUY:['sup1'],SELL:['res1']},
 '1h':{BUY:['pivot','sup1'],SELL:['pivot','res1']},
 '4h':{BUY:['pivot','sup1'],SELL:['pivot','res1']},
 '1d':{BUY:['sup2','sup1'],SELL:['pivot','res1']},
 '1w':{BUY:['pivot','sup1'],SELL:['pivot','res1']},
};
const CONF_KEYS=['sup3','sup2','sup1','pivot','res1','res2','res3'];

const num=v=>v==null||v===''?NaN:Number(v);

export function evaluateZoneFilters(row,columns=[],session=null,{regime=null,now=Date.now(),rules=null}={}){
 const parents=ZONE_PARENT_TFS[row?.timeframe];
 if(!row?.available||!row.primary||!parents)return {tested:false,pass:false};
 const parentCols=parents.map(tf=>(columns||[]).find(c=>c?.timeframe===tf));
 const htfOk=parentCols.every(c=>{
  const on=num(c?.openN),ob=num(c?.openB);
  if(!Number.isFinite(on)||!Number.isFinite(ob))return false;
  const dir=on>ob?'UP':on<ob?'DOWN':'NEUTRAL';
  return dir===row.direction;
 });
 const sessionRequired=row.timeframe!=='1w';
 const sessionOk=sessionRequired?(session==='EROPA'||session==='USA'):true;
 const entry=row.primary==='BUY'?row.buy.entry:row.sell.entry;
 const stop=row.primary==='BUY'?row.buy.stop:row.sell.stop;
 const risk=Math.abs(entry-stop);
 const confOk=Number.isFinite(risk)&&risk>0&&parentCols.some(c=>c&&CONF_KEYS.some(k=>{
  const v=num(c[k]);
  return Number.isFinite(v)&&Math.abs(v-entry)<=0.15*risk;
 }));
 const tf=row.timeframe;
 const advRequired=Array.isArray(rules)?rules:(ZONE_ADV_RULES[tf]||[]);
 const calmVolOk=regime?.calmVol??null;
 const adxTrendOk=regime?.adxTrend??null;
 const bosOk=regime?.structure?regime.structure===row.direction:null;
 const news=newsWindowStatus(now);
 const newsOk=!news.blocked;
 const advChecks={calmVol:calmVolOk===true,adxTrend:adxTrendOk===true,bos:bosOk===true,noNews:newsOk};
 const advOk=advRequired.every(key=>advChecks[key]);

 let pass=false;
 if(tf==='1h'||tf==='4h'||tf==='1d')pass=htfOk&&sessionOk&&advOk;
 else if(tf==='1w')pass=htfOk&&advOk;
 else if(tf==='15m')pass=htfOk&&sessionOk&&confOk&&advOk;
 else if(tf==='30m')pass=false;
 return {
  tested:true,htfOk,sessionOk,sessionRequired,confOk,
  calmVolOk,adxTrendOk,adx:regime?.adx??null,rangeRatio:regime?.rangeRatio??null,
  structure:regime?.structure??null,bosOk,news,newsOk,
  advRequired,advOk,pass,parents,
 };
}

export function zoneForColumn(col,price,{tolerance=0}={}){
 const [openN,openB,r1,r2,s1,s2]=['openN','openB','res1','res2','sup1','sup2'].map(k=>num(col?.[k]));
 const tf=col?.timeframe;
 const label=ZONE_TF_LABELS[tf]||col?.label||tf;
 if(![openN,openB,r1,r2,s1,s2].every(Number.isFinite))return {timeframe:tf,label,available:false,status:'NO_DATA',text:'Data level belum tersedia'};
 const direction=openN>openB?'UP':openN<openB?'DOWN':'NEUTRAL';
 const primary=direction==='UP'?'BUY':direction==='DOWN'?'SELL':null;
 const tol=Math.max(0,Number(tolerance)||0);
 const buy={entry:s1,stop:s2,low:Math.min(s1,s2)-tol,high:Math.max(s1,s2)+tol,valid:s2<s1};
 const sell={entry:r1,stop:r2,low:Math.min(r1,r2)-tol,high:Math.max(r1,r2)+tol,valid:r2>r1};
 const base={timeframe:tf,label,available:true,direction,primary,buy,sell,price};
 if(!Number.isFinite(price))return {...base,status:'NO_PRICE',text:'Menunggu harga berjalan'};
 const inBuy=price>=buy.low&&price<=buy.high, inSell=price>=sell.low&&price<=sell.high;
 const distBuy=price-buy.high, distSell=sell.low-price;
 let status,text,tone;
 if(inBuy){status='IN_BUY';tone=primary==='BUY'?'buy':'caution';text=primary==='BUY'?'DI AREA BUY':'Di area buy · lawan JIKA';}
 else if(inSell){status='IN_SELL';tone=primary==='SELL'?'sell':'caution';text=primary==='SELL'?'DI AREA SELL':'Di area sell · lawan JIKA';}
 else if(price<buy.low){status='BELOW_BUY';tone='caution';text='Area buy ditembus (di bawah S2)';}
 else if(price>sell.high){status='ABOVE_SELL';tone='caution';text='Area sell ditembus (di atas R2)';}
 else{
  status='BETWEEN';tone='wait';
  text=primary==='BUY'?'Tunggu turun ke area BUY':primary==='SELL'?'Tunggu naik ke area SELL':'JIKA netral · tunggu arah';
 }
 return {...base,status,tone,text,distanceToBuy:distBuy>0?distBuy:0,distanceToSell:distSell>0?distSell:0};
}

export function testedAreaForColumn(row,col,filter,{tolerance=0,decimals=null}={}){
 const candidates=TESTED_CANDIDATES[row?.timeframe]?.[row?.primary];
 const openN=num(col?.openN);
 if(!candidates||!row?.available||!row.primary||!Number.isFinite(openN))return null;
 const side=row.primary,buy=side==='BUY',tol=Math.max(0,Number(tolerance)||0);
 const fmt=v=>decimals!=null?v.toFixed(decimals):String(Number(v.toFixed(3)));
 for(const entryKey of candidates){
  const idx=ZONE_LADDER.indexOf(entryKey);
  const tpKey=buy?ZONE_LADDER[idx+1]:ZONE_LADDER[idx-1];
  const slKey=buy?ZONE_LADDER[idx-1]:ZONE_LADDER[idx+1];
  const entry=num(col?.[entryKey]),tp=num(col?.[tpKey]),sl=num(col?.[slKey]);
  if(![entry,tp,sl].every(Number.isFinite))continue;
  const ordered=buy?(sl<entry&&entry<tp&&entry<openN):(sl>entry&&entry>tp&&entry>openN);
  if(!ordered)continue;
  const low=Math.min(entry,sl)-tol,high=Math.max(entry,sl)+tol;
  const inArea=Number.isFinite(row.price)&&row.price>=low&&row.price<=high;
  const passed=Boolean(filter?.pass);
  const entryLabel=ZONE_KEY_LABEL[entryKey],tpLabel=ZONE_KEY_LABEL[tpKey],slLabel=ZONE_KEY_LABEL[slKey];
  const badge=passed?(buy?'BUY UJI ✓':'SELL UJI ✓'):(buy?'AREA BUY':'AREA SELL');
  const detail=`${row.label} ${side} ${entryLabel} (${fmt(entry)}) · TP ${tpLabel} (${fmt(tp)}) · SL ${slLabel} (${fmt(sl)}) · ${passed?'lolos filter':'tunggu filter'}`;
  return {side,entryKey,entryLabel,entry,tpKey,tpLabel,tp,slKey,slLabel,sl,low,high,passed,inArea,badge,detail};
 }
 return null;
}

export function buySellZones(columns=[],price,options={}){
 const now=options.now??Date.now();
 const zoneRegime=options.zoneRegime||null;
 const rows=(columns||[]).map(c=>{
  const r=zoneForColumn(c,price,options);
  const filter=evaluateZoneFilters(r,columns,options.session??null,{regime:zoneRegime?.[r.timeframe]??null,now,rules:options.rules??null});
  const testedArea=testedAreaForColumn(r,c,filter,options);
  return {...r,filter,testedArea};
 });
 const ready=rows.filter(r=>r.available&&r.status!=='NO_PRICE');
 const summary={
  inBuy:ready.filter(r=>r.status==='IN_BUY').map(r=>r.label),
  inSell:ready.filter(r=>r.status==='IN_SELL').map(r=>r.label),
  passed:ready.filter(r=>r.filter?.pass).map(r=>r.label),
  news:newsWindowStatus(now),
  buyBias:ready.filter(r=>r.primary==='BUY').length,
  sellBias:ready.filter(r=>r.primary==='SELL').length,
  total:ready.length,
 };
 return {rows,summary};
}

// Ringkasan backtest (docs/backtest_buy_sell_zones.mjs) untuk satu TF, menurut sisi utama JIKA.
// Statistik hanya berlaku untuk instrumen yang diuji (XAUUSD Exness).
export function historicalHint(stats,primary){
 if(!stats)return null;
 const pick=primary==='SELL'?stats.sell:primary==='BUY'?stats.buy:null;
 const ses=stats.bestSession&&stats.bestSession.netR>0?stats.bestSession:null;
 return {
  side:primary,level:pick?.level??null,winRate:pick?.winRate??null,netR:pick?.netR??null,entries:pick?.entries??0,
  verdict:pick?.verdict??null,edge:pick?.verdict==='UNGGUL'||pick?.verdict==='TIPIS',
  session:ses?.session??null,sessionNetR:ses?.netR??null,worstSession:stats.worstSession?.netR<0?stats.worstSession.session:null,
  period:`${stats.from?.slice(0,7)} – ${stats.to?.slice(0,7)}`,path:stats.path,
 };
}
