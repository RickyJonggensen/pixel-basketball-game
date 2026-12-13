# PROGRESS

> Agent: baca file ini di awal setiap sesi (setelah BLUEPRINT.md).
> Update file ini di akhir setiap fase atau sesi kerja.

## Fase saat ini
Fase 2 — Ragdoll (selesai)

## Selesai
- Ragdoll 11 bagian (head, torso, 2 upper/lower arm, 2 upper/lower leg) dengan ukuran sesuai BLUEPRINT 6.1.
- 9 revolute joint + limit: leher ±35°, bahu ±170°, siku 0..140°, pinggul -90..70°, lutut -120..0°.
- Collision filter: seluruh bagian memakai `filterGroupIndex: -1` (self-collision off); tetap bertabrakan dengan lantai/dinding.
- Kontrol: jalan (motor servo pinggul/lutut + dorongan horizontal), lompat dengan coyote time 0.12 s + jump buffer 0.15 s, reset (R).
- Torso PD controller (gain naik saat jatuh = recovery) dan stabilizer kepala terhadap torso.
- Render placeholder warna per bagian dengan interpolasi untuk 10 body.
- Dev handle `window.__ragdollGame` (hanya `import.meta.env.DEV`) untuk inspeksi/verifikasi.
- Verifikasi browser: 60 FPS, tanpa error konsol; jalan kanan/kiri stabil ~2.8 m/s, lompat naik ~3.3 m konsisten (termasuk saat berjalan), reset kembali ke spawn; ragdoll yang dijatuhkan (controller dimatikan saat uji) kembali tegak dalam ~2 s.

## Sedang dikerjakan
- (kosong)

## Bug diketahui / batasan
- Saat berjalan badan condong ~10–20° dan kaki kadang slip (dorongan berbasis kecepatan, belum animasi langkah sempurna).
- Recovery dari posisi terjatuh bisa terlihat "melompat"/berputar karena torsi PD besar.
- Aksi lengan/lempar belum ada (memang Fase 3).
- `filterGroupIndex: -1` dipakai semua ragdoll; tim kedua nanti perlu group berbeda agar antar tim tetap bertabrakan.

## Catatan penting / keputusan baru
- Dorongan horizontal diterapkan ke torso **dan** kedua kaki, bukan hanya torso, untuk mencegah torsi pitching yang menjatuhkan ragdoll.
- Kepala distabilkan dengan torsi PD (bukan spring joint); limit leher tetap aktif.
- Semua angka tuning baru ada di `CONFIG.ragdoll` (`src/config.ts`).

## Langkah berikutnya
- Fase 3: bola + papan/rim + sensor skor atas-bawah, aksi lengan/lempar + aim assist, dua ring, skor/timer, reset setelah skor, jump ball; lalu dua pemain lokal.
