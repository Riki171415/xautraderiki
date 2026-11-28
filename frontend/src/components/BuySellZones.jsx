import {useState} from 'react';
import {useH4Plan} from '../hooks/useH4Plan';
import {buySellZones,historicalHint} from '../buySellZones.mjs';
import {activeSessionAt} from '../liveMatrix.mjs';
import backtest from '../zoneBacktestSummary.json';
import filterBacktest from '../zoneFilterSummary.json';
import advancedBacktest from '../zoneAdvancedSummary.json';

const SELECTABLE=['1m','5m','15m','30m','1h','4h','1d','1w','1M'];
const TONE={
 buy:'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
 sell:'bg-rose-500/20 text-rose-300 border-rose-500/50',
 caution:'bg-amber-500/15 text-amber-200 border-amber-500/40',
 wait:'bg-slate-700/40 text-slate-300 border-slate-600',
};
const WALK_PICK={'15m':{key:'conf+htf+session',name:'Konf + HTF + Sesi'},'30m':{key:null,name:'Belum lolos'},'1h':{key:'htf+session',name:'HTF + Sesi'},'4h':{key:'htf+session',name:'HTF + Sesi'},'1d':{key:'htf+session',name:'HTF + Sesi'},'1w':{key:'htf',name:'HTF saja'}};

