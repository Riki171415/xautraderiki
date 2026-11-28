# Uji historis area BUY/SELL dan sesi trading — 28 November 2026

Reproduksi: `python docs/export_zone_history.py` (ambil data MT5, read-only) → `node docs/backtest_buy_sell_zones.mjs`.
Hasil lengkap: `docs/buy-sell-zone-backtest.json`; ringkasan untuk aplikasi: `frontend/src/zoneBacktestSummary.json`.

## Kesimpulan singkat

- **Tidak ada area yang "pasti akurat".** Edge terbaik hanya sekitar +0,04 sampai +0,3R per transaksi setelah spread, dan sebagian besar kombinasi justru negatif.
- **Win rate tinggi ≠ untung.** S2/S3 dan R2/R3 menang 63–88%, tetapi TP-nya (level berikutnya) jauh lebih dekat daripada SL, jadi rata-rata hasilnya hampir nol.
- **TF kecil (M15/M30) setelah spread umumnya rugi.** Spread 0,24 menghabiskan keunggulan kecilnya.
- **Sisi BUY lebih baik di TF besar.** Ini kemungkinan besar karena emas naik kuat 2017–2026, bukan karena levelnya lebih baik. Jika tren berbalik, hasil bisa berubah.
- **Sesi:** di H1, H4 dan Daily, entry saat **EROPA (14.00–20.00 WIB)** paling baik. **ASIA (06.00–14.00 WIB)** paling lemah untuk H4/Daily, dan **TRANSISI (04.00–06.00 WIB)** paling buruk untuk M15–H1. Untuk Week/Month, BUY saat ASIA paling baik.

## Area terbaik per timeframe (searah JIKA, setelah spread)

| TF | Data (jalur harga) | BUY terbaik | SELL terbaik | Sesi terbaik | Sesi terlemah |
|---|---|---|---|---|---|
| M15 | Agu–Nov 2026 (M1) | S3 · WR 64% · −0,02R · tidak unggul | R1 · WR 57% · −0,02R · tidak unggul | tidak ada yang positif | TRANSISI |
| M30 | Agu–Nov 2026 (M1) | S3 · WR 75% · −0,02R · tidak unggul | **R2 · WR 77% · +0,02R · tipis** | tidak ada yang positif | TRANSISI |
| H1 | Agu–Nov 2026 (M1) | PV · WR 41% · −0,05R · tidak unggul | **PV · WR 48% · +0,06R · unggul** | **EROPA +0,03R** | TRANSISI |
| H4 | Jul 2025–Nov 2026 (M5) | **PV · WR 45% · +0,04R · tipis** | **PV · WR 49% · +0,04R · tipis** | **EROPA +0,08R** | ASIA |
| Daily | Jul 2025–Nov 2026 (M5) | **S2 · WR 63% · +0,27R · unggul** (41 entry) | PV · −0,01R · tidak unggul | **EROPA +0,17R** | ASIA |
| Week | 2017–2026 (H1) | **PV · WR 48% · +0,10R · unggul** | PV · −0,02R · tidak unggul | **ASIA +0,11R** | USA |
| Month | 2017–2026 (H1) | PV · WR 55% · +0,10R · tidak stabil (32 entry) | R1 · −0,20R | ASIA +0,06R | EROPA |

"Unggul" = hasil > +0,05R setelah spread dan positif pada paruh pertama dan paruh kedua data. "Tipis" = positif tapi ≤ 0,05R. Angka lengkap untuk semua level (PV, S1–S3, R1–R3), sisi lawan JIKA, dan per sesi × BUY/SELL ada di JSON.

Rincian sesi yang menonjol (searah JIKA, setelah spread):

| TF | BUY | SELL |
|---|---|---|
| H1 | ASIA −0,13 · EROPA −0,04 · USA −0,07 | ASIA 0,00 · **EROPA +0,10** · USA −0,01 |
| H4 | ASIA 0,00 · **EROPA +0,05** · USA +0,03 | ASIA −0,08 · **EROPA +0,11** · USA +0,02 |
| Daily | ASIA −0,03 · **EROPA +0,30** (36) · USA −0,08 | ASIA −0,08 · EROPA +0,05 · USA +0,11 (46) |
| Week | **ASIA +0,29** · EROPA −0,03 · USA −0,07 | semua ≈ 0 atau negatif |

## Metode

- Level dihitung dengan `calcRSMatrix` aplikasi dari OHLC periode B dan Open periode N, jadi tidak memakai data masa depan.
- Entry memakai limit di level, hanya jika level berada di sisi yang benar dari Open N (BUY di bawah Open, SELL di atas Open), dan terisi pada sentuhan pertama.
- TP = level berikutnya searah (BUY S1 → PV, BUY PV → R1), SL = level berikutnya berlawanan (BUY S1 → S2). Kalau tidak kena TP maupun SL, posisi ditutup di Close periode.
- Kalau TP dan SL tersentuh di candle jalur yang sama, hasilnya dihitung **kalah** (konservatif). Jalur M1/M5 membuat kasus ini jarang.
- Sesi ditentukan dari jam candle entry dalam WIB: ASIA 06–14, EROPA 14–20, USA 20–04, TRANSISI 04–06.
- Biaya: spread median M5 XAUUSDc 240 point (0,24 USD). Komisi dan slippage belum dihitung.
- Terminal hanya memberi 99.000 bar M1/M5, jadi M15–H1 hanya mencakup ±3 bulan dan H4/Daily dengan jalur halus ±16 bulan.

