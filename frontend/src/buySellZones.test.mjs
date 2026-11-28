import {test} from 'node:test';import assert from 'node:assert/strict';import {zoneForColumn,buySellZones,historicalHint,evaluateZoneFilters,testedAreaForColumn} from './buySellZones.mjs';
const col=(o={})=>({timeframe:'4h',openN:'105',openB:'100',res1:'110',res2:'115',sup1:'95',sup2:'90',...o});
test('JIKA UP makes BUY primary at S2…S1 and flags price inside',()=>{const z=zoneForColumn(col(),93);assert.equal(z.primary,'BUY');assert.equal(z.status,'IN_BUY');assert.equal(z.text,'DI AREA BUY');assert.equal(z.buy.low,90);assert.equal(z.buy.high,95);});
test('JIKA DOWN makes SELL primary at R1…R2',()=>{const z=zoneForColumn(col({openN:'99'}),112);assert.equal(z.primary,'SELL');assert.equal(z.status,'IN_SELL');assert.equal(z.tone,'sell');});
test('zone against JIKA is a caution, not a primary signal',()=>{const z=zoneForColumn(col(),112);assert.equal(z.status,'IN_SELL');assert.equal(z.tone,'caution');});
test('between zones reports distance; tolerance widens zone',()=>{const z=zoneForColumn(col(),100);assert.equal(z.status,'BETWEEN');assert.equal(z.distanceToBuy,5);assert.equal(z.distanceToSell,10);assert.equal(zoneForColumn(col(),96,{tolerance:1}).status,'IN_BUY');});
test('broken zones and missing data are explicit',()=>{assert.equal(zoneForColumn(col(),80).status,'BELOW_BUY');assert.equal(zoneForColumn(col(),130).status,'ABOVE_SELL');assert.equal(zoneForColumn(col({sup2:null}),100).status,'NO_DATA');assert.equal(zoneForColumn(col(),NaN).status,'NO_PRICE');});
test('summary lists TFs in each area',()=>{const {summary}=buySellZones([col(),col({timeframe:'1h',openN:'99'})],93);assert.deepEqual(summary.inBuy,['H4','H1']);assert.equal(summary.buyBias,1);assert.equal(summary.sellBias,1);});
test('historicalHint follows JIKA side and hides losing sessions',()=>{const stats={from:'2025-07-08',to:'2026-11-27',path:'M5',buy:{level:'PV',winRate:44.7,netR:0.041,entries:710,verdict:'TIPIS'},sell:{level:'PV',winRate:48.9,netR:-0.01,entries:649,verdict:'TIDAK UNGGUL'},bestSession:{session:'EROPA',netR:-0.02},worstSession:{session:'ASIA',netR:-0.04}};
 const up=historicalHint(stats,'BUY');assert.equal(up.level,'PV');assert.equal(up.edge,true);assert.equal(up.session,null);assert.equal(up.worstSession,'ASIA');
 assert.equal(historicalHint(stats,'SELL').edge,false);assert.equal(historicalHint(null,'BUY'),null);});
