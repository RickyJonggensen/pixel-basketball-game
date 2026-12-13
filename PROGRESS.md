# PROGRESS

> Agent: baca file ini di awal setiap sesi (setelah BLUEPRINT.md).
> Update file ini di akhir setiap fase atau sesi kerja.

## Fase saat ini
Fase 3 — Bola, Ring, Skor (selesai)

## Selesai
- Bola basket: dynamic circle, bullet anti-tunneling, restitution/friksi dari `CONFIG.ball`; bisa dipegang dan dilempar.
- Dua ring (kiri/kanan): papan static, dua rim post static, jaring visual, sensor skor atas + bawah.
- Sensor skor hanya sah jika bola menyentuh sensor **atas lalu bawah** dalam `hoop.sensorWindow` 1.5 s; cooldown 0.5 s mencegah dobel. Skor dari bawah tidak dihitung.
- Aksi lengan: tahan `S`/`Space` (P1) atau `Down`/`Enter` (P2) di dekat bola untuk grab + charge; lepas untuk melempar. Arah bidik dibantu aim assist balistik dengan sudut masuk 55°.
- Dua pemain lokal: P1 A/D + W + S/Space, P2 panah kiri/kanan + atas + bawah/Enter. Tim A `groupIndex -1`, tim B `groupIndex -2` (self-collision off per tim, antar tim tetap bertabrakan).
- Skor 2 poin normal, 3 poin jika origin lemparan ≥ 7.5 m dari ring. Timer 60 detik; skor memicu jeda 1.2 s lalu reset posisi; jump ball di tengah setelah reset.
- Seri saat waktu habis → Golden Basket (skor berikutnya menang), lalu layar hasil. `R` restart kapan saja.
- Anti-stuck: bola diam < 0.45 m/s selama 3 s tanpa pemain dalam radius 2.6 m → bola di-reset ke tengah.
- Collision filter: rim `0x0004` hanya bertabrakan dengan bola; sensor `0x0008` hanya bola; papan `0x0010` bertabrakan dengan semua. Bola mematikan collision dengan karakter saat dipegang dan 0.2 s setelah dilepas.
- HUD: scoreboard BLUE/RED, timer, banner skor, overlay hasil, bar charge di atas kepala, teks kontrol dua pemain (Bahasa Inggris).
- Verifikasi browser: 60 FPS, tanpa error/warning konsol. Lemparan jauh tim A +3, lemparan dekat tim B +2, bola dari bawah ring tidak menghasilkan skor, skor beruntun tidak dobel, Golden Basket menghasilkan pemenang, `R` restart, gerak/lompat P1 dan P2 berfungsi.
- `npm run build` bersih (`tsc --noEmit` + Vite, ~243 kB / 57 kB gzip).

## Sedang dikerjakan
- (kosong)

## Bug diketahui / batasan
- Semua visual masih placeholder prosedural (balok/warna); sprite asli baru Fase 5.
- Bar charge tipis dan teks kontrol kecil; HUD final baru Fase 6.
- Aim assist bersifat on/off (`arm.assistEnabled`), belum ada blending parsial. Sudut masuk 55° dengan fallback 65° jika target tidak terjangkau.
- Papan ring tipis secara visual (ketebalan 0.14 m) walau collision-nya benar.
- Bola bisa masuk ring sendiri (own goal) dan tetap memberi poin tim lawan — sesuai aturan basket, belum ada pencegahan.
- Belum ada SFX, partikel, shake, slow-mo, atau jaring animasi (Fase 5/6).
- `showDebugHud` dimatikan; FPS/state tetap bisa dibaca lewat `window.__ragdollGame` saat dev.

## Catatan penting / keputusan baru
- Collision kategori baru: `categoryRim`, `categorySensor`, `categoryHoop` di `src/config.ts`.
- Aim assist memakai solusi balistik sudut masuk tetap; charge hanya menskalakan power antara `throwMinSpeed` dan `throwMaxSpeed`.
- Bola yang dipegang memakai velocity servo ke titik dada (bukan joint) agar tidak jitter.
- Timer tetap berjalan selama jeda skor; fisika dibekukan saat `scored` dan `over`.

## Langkah berikutnya
- Fase 4 — AI & Mode: AI state machine (CHASE_BALL/ATTACK/DEFEND/RECOVER), 3 kesulitan, mode VS AI; alur scene menu → pilih → match → hasil → ulang.
