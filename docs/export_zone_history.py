# Ekspor riwayat MT5 Exness untuk backtest area BUY/SELL (read-only, tidak mengirim order).
# Jalankan: python docs/export_zone_history.py  → docs/zone-history-<tf>.json
import MetaTrader5 as m, json
from datetime import datetime, timezone, timedelta
from pathlib import Path
if not m.initialize(timeout=10000): raise RuntimeError(m.last_error())
try:
    symbol = 'XAUUSDc'
    m.symbol_select(symbol, True)
    end = datetime.now(timezone.utc) + timedelta(hours=1)
    report = {}
    for name, tf, since in [
        ('m1', m.TIMEFRAME_M1, end - timedelta(days=150)),
        ('m5', m.TIMEFRAME_M5, datetime(2017, 1, 1, tzinfo=timezone.utc)),
        ('h1', m.TIMEFRAME_H1, datetime(2016, 10, 1, tzinfo=timezone.utc)),
        ('h4', m.TIMEFRAME_H4, datetime(2016, 10, 1, tzinfo=timezone.utc)),
        ('d1', m.TIMEFRAME_D1, datetime(2016, 10, 1, tzinfo=timezone.utc)),
        ('w1', m.TIMEFRAME_W1, datetime(2016, 10, 1, tzinfo=timezone.utc)),
        ('mn1', m.TIMEFRAME_MN1, datetime(2015, 9, 1, tzinfo=timezone.utc)),
    ]:
        rows = m.copy_rates_range(symbol, tf, since, end) if name not in ['m1', 'm5'] else None
        if rows is None or len(rows) == 0:
            # Terminal membatasi jumlah bar (maxbars 100000); ambil bar terbaru sebanyak yang diizinkan.
            rows = m.copy_rates_from_pos(symbol, tf, 0, 99000)
        if rows is None or len(rows) == 0:
            report[name] = {'error': str(m.last_error())}; print(name, report[name], flush=True); continue
        bars = [{k: int(r[k]) if k in ['time', 'tick_volume', 'spread'] else float(r[k]) for k in ['time', 'open', 'high', 'low', 'close', 'tick_volume', 'spread']} for r in rows]
        Path(f'docs/zone-history-{name}.json').write_text(json.dumps({'symbol': symbol, 'source': 'MT5 Exness', 'retrievedAt': datetime.now(timezone.utc).isoformat(), 'timeframe': name, 'bars': bars}))
        report[name] = {'count': len(bars), 'first': datetime.fromtimestamp(bars[0]['time'], timezone.utc).isoformat(), 'last': datetime.fromtimestamp(bars[-1]['time'], timezone.utc).isoformat()}
        print(name, report[name], flush=True)
    Path('docs/zone-history-coverage.json').write_text(json.dumps(report, indent=2))
finally:
    m.shutdown()
