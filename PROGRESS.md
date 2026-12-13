# PROGRESS

> Agent: baca file ini di awal setiap sesi (setelah BLUEPRINT.md).
> Update file ini di akhir setiap fase atau sesi kerja.

## Fase saat ini
Fase 3 — Bola, Ring, Skor (selesai)

## Selesai
- Bola basket (`src/physics/ball.ts`): dynamic circle, `bullet: true` anti-tunneling, restitution/friksi dari `CONFIG.ball`; bisa dipegang (velocity servo, collision karakter dimatikan saat dipegang dan 0.2 s setelah dilepas) dan dilempar.
- Dua ring (`src/physics/hoop.ts`): papan static (`categoryHoop`), dua rim post static (`categoryRim`, hanya bertabrakan dengan bola), jaring visual, sensor skor atas + bawah (`categorySensor`, hanya mendeteksi bola).
- Sensor skor hanya sah jika bola menyentuh sensor **atas lalu bawah** dalam `hoop.sensorWindow` 1.5 s **dan** kecepatan vertikal bola di sensor bawah `<= 0` (anti tembakan dari bawah setelah memantul); cooldown 0.5 s mencegah double-count. State sensor ikut di-reset lewat `hoop.reset()` saat reset posisi / jump ball.
- Aksi lengan (`src/physics/ragdollController.ts`): tahan `S`/`Space` (P1) atau `Down`/`Enter` (P2) di dekat bola untuk grab + charge hingga 0.7 s; lepas untuk melempar. Arah bidik dibantu aim assist balistik sudut masuk 55° (dapat dimatikan via `CONFIG.ragdoll.arm.assistEnabled`).
- Dua pemain lokal (`src/core/input.ts`, `src/physics/ragdoll.ts`): P1 A/D + W + S/Space (`groupIndex: -1`), P2 panah kiri/kanan + atas + bawah/Enter (`groupIndex: -2`) — self-collision off per tim, antar tim tetap bertabrakan.
- Aturan match (`src/gameplay/match.ts`, `src/core/game.ts`): 2 poin normal, 3 poin jika origin lemparan tim pencetak skor ≥ 7.5 m dari ring (own goal tetap 2 poin). Timer 60 s; skor memicu jeda 1.2 s lalu reset posisi + jump ball di tengah `(16, 9)`. Seri saat waktu habis → Golden Basket (skor berikutnya menang), lalu layar hasil. `R` restart kapan saja.
- Anti-stuck: bola diam `< 0.45 m/s` selama 3 s tanpa pemain dalam radius 2.6 m → reset jump ball ke tengah.
- HUD (`src/render/ui.ts`, `src/render/renderer.ts`): scoreboard BLUE/RED, timer, banner skor, overlay hasil, bar charge di atas kepala, teks kontrol dua pemain (Bahasa Inggris).
- `npm run build` (`tsc --noEmit && vite build`) bersih: `dist/assets/index-CGb82ncZ.js` 243.76 kB (57.28 kB gzip).

## Sedang dikerjakan
- Tuning gerak jalan ragdoll selesai (target 4 detik dari ujung ke tengah lapangan tercapai).

## Bug diketahui / batasan
- Semua visual masih placeholder prosedural (balok/warna); sprite asli baru Fase 5.
- Bar charge tipis dan teks kontrol kecil; HUD final baru Fase 6.
- Aim assist bersifat on/off (`arm.assistEnabled`), belum ada blending parsial. Sudut masuk 55° dengan fallback 65° jika target tidak terjangkau.
- Papan ring tipis secara visual (ketebalan 0.14 m) walau collision-nya benar.
- Bola bisa masuk ring sendiri (own goal) dan tetap memberi 2 poin untuk tim lawan — sesuai aturan basket, belum ada pencegahan.
- Belum ada SFX, partikel, shake, slow-mo, atau jaring animasi (Fase 5/6).
- `showDebugHud` dimatikan; FPS/state tetap bisa dibaca lewat `window.__ragdollGame` saat dev.

## Catatan penting / keputusan baru
- Aturan efisiensi request ditambahkan ke `AGENTS.md` (membaca/mengedit file harus utuh/sekaligus, hindari pencarian berulang).
- `Hoop.reset()` ditambahkan dan dipanggil saat `resetPositions()` / `resetJumpBall()` agar state `armed`/cooldown tidak terbawa setelah reset atau restart.
- Sensor bawah ring mensyaratkan `ballVy <= 0` saat kontak untuk mencegah pantulan dari bawah memicu skor setelah menyentuh sensor atas.
- Perhitungan jarak 3 poin memvalidasi `lastThrow.team === hoop.surgeTeam` agar own-goal pantulan jarak jauh tidak dihitung 3 poin.
- **Tuning gerak jalan (`src/config.ts`, `src/physics/ragdollController.ts`)**: Menambahkan parameter `move: { maxSpeed: 4.5, accelTime: 0.4, decelTime: 0.15 }`. Kecepatan horizontal dikendalikan lewat rampa halus (linear ramping), menghilangkan sentakan/slip kaki, sehingga waktu tempuh dari dinding ujung (`x = 12.5` atau `x = 19.5`) ke tengah lapangan (`x = 16.0`, jarak `3.5` meter) ditempuh dalam waktu efektif ~4.0 detik (termasuk akselerasi awal 0.4 detik).

## Langkah berikutnya
- Melanjutkan implementasi penuh Fase 4 (AI & Mode).