test('evaluateZoneFilters enforces HTF+Session+walk-forward advanced rules per TF and never passes M30',()=>{
 const NORMAL_TIME=Date.UTC(2026,10,11,9,0); // Wed 09:00 UTC (Normal)
 const US_NEWS_TIME=Date.UTC(2026,10,10,13,0); // Tue 13:00 UTC (Rilis AS)
 const cols=[
  col({timeframe:'15m'}),
  col({timeframe:'30m'}),
  col({timeframe:'1h',sup1:'95.5'}), // within 0.15 * 5 = 0.75 of 95
  col({timeframe:'4h'}),
  col({timeframe:'1d'}),
  col({timeframe:'1w'}),
  col({timeframe:'1M'}),
 ];
 const goodRegime={
  '15m':{calmVol:true,adxTrend:false,adx:18,rangeRatio:1.0,structure:'UP'},
  '1h':{calmVol:false,adxTrend:true,adx:26,rangeRatio:2.1,structure:'UP'},
  '4h':{calmVol:true,adxTrend:false,adx:15,rangeRatio:1.1,structure:'DOWN'}, // BOS mismatch does not block H4
  '1w':{calmVol:true,adxTrend:false,adx:17,rangeRatio:0.9,structure:'UP'},
 };
 const eropa=buySellZones(cols,100,{session:'EROPA',now:NORMAL_TIME,zoneRegime:goodRegime});
 const asia=buySellZones(cols,100,{session:'ASIA',now:NORMAL_TIME,zoneRegime:goodRegime});
 const byTf=(res,tf)=>res.rows.find(r=>r.timeframe===tf).filter;
 // H4: HTF (1d+1w) UP + session EROPA + calmVol -> pass; ASIA -> fail
 assert.equal(byTf(eropa,'4h').pass,true);
 assert.equal(byTf(eropa,'4h').htfOk,true);
 assert.equal(byTf(eropa,'4h').sessionOk,true);
 assert.equal(byTf(eropa,'4h').calmVolOk,true);
 assert.equal(byTf(asia,'4h').pass,false);
 assert.equal(byTf(asia,'4h').sessionOk,false);
 // Week: HTF (1M) UP + calmVol + bos -> pass even in ASIA
 assert.equal(byTf(asia,'1w').pass,true);
 assert.equal(byTf(asia,'1w').sessionRequired,false);
 // M15: requires confOk + htfOk + sessionOk + calmVol + bos + noNews
 assert.equal(byTf(eropa,'15m').confOk,true);
 assert.equal(byTf(eropa,'15m').pass,true);
 // Without confluence, M15 fails even with aligned HTF & regime
 const noConfCols=cols.map(c=>c.timeframe==='1h'?col({timeframe:'1h',sup1:'80'}):c.timeframe==='4h'?col({timeframe:'4h',sup1:'80'}):c);
 const m15NoConf=buySellZones(noConfCols,100,{session:'EROPA',now:NORMAL_TIME,zoneRegime:goodRegime}).rows.find(r=>r.timeframe==='15m').filter;
 assert.equal(m15NoConf.confOk,false);
 assert.equal(m15NoConf.pass,false);
 // M30: always pass=false
 assert.equal(byTf(eropa,'30m').tested,true);
 assert.equal(byTf(eropa,'30m').pass,false);
 // summary.passed reflects passing labels in EROPA + Normal news
 assert.deepEqual(eropa.summary.passed,['M15','H1','H4','Daily','Week']);
 assert.equal(eropa.summary.news.blocked,false);
 // During US news window: M15 & H1 are blocked, while H4 & Daily still pass (per walk-forward)
 const usNews=buySellZones(cols,100,{session:'EROPA',now:US_NEWS_TIME,zoneRegime:goodRegime});
 assert.equal(usNews.summary.news.blocked,true);
 assert.equal(byTf(usNews,'15m').pass,false);
 assert.equal(byTf(usNews,'1h').pass,false);
 assert.equal(byTf(usNews,'4h').pass,true);
 assert.equal(byTf(usNews,'1d').pass,true);
 // Missing/failing regime blocks 15m/1h/4h/1w, leaves 1d unaffected
 const noRegime=buySellZones(cols,100,{session:'EROPA',now:NORMAL_TIME});
 assert.deepEqual(noRegime.summary.passed,['Daily']);
 // Untested TF (e.g. Month) has tested=false
 assert.equal(evaluateZoneFilters(zoneForColumn(col({timeframe:'1M'}),100),cols,'EROPA',{now:NORMAL_TIME}).tested,false);
});
test('testedAreaForColumn picks tested entry/TP/SL levels per TF and marks pass vs wait',()=>{
 const fullCol=(o={})=>({timeframe:'4h',openN:'105',openB:'100',res3:'120',res2:'115',res1:'110',pivot:'100',sup1:'95',sup2:'90',sup3:'85',sup4:'80',...o});
 // Daily JIKA UP -> S2 entry, S1 TP, S3 SL
 const dCol=fullCol({timeframe:'1d'});
 const dArea=testedAreaForColumn(zoneForColumn(dCol,88),dCol,{pass:true});
 assert.equal(dArea.entryKey,'sup2');assert.equal(dArea.entryLabel,'S2');
 assert.equal(dArea.tpKey,'sup1');assert.equal(dArea.slKey,'sup3');
 assert.equal(dArea.badge,'BUY UJI ✓');assert.equal(dArea.inArea,true);
 // H4 JIKA UP -> pivot when pivot < openN, fallback to sup1 when pivot >= openN
 const h4Pivot=fullCol({timeframe:'4h',openN:'105',pivot:'100'});
 assert.equal(testedAreaForColumn(zoneForColumn(h4Pivot,102),h4Pivot,{pass:false}).entryKey,'pivot');
 assert.equal(testedAreaForColumn(zoneForColumn(h4Pivot,102),h4Pivot,{pass:false}).badge,'AREA BUY');
 const h4Fallback=fullCol({timeframe:'4h',openN:'99',openB:'98',pivot:'100'});
 assert.equal(testedAreaForColumn(zoneForColumn(h4Fallback,96),h4Fallback,{pass:true}).entryKey,'sup1');
 // H1 JIKA DOWN -> pivot when pivot > openN
 const h1Down=fullCol({timeframe:'1h',openN:'98',openB:'100',pivot:'100'});
 const h1Area=testedAreaForColumn(zoneForColumn(h1Down,101),h1Down,{pass:true});
 assert.equal(h1Area.side,'SELL');assert.equal(h1Area.entryKey,'pivot');assert.equal(h1Area.tpKey,'sup1');assert.equal(h1Area.slKey,'res1');
 assert.equal(h1Area.badge,'SELL UJI ✓');
 // M30 returns null (not passed in walk-forward)
 const m30=fullCol({timeframe:'30m'});
 assert.equal(testedAreaForColumn(zoneForColumn(m30,100),m30,{pass:false}),null);
});

