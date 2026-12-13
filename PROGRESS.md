# PROGRESS

> Agent: baca file ini di awal setiap sesi (setelah BLUEPRINT.md).
> Update file ini di akhir setiap fase atau sesi kerja.

## Fase saat ini
Fase 1 — Fondasi (selesai)

## Selesai
- Setup Vite 8 + TypeScript 5.9 + planck 1.5; `npm run dev`, `npm run build` (tsc --noEmit + vite build) berjalan bersih.
- Canvas internal 960x540, letterbox via CSS, `image-rendering: pixelated`, grid debug + border lapangan.
- Loop fixed timestep 1/60 s dengan akumulator, clamp delta, batas langkah per frame, dan interpolasi render.
- Fisika: lantai, dinding, plafon statis + satu kotak dinamis. Kontrol A/D atau ←/→ (gerak), W/↑/Space (lompat di tanah), R (reset).
- HUD FPS + teks kontrol; HUD berbahasa Inggris.
- Verifikasi browser: 60 FPS, tanpa error konsol; kotak jatuh, bergerak kanan ~130 px dalam 0.6 s, lompat, dan reset ke posisi awal berfungsi.

## Sedang dikerjakan
- (kosong)

## Bug diketahui
- (tidak ada)

## Catatan penting / keputusan baru
- Pakai paket npm `planck` (1.5.x). `planck-js` deprecated dan hanya menyisakan versi lama.
- `PolygonShape` di planck 1.5 tidak punya `getVertexCount()/getVertex()` publik; renderer memakai `m_count`/`m_vertices` (dipakai juga oleh debug renderer internal).
- Semua angka tuning ada di `src/config.ts` (canvas, fisika, dunia, kotak, render).
- Letterbox memakai width/height CSS; backing store canvas tetap 960x540.

## Langkah berikutnya
- Fase 2: bangun ragdoll 11 bagian + revolute joint + limit + collision filter, gerak/lompat/PD controller, placeholder kotak berwarna.