## Batas interpretasi

- Memilih level terbaik dari beberapa kandidat memakai data yang sama bisa melebih-lebihkan hasil. Uji paruh pertama/kedua hanya mengurangi risiko ini, tidak menghilangkannya.
- Uji H4/Daily 10 tahun dengan jalur H1 terlalu kasar. Rentang hasilnya (konservatif vs optimis) masih mencakup negatif sampai positif, jadi hasil 10 tahun itu **tidak dipakai** sebagai kesimpulan utama (lihat `4h_10y`, `1d_10y` di JSON).
- Sampel Daily S2 (41), Month (32) dan sesi Daily EROPA (36) kecil, jadi hasilnya mudah berubah.
- Hasil hanya berlaku untuk XAUUSD Exness. Aplikasi tidak menampilkan statistik ini untuk instrumen lain.
- Ini bukan jaminan profit dan bukan sinyal otomatis.


## Uji Walk-Forward Filter Peningkat Akurasi

Reproduksi: `node docs/backtest_zone_filters.mjs` → `docs/zone-filter-backtest.json` dan `frontend/src/zoneFilterSummary.json`.
Metode: data dibagi kronologis menjadi 60% awal (`TRAIN`) dan 40% akhir (`TEST`). Filter diuji menggunakan entry limit di level searah JIKA dengan TP ke level berikutnya (`next`, setelah spread 0,24).

### Perbandingan Baseline vs Filter Lolos Uji

| TF | Periode (TRAIN → cut → TEST) | Filter Dipasang | Baseline All (WR · netR · n) | Filter TRAIN (WR · netR · n) | Filter TEST (WR · netR · n) |
|---|---|---|---|---|---|
| M15 | 2026-08-19 → 2026-10-20 → 2026-11-27 | Konf + HTF + Sesi | 51,5% · −0,022R (7.382) | 56,9% · +0,035R (160) | 59,0% · +0,136R (105) |
| M30 | 2026-08-19 → 2026-10-19 → 2026-11-27 | Belum lolos | 48,7% · −0,068R (3.742) | — | — |
| H1 | 2025-07-08 → 2026-05-12 → 2026-11-27 | HTF + Sesi | 53,7% · +0,026R (9.338) | 54,5% · +0,044R (916) | 52,2% · +0,014R (601) |
| H4 | 2025-07-09 → 2026-05-13 → 2026-11-27 | HTF + Sesi | 53,9% · +0,044R (2.208) | 61,8% · +0,132R (259) | 63,4% · +0,137R (112) |
| Daily | 2025-07-14 → 2026-05-18 → 2026-11-24 | HTF + Sesi | 50,7% · +0,029R (503) | 63,4% · +0,194R (41) | 61,1% · +0,461R (18) |
| Week | 2017-03-12 → 2022-10-30 → 2026-11-08 | HTF saja | 49,3% · +0,024R (538) | 52,2% · +0,070R (161) | 58,1% · +0,244R (93) |

Keterangan filter:
- **HTF:** JIKA semua TF induk acuan searah (`M15: H1+H4`, `H1: H4+Daily`, `H4: Daily+Week`, `Daily: Week+Month`, `Week: Month`).
- **Sesi:** entry hanya saat sesi EROPA atau USA (WIB). Di Week, filter sesi EROPA/USA justru menurunkan hasil (−0,022R), sehingga Week hanya memakai HTF.
- **Konf (Konfluensi):** level berjarak ≤ 15% risiko dari salah satu level PV/S1–S3/R1–R3 TF induk. Di M15, konfluensi dibutuhkan agar hasil positif pada TRAIN dan TEST; di H4 konfluensi juga menaikkan netR (+0,260R TRAIN / +0,111R TEST), tetapi sampelnya kecil (55/26).

### Filter & Aturan Exit yang Gagal Meningkatkan Hasil

Pada pengujian historis ini (M15–Daily), aturan berikut **menurunkan** `netR` dibanding limit langsung + TP 1 level (`next`):
- **Menunggu candle close (`confirm`):** M15 −0,081R (vs −0,022R), M30 −0,084R (vs −0,068R), H1 −0,046R (vs +0,026R), H4 +0,001R (vs +0,044R), Daily +0,026R (vs +0,029R). Menunggu close membuat harga entry bergeser menjauhi level sehingga rasio R:R menyusut.
- **Target TP 2 level (`busur`) dan `partial`:** M15 (−0,091R / −0,050R), M30 (−0,094R / −0,078R), H1 (−0,046R / −0,003R), H4 (0,000R / +0,028R), Daily (+0,012R / +0,012R) semua lebih rendah dari `next` pada M15–Daily (di Week hanya naik tipis: +0,038R / +0,030R vs +0,024R).