export default function BuySellZones({data,liveTick,tolerance=0,timeframe,onSelect}){
 const [onlyPassed,setOnlyPassed]=useState(false);
 const {matrix,price}=useH4Plan(data,liveTick,tolerance);
 const decimals=data?.decimals??3;
 const fmt=n=>Number.isFinite(n)?n.toFixed(decimals):'—';
 const session=activeSessionAt(Date.now(),data?.marketCycle);
 const {rows,summary}=buySellZones(matrix?.rsColumns||[],price,{tolerance,session,zoneRegime:data?.zoneRegime,now:Date.now(),decimals});
 const shown=onlyPassed?rows.filter(r=>r.filter?.pass):rows;
 // Backtest hanya untuk XAUUSD Exness; instrumen lain tidak diberi statistik pinjaman.
 const tested=/XAU/i.test(data?.symbol||'')&&(data?.broker?.id||'EXNESS')==='EXNESS';
 const stats=tested?backtest.timeframes:{};
 const VERDICT={UNGGUL:'text-emerald-300',TIPIS:'text-sky-300','TIDAK UNGGUL':'text-slate-500'};
 const sign=v=>Number.isFinite(v)?`${v>0?'+':''}${v.toFixed(2)}R`:'—';
 const histCell=r=>{
  const h=historicalHint(stats[r.timeframe],r.primary);
  if(!tested)return <td className="px-2 py-2 text-slate-500">Belum diuji</td>;
  if(!h)return <td className="px-2 py-2 text-slate-500">Tidak ada data</td>;
  if(!h.side)return <td className="px-2 py-2 text-slate-500">JIKA netral</td>;
  return <td className="px-2 py-2 whitespace-nowrap" title={`Backtest ${h.period} (jalur ${h.path}), ${h.entries} entry, searah JIKA, setelah spread`}>
   <span className={VERDICT[h.verdict]||'text-slate-400'}>{h.side} {h.level} · WR {h.winRate}% · {sign(h.netR)}</span>
   <span className="block text-[10px] text-slate-400">{h.edge?'':'tidak unggul · '}Sesi terbaik: {h.session||'tidak ada'}{h.worstSession?` · hindari ${h.worstSession}`:''}</span>
  </td>;
 };
 const filterCell=r=>{
  const f=r.filter;
  if(!f?.tested)return <td className="px-2 py-2 text-slate-500">—</td>;
  const pill=(ok,text,dim=false,title=undefined)=><span title={title} className={`px-1.5 py-0.5 rounded border text-[10px] ${ok?'border-emerald-500/40 text-emerald-300 bg-emerald-500/10':dim?'border-slate-700 text-slate-500':'border-slate-700 text-slate-400'}`}>{text}</span>;
  const reqVol=f.advRequired?.includes('calmVol');
  const reqAdx=f.advRequired?.includes('adxTrend');
  const reqBos=f.advRequired?.includes('bos');
  const regimeOk=reqAdx?f.adxTrendOk:reqVol?f.calmVolOk:(f.calmVolOk??f.adxTrendOk);
  const regimeText=f.adx!=null?`ADX ${Math.round(f.adx)}`:f.calmVolOk!=null?'ATR/Vol':'ATR/ADX';
  const regimeTitle=`Volatilitas ${f.calmVolOk===true?'tenang':f.calmVolOk===false?'ekstrem':'—'}${f.rangeRatio!=null?` (${f.rangeRatio.toFixed(2)}x ATR)`:''} · ADX ${f.adx!=null?f.adx.toFixed(1):'—'}`;
  return <td className="px-2 py-2 whitespace-nowrap">
   <div className="flex items-center gap-1 flex-wrap">
    {pill(f.htfOk,'HTF')}
    {f.sessionRequired&&pill(f.sessionOk,'Sesi')}
    {pill(f.confOk,'Konf',r.timeframe!=='15m')}
    {pill(regimeOk===true,regimeText,!reqVol&&!reqAdx,regimeTitle)}
    {pill(f.bosOk===true,'BOS',!reqBos,`Struktur ${f.structure||'—'}`)}
    {!f.newsOk&&<span title={f.news?.label} className={`px-1.5 py-0.5 rounded border text-[10px] ${f.advRequired?.includes('noNews')?'border-rose-500/50 text-rose-300 bg-rose-500/15':'border-amber-500/40 text-amber-200 bg-amber-500/10'}`}>Berita</span>}
    {f.pass&&<span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 text-[10px] font-bold">LOLOS</span>}
   </div>
  </td>;
 };
 const zoneCell=(zone,side,r)=>{
  const primary=r.primary===side;
  const color=side==='BUY'?'text-emerald-300':'text-rose-300';
  return <td className={`px-2 py-2 font-mono whitespace-nowrap ${primary?`${color} font-semibold`:'text-slate-500'}`}>
   {fmt(zone.low)} – {fmt(zone.high)}
   {primary&&<span className={`ml-1 text-[10px] px-1 rounded border ${side==='BUY'?'border-emerald-500/50':'border-rose-500/50'}`}>UTAMA</span>}
   {!zone.valid&&<span className="ml-1 text-[10px] text-amber-300" title="Urutan level anomali; nilai asli tidak ditukar">⚠</span>}
  </td>;
 };
 return <section className="cop-panel" aria-label="Indikator area buy dan sell per timeframe">
  <div className="flex items-start justify-between gap-3 flex-wrap">
   <div>
    <div className="workspace-eyebrow">INDIKATOR AREA · HUKUM BUSUR</div>
    <h2 className="text-lg font-bold mt-1">Area BUY & SELL tiap timeframe</h2>
    <p className="text-xs text-slate-400 mt-1">Harga berjalan <strong className="text-slate-200 font-mono">{fmt(price)}</strong> · sesi <strong className="text-slate-200">{session}</strong>{tolerance>0?` · toleransi ±${tolerance}`:''}</p>
   </div>
   <div className="flex gap-2 flex-wrap items-center text-xs">
    {summary.news&&<span className={`px-2 py-1 rounded-lg border ${summary.news.blocked?TONE.caution:TONE.buy}`}>Berita: {summary.news.label}</span>}
    {summary.total>0&&<>
     <span className={`px-2 py-1 rounded-lg border ${TONE.buy}`}>Di area BUY: {summary.inBuy.length?summary.inBuy.join(', '):'—'}</span>
     <span className={`px-2 py-1 rounded-lg border ${TONE.sell}`}>Di area SELL: {summary.inSell.length?summary.inSell.join(', '):'—'}</span>
     <span className={`px-2 py-1 rounded-lg border ${summary.passed.length?'bg-emerald-500/15 text-emerald-200 border-emerald-500/40':TONE.wait}`}>Lolos filter: {summary.passed.length?summary.passed.join(', '):'—'}</span>
     <span className={`px-2 py-1 rounded-lg border ${TONE.wait}`}>JIKA: {summary.buyBias} UP · {summary.sellBias} DOWN</span>
    </>}
    <button type="button" aria-pressed={onlyPassed} onClick={()=>setOnlyPassed(v=>!v)} className={`chart-toggle ${onlyPassed?'chart-toggle-active':''}`}>Hanya lolos filter</button>
   </div>
  </div>
  {rows.length===0?<p className="py-8 text-center text-sm text-slate-400">Menunggu data level R/S timeframe.</p>:
  shown.length===0?<p className="py-6 text-center text-xs text-slate-400">Belum ada timeframe yang lolos filter uji pada sesi {session} saat ini.</p>:
  <div className="overflow-x-auto mt-3">
   <table className="w-full text-xs">
    <thead><tr className="text-left text-slate-400 border-b border-slate-700">
     <th className="px-2 py-2">TF</th><th className="px-2 py-2">JIKA</th>
     <th className="px-2 py-2">Area BUY (S2–S1)</th><th className="px-2 py-2">Area SELL (R1–R2)</th><th className="px-2 py-2">Area Uji (Entry → TP / SL)</th>
     <th className="px-2 py-2">Jarak</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Filter Uji</th><th className="px-2 py-2">Historis (searah JIKA)</th>
    </tr></thead>
    <tbody>{shown.map(r=>{
     const clickable=onSelect&&SELECTABLE.includes(r.timeframe);
     const active=r.timeframe===timeframe;
     const tz=r.testedArea;
     return <tr key={r.timeframe} onClick={clickable?()=>onSelect(r.timeframe):undefined} className={`border-b border-slate-800 ${clickable?'cursor-pointer hover:bg-slate-800/50':''} ${active?'bg-slate-800/70':''}`} title={clickable?`Buka ${r.label} sebagai timeframe utama`:undefined}>
      <td className="px-2 py-2 font-semibold whitespace-nowrap">{r.label}{active&&<span className="ml-1 text-amber-300">●</span>}</td>
      {!r.available?<td colSpan={8} className="px-2 py-2 text-slate-500">{r.text}</td>:<>
       <td className={`px-2 py-2 font-semibold ${r.direction==='UP'?'text-emerald-300':r.direction==='DOWN'?'text-rose-300':'text-slate-400'}`}>{r.direction==='UP'?'▲ UP':r.direction==='DOWN'?'▼ DOWN':'= NETRAL'}</td>
       {zoneCell(r.buy,'BUY',r)}
       {zoneCell(r.sell,'SELL',r)}
       <td className="px-2 py-2 font-mono whitespace-nowrap" title={tz?.detail}>{tz?<span className={tz.passed?(tz.side==='BUY'?'text-emerald-300 font-semibold':'text-rose-300 font-semibold'):'text-slate-400'}>{tz.side} {tz.entryLabel} ({fmt(tz.entry)}) · TP {tz.tpLabel} · SL {tz.slLabel}</span>:<span className="text-slate-500">—</span>}</td>
       <td className="px-2 py-2 font-mono whitespace-nowrap text-slate-400">{r.status==='BETWEEN'?<>↓{fmt(r.distanceToBuy)} · ↑{fmt(r.distanceToSell)}</>:'—'}</td>
       <td className="px-2 py-2"><span className={`inline-block px-2 py-1 rounded-md border whitespace-nowrap ${TONE[r.tone]||TONE.wait}`}>{r.text}</span></td>
       {filterCell(r)}
       {histCell(r)}
      </>}
     </tr>;
    })}</tbody>
   </table>
  </div>}
  {tested&&<details className="mt-3 text-xs">
   <summary className="cursor-pointer text-slate-300 font-semibold">Hasil backtest historis: area & sesi terbaik tiap TF (XAUUSD Exness)</summary>
   <div className="overflow-x-auto mt-2"><table className="w-full">
    <thead><tr className="text-left text-slate-400 border-b border-slate-700"><th className="px-2 py-1">TF</th><th className="px-2 py-1">Periode</th><th className="px-2 py-1">BUY terbaik</th><th className="px-2 py-1">SELL terbaik</th><th className="px-2 py-1">Sesi terbaik</th><th className="px-2 py-1">Sesi terlemah</th></tr></thead>
    <tbody>{Object.entries(stats).map(([tf,s])=>{const lv=x=>x?<span className={VERDICT[x.verdict]}>{x.level} · WR {x.winRate}% · {sign(x.netR)} <span className="text-slate-500">({x.entries})</span></span>:'—';
     return <tr key={tf} className="border-b border-slate-800"><td className="px-2 py-1 font-semibold">{s.label}</td><td className="px-2 py-1 text-slate-400 whitespace-nowrap">{s.from.slice(0,7)} – {s.to.slice(0,7)}</td><td className="px-2 py-1">{lv(s.buy)}</td><td className="px-2 py-1">{lv(s.sell)}</td>
      <td className="px-2 py-1">{s.bestSession?.netR>0?<span className="text-emerald-300">{s.bestSession.session} · {sign(s.bestSession.netR)}</span>:<span className="text-slate-500">tidak ada yang positif</span>}</td>
      <td className="px-2 py-1 text-rose-300">{s.worstSession?.netR<0?`${s.worstSession.session} · ${sign(s.worstSession.netR)}`:'—'}</td></tr>;})}</tbody>
   </table></div>
   <div className="mt-4">
    <p className="text-slate-300 font-semibold mb-1">Uji Walk-Forward Filter (60% TRAIN → 40% TEST)</p>
    <div className="overflow-x-auto"><table className="w-full">
     <thead><tr className="text-left text-slate-400 border-b border-slate-700"><th className="px-2 py-1">TF</th><th className="px-2 py-1">Filter Lolos</th><th className="px-2 py-1">Baseline (All)</th><th className="px-2 py-1">Filter (TRAIN)</th><th className="px-2 py-1">Filter (TEST)</th></tr></thead>
     <tbody>{Object.entries(filterBacktest.timeframes||{}).map(([tf,f])=>{
      const pick=WALK_PICK[tf];
      const combo=pick?.key?f.combos?.[pick.key]:null;
      const fmtStat=x=>x?`WR ${x.winRate}% · ${sign(x.netR)} (${x.n})`:'—';
      return <tr key={tf} className="border-b border-slate-800"><td className="px-2 py-1 font-semibold">{f.label}</td><td className="px-2 py-1 text-slate-300">{pick?.name||'—'}</td><td className="px-2 py-1 text-slate-400">{fmtStat(f.baseline?.all)}</td><td className="px-2 py-1 text-sky-300">{combo?fmtStat(combo.train):'—'}</td><td className={`px-2 py-1 ${combo?.test?.netR>0?'text-emerald-300':'text-slate-400'}`}>{combo?fmtStat(combo.test):'—'}</td></tr>;
     })}</tbody>
    </table></div>
    <p className="text-[11px] text-amber-200/80 mt-2 leading-relaxed">Catatan walk-forward: menunggu candle close (konfirmasi) dan target TP 2 level (Busur/Partial) justru menurunkan rata-rata hasil dibanding limit langsung + TP 1 level berikutnya (next). Filter hanya memakai arah TF besar (HTF), sesi EROPA/USA, dan konfluensi (wajib untuk M15). M30 belum lolos uji.</p>
   </div>
   <div className="mt-4">
    <p className="text-slate-300 font-semibold mb-1">Uji Walk-Forward 3 Filter Lanjutan (Rezim ATR/ADX, BOS, Berita AS/NFP)</p>
    <div className="overflow-x-auto"><table className="w-full">
     <thead><tr className="text-left text-slate-400 border-b border-slate-700"><th className="px-2 py-1">TF</th><th className="px-2 py-1">Base (TEST)</th><th className="px-2 py-1">+Vol / +ADX (TEST)</th><th className="px-2 py-1">+BOS (TEST)</th><th className="px-2 py-1">+NoNews (TEST)</th><th className="px-2 py-1">Terbaik Lolos (TRAIN → TEST)</th></tr></thead>
     <tbody>{Object.entries(advancedBacktest.timeframes||{}).map(([tf,a])=>{
      const fmtT=x=>x?.n?`${sign(x.netR)} (${x.n})`:'—';
      const bp=a.bestPassing;
      return <tr key={tf} className="border-b border-slate-800">
       <td className="px-2 py-1 font-semibold">{a.label}</td>
       <td className="px-2 py-1 text-slate-400">{fmtT(a.base?.test)}</td>
       <td className="px-2 py-1 text-slate-300">{fmtT(a.variants?.calmVol?.test)} / {fmtT(a.variants?.adxTrend?.test)}</td>
       <td className="px-2 py-1 text-slate-300">{fmtT(a.variants?.bos?.test)}</td>
       <td className="px-2 py-1 text-slate-300">{fmtT(a.variants?.noNews?.test)}</td>
       <td className={`px-2 py-1 ${bp?'text-emerald-300':'text-slate-500'}`}>{bp?`${bp.name.replace('base+','')} · WR ${bp.test.winRate}% · ${sign(bp.train.netR)} → ${sign(bp.test.netR)} (${bp.test.n})`:'Tidak mengalahkan Base'}</td>
      </tr>;
     })}</tbody>
    </table></div>
    <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">Syarat lolos: TRAIN &gt; 0R, TEST &gt; Base TEST, dan TEST ≥ 15 entry. Hanya filter yang lolos di atas yang ikut memblokir status LOLOS (M15: Vol+BOS+Berita; H1: ADX+BOS+Berita; H4: Vol; Week: Vol+BOS; Daily tetap Base; M30 belum lolos). Status berita memakai jadwal deterministik NFP (Jumat 1 awal bulan 19.00–21.30 WIB), jam rilis AS (19.15–21.00 WIB), dan jendela FOMC (00.45–02.30 WIB), bukan kalender ekonomi API live.</p>
   </div>
   <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">Entry limit di level, TP di level berikutnya, SL di level sebelumnya, hanya searah JIKA. R = hasil per transaksi dalam satuan risiko, sudah dikurangi spread rata-rata (0,24); komisi & slippage belum. Hijau = unggul, biru = tipis, abu = tidak unggul. WR tinggi di level jauh (S2/S3, R2/R3) terjadi karena TP-nya dekat, bukan otomatis lebih untung. M15–M30 hanya ±3 bulan data, H1/H4/Daily ±16 bulan, Week ±10 tahun. Hasil masa lalu tidak menjamin hasil berikutnya. Rincian: docs/UJI_AREA_BUY_SELL_SESI.md.</p>
  </details>}
  <p className="text-[11px] text-slate-400 mt-3 leading-relaxed">JIKA UP → area BUY utama di S1 (batas SL S2). JIKA DOWN → area SELL utama di R1 (batas SL R2). Area sisi lain adalah area lawan arah JIKA — hati-hati, bukan sinyal utama. "Jarak": ↓ ke atas area BUY, ↑ ke bawah area SELL. Indikator ini membaca level model, bukan jaminan arah dan tidak mengirim order.</p>
 </section>;
}
