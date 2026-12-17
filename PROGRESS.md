# PROGRESS

> Agent: baca file ini di awal setiap sesi (setelah BLUEPRINT.md).
> Update file ini di akhir setiap fase atau sesi kerja.

## Fase saat ini
Fase 4 — AI & Mode (selesai: mekanik tendang otomatis berbasis kecepatan + verifikasi headless PASS). Branch `master`, tanpa commit.

## Selesai
- **Mekanik tendang otomatis berbasis kecepatan** (`src/config.ts`, `src/physics/ragdollController.ts`, `src/core/game.ts`, `src/gameplay/ai.ts`, `src/core/input.ts`, `src/render/ui.ts`):
  - Mode charge/genggam dan charge bar dihapus total dari gameplay, input, UI, dan config. Input pemain hanya gerak (kiri/kanan) + lompat.
  - Bola ditendang otomatis saat menyentuh bagian tubuh mana pun. Kekuatan = `baseSpeed + speedGain * |vx pemain|`, dikalikan power bagian tubuh: lengan/kaki `1.0`, torso/kepala `0.7`. Cooldown per pemain `0.25 s`.
  - Elevasi diinterpolasi dari `angleSlow` 55–58° ke `angleFast` 60–63° mengikuti kecepatan lari, ditambah jitter `±0.3°`, bonus udara `2°`, dan bias arah ke ring lawan `hoopBias: 0.6`.
  - Lengan berayun otomatis ke arah bola saat dekat (`updateAutoArm`).
  - Tendangan diantrekan saat `begin-contact` lalu dieksekusi setelah `physics.step()` (antrean `pendingKicks`), memakai `captureKickSpeed()` pra-solver (`max(|torso.vx|, |currentSpeed|)`) agar impuls solver dan ayunan langkah tidak mengubah tenaga.
  - Bola diberi `kickImmunityTime: 0.4 s` (filter tabrakan karakter dilepas sesaat) dan dipisahkan `kickSeparation: 0.08` searah lintasan agar tidak memantul ke penendang.
- **Kalibrasi dan fisika bola/ring** (`src/config.ts`, `src/physics/ball.ts`, `src/physics/hoop.ts`, `src/core/game.ts`):
  - `baseSpeed: 15.16`, `speedGain: 0.2`; `RIM_MAGNET_RADIUS = 3.2`, `RIM_MAGNET_STRENGTH = 42`; lebar sensor `1.5 × rimRadius`; magnet hanya menarik saat bola turun di atas pusat ring.
  - Dinding static tebal 2.5 m / tinggi 40 m, bola `bullet`, 3 substep, clamp `BALL_MAX_SPEED`; safety net respawn jump ball di tengah jika bola keluar arena, termasuk saat Golden Basket.
  - Skor tetap hanya sah jika melewati sensor atas lalu bawah berurutan; gol bunuh diri memberi poin ke lawan pemilik ring dengan teks khusus.
- **AI 4 state** (`src/gameplay/ai.ts`, `src/config.ts`):
  - State: `CHASE_BALL`, `POSITION`, `ATTACK`, `RECOVER`; input hanya gerak + lompat; watchdog anti-stuck tetap ada.
  - Saat bola masih tinggi (ketinggian energi `y + vy²/(2g) > attackBallHeight: 1.2`), bot menunggu aman di `idealX + awaySign * highBallWaitOffset` (`5.0`) agar kontak terjadi di tanah dengan lari penuh, bukan sentuhan lengan udara.
  - Saat bola terlalu dekat ring lawan (`ballDeep`), bot camp di `idealX - ringDir * campWaitOffset` (`3.5`) sambil menunggu rebound; anti-buntu melompat setelah dekat bola tanpa tendangan ≥ 3 s.
  - Proteksi sudut sendiri: `ownCornerMargin: 2.5` dan `cornerRetreat: 2.8`; bot tidak mengejar bola ke belakang papan/pojok ring sendiri.
  - Kesulitan hanya mengatur kecepatan gerak, waktu reaksi, dan probabilitas salah langkah: easy `0.95 / 0.3 s / 0.2`, normal `1.0 / 0.18 s / 0.12`, hard `1.03 / 0.06 s / 0.02`.
- **Verifikasi headless (semua PASS):**
  - `node scripts/momentum-shot.mjs`: tabel kecepatan 0→4.5 m/s menghasilkan launch 15.16→16.06 m/s, sudut 56.50→59.83°, puncak 7.99→9.64 m; make rate midfield 119/200 (59.5%) di band 50–60% (info easy 0.9x 77.5%, hard 1.1x 45.0%).
  - `node scripts/ai-headless.mjs easy normal hard`: PASS semua — easy 0-2 (4 kicks), normal 0-4 (4 kicks), hard 0-2 (8 kicks); setiap kesulitan bot B mencetak ≥ 1 gol dan ≥ 1 tendangan dalam 60 detik. Dummy tim A diparkir di dekat dinding kanan (`world.width - 1.5`) agar tidak memblokir jalur tembakan B; reset anti-stuck disamakan dengan `Game.resetJumpBall` (hanya bola/ring/antrean).
  - `node scripts/wall-stress.mjs`: 400 tembakan (200 kiri + 200 kanan), 0 lolos.
  - `node scripts/ball-bounce.mjs`: drop 3/6/10 m settle pada 2.42/4.72/8.37 s; semua lolos.
  - `node scripts/ot-diagnose.mjs`: classifier `still`/`pile`/`null` OK; timeout OT → DRAW; skor golden dan own-goal menghasilkan pemenang benar tanpa double-count.
- **Build:** `npm run build` bersih (`tsc --noEmit && vite build`), `dist/assets/index-DV_BN5hf.js` 254.59 kB (60.30 kB gzip).
- **Dokumentasi:** `BLUEPRINT.md` bagian 6.4, 7.3, 8.1 dan Decision Log diperbarui; seluruh skrip diagnostik sementara (`scripts/_*.mjs`) dihapus.

## Sedang dikerjakan
- —

## Bug diketahui / batasan
- Tidak ada blocker yang diketahui. Catatan: karena ragdoll tinggi (~5,5 m), jangkauan lengan bisa mencapai bola di ketinggian ~2,2 m; AI sengaja menahan diri saat energi bola tinggi agar tidak melakukan tendangan udara yang overshoot.

## Catatan keputusan penting / Decision Log
- Semua keputusan tuning dan desain Fase 4 tercatat di `BLUEPRINT.md` bagian 17 (Decision Log), termasuk kalimat keputusan mekanik tendang otomatis, kalibrasi 15.16/0.2, magnet 3.2/42, sensor 1.5×, antrean tendangan pasca-solver, tuning AI, dan penyesuaian harness.
- Pemain dan bot memakai aturan tendangan yang sama; kesulitan AI hanya mengubah kecepatan, reaksi, dan probabilitas salah langkah.

## Langkah berikutnya
- Fase 5 — Art & Polish Visual (lihat `BLUEPRINT.md`).