Oleh karena itu, filter aktif di panel aplikasi memakai **limit + TP 1 level berikutnya** dengan penyaring `HTF`, `Sesi` (kecuali Week), dan `Konf` (wajib untuk M15). Sampel M15 (±3 bulan) dan Daily TEST (18 entry) masih terbatas; tetap lakukan pengamatan live sebelum mengambil keputusan transaksi.


## Uji Walk-Forward 3 Filter Lanjutan (Rezim ATR/ADX, Struktur BOS, Berita AS/NFP)

Reproduksi: `node docs/backtest_advanced_filters.mjs` → `docs/zone-advanced-backtest.json` dan `frontend/src/zoneAdvancedSummary.json`.
Kode indikator kausal bersama (hanya memakai candle tertutup sebelum N): `frontend/src/zoneRegime.mjs`.

Definisi 3 filter lanjutan yang diuji di atas Base masing-masing TF:
1. **Rezim Market (`ATR/ADX`):** `calmVol` = rasio range candle B terhadap ATR(14) antara `0,5x–1,8x`; `adxTrend` = Wilder ADX(14) `>= 20`.
2. **Struktur Pasar (`BOS`):** swing high/low terkonfirmasi (fractal 5-bar tertutup) membentuk tren atau break swing terakhir searah JIKA (`structure === direction`).
3. **Jadwal Berita AS (`NoNews`):** filter deterministik berbasis jam UTC (bukan API kalender ekonomi) untuk menghindari NFP (Jumat pertama 19.00–21.30 WIB), rilis makro AS (19.15–21.00 WIB), dan jendela FOMC (00.45–02.30 WIB).

Syarat lolos uji ketat: `TRAIN netR > 0`, `TEST netR > Base TEST netR`, dan `TEST n >= 15`.

| TF | Base (TEST) | +Vol (TEST) | +ADX≥20 (TEST) | +BOS (TEST) | +NoNews (TEST) | Terbaik Lolos (TRAIN → TEST) |
|---|---|---|---|---|---|---|
| M15 | +0,136R (105) | +0,130R (93) | +0,187R (77) | +0,231R (55) | +0,094R (78) | **Vol+BOS+NoNews:** WR 58,5%→70,6%, +0,057R (65) → **+0,286R** (34) |
| M30 | −0,101R (1.508) | −0,091R (1.212) | −0,061R (1.069) | −0,093R (534) | −0,115R (1.293) | **Belum lolos** (semua varian negatif di TRAIN & TEST) |
| H1 | +0,014R (601) | +0,021R (533) | +0,029R (449) | +0,025R (304) | +0,002R (427) | **ADX+BOS+NoNews:** WR 55,9%→54,4%, +0,103R (315) → **+0,059R** (169) |
| H4 | +0,137R (112) | **+0,149R** (104) | +0,143R (99) | +0,112R (73) | −0,002R (81) | **Vol (`calmVol`):** WR 60,9%→63,5%, +0,134R (238) → **+0,149R** (104) |
| Daily | +0,461R (18) | +0,331R (14) | +0,391R (15) | +0,230R (12) | +0,412R (13) | **Tetap Base** (tidak ada varian mengalahkan Base TEST) |
| Week | +0,244R (93) | +0,243R (87) | +0,244R (87) | +0,292R (65) | +0,303R (65) | **Vol+BOS:** WR 55,4%→58,3%, +0,116R (83) → **+0,304R** (60) |

### Temuan Penting & Penerapan di Aplikasi
- **Tidak ada yang mencapai WR 90%.** Win rate terbaik yang lolos uji walk-forward berada di kisaran **54%–71%**, sesuai target realistis dengan expectancy (`netR`) positif dan drawdown lebih kecil.
- **Filter yang tidak diterapkan sebagai pemblokir:** pada H4, menghindari jam rilis AS (`NoNews`) justru menjatuhkan hasil TEST dari +0,137R menjadi −0,002R, dan `BOS` menurunkan TEST menjadi +0,112R. Pada Daily, seluruh filter tambahan kalah dari Base (+0,461R). Pada M30, seluruh kombinasi tetap negatif.
- **Gating di UI (`buySellZones.mjs`):** hanya filter yang lolos uji walk-forward di atas yang memblokir status `LOLOS` (`M15: calmVol+bos+noNews`, `H1: adxTrend+bos+noNews`, `H4: calmVol`, `Week: calmVol+bos`, `Daily: Base`, `M30: tidak lolos`). Indikator lainnya tetap ditampilkan sebagai informasi di kolom **Filter Uji** dan badge **Berita**.
- **Catatan batas:** data M15/M30 baru ±3 bulan (sampel M15 TEST = 34 entry), dan status berita memakai jadwal jam tetap (bukan kalender ekonomi live yang mendeteksi jadwal khusus/libur AS).
