# PROGRESS

> Agent: baca file ini di awal setiap sesi (setelah BLUEPRINT.md).
> Update file ini di akhir setiap fase atau sesi kerja.

## Fase saat ini
Fase 4 — AI & Mode (selesai - Bug Fixes Done)

## Selesai
- Penalti Akurasi Tembakan Berbasis Jarak (`src/physics/ragdollController.ts`, `src/config.ts`, `src/gameplay/ai.ts`):
  - **Aturan universal:** saat `throwBall`, jarak horizontal pelempar (torso) ke ring lawan dihitung, lalu arah dan kecepatan lemparan diberi goyangan acak yang membesar halus mengikuti jarak. Berlaku untuk pemain dan bot; fisika tetap menentukan masuk/tidak (tanpa roll persentase).
  - **Parameter `src/config.ts`:** `SHOT_SPREAD_NEAR = 2°`, `SHOT_SPREAD_FAR = 10°`, `shotSpread.curveStart/curveEnd` (2.5–13.5 m) memakai kurva smoothstep, `powerPerDeg = 0.02`, serta batas `maxDeg = 10°` / `maxPower = 0.18` agar tembakan jauh tetap mungkin masuk. Goyangan tenaga diturunkan dari goyangan arah.
  - **Kombinasi gerak:** pengali `runFactor 1.6`, `airFactor 1.35`, `pushedFactor 2.0` (di atas `pushSpeed 6.0 m/s`) menumpuk di atas goyangan jarak tanpa mengganti aim assist atau fisika yang sudah ada.
  - **Bot:** memakai `getShotSpread` yang sama; kesulitan hanya menskalakan goyangan (`easy 1.7`, `normal 1.0`, `hard 0.5`). Error arah/charge khusus AI yang lama dihapus agar aturannya benar-benar sama dengan pemain.
  - **Hook dev:** `node scripts/shot-spread.mjs` mensimulasikan 100 tembakan ideal (diam, charge penuh) di 4 jarak. Hasil final: dekat **76%**, sedang **53%**, jauh **20%**, lewat tengah **14%** (target ~75/55/25/7, toleransi ±10; semua lolos). Baseline tanpa spread 100% di semua jarak.
  - Regresi: `node scripts/ai-shot-flexibility.mjs` tetap melepas semua tembakan (maxDuration 0.33 s < 1.0 s); `node scripts/ai-headless.mjs easy normal hard --require-shot` tetap menghasilkan tembakan.
  - `npm run build` bersih: `dist/assets/index-DlU4ytUL.js` 255.90 kB (60.49 kB gzip). Tanpa commit.
- AI State Machine & perbaikan arah serangan (`src/gameplay/ai.ts`, `src/config.ts`):
  - Saat memegang bola, AI bergerak ke arah ring **LAWAN** (bukan ring sendiri).
  - Watchdog anti-stuck tetap aktif untuk state non-tembakan; state `SHOOT` tidak dapat dipotong watchdog maupun evaluasi reaksi.
  - Debug log state AI aktif di mode dev (`window.__aiDebug = true` atau `showDebugHud`).
- Peningkatan Logika Tembakan AI yang Fleksibel terhadap Jarak:
  - **Penyebab Lama:** AI sebelumnya mengharuskan jarak statis dan pelepasan probabilistik per tick, sehingga jika didorong menjauh ia menahan charge tanpa pernah melepaskan tembakan atau gagal menilai target.
  - **Perbaikan & Implementasi:**
    1. **Batas Waktu Absolut di `SHOOT`:** lengan WAJIB dilepas saat `aiMaxChargeTime` (1.0 s) habis atau charge mencapai target, apa pun kondisi jaraknya.
    2. **Fleksibilitas Jarak:** `RagdollController.getShotChargeForTarget(target)` menghitung kecepatan luncur awal yang dibutuhkan (`requiredLaunch`) berdasarkan model balistik yang sama dengan `throwBall`. Target charge dihitung dari jarak dan selisih tinggi ke ring lawan.
    3. **Reposisi & Hysteresis:** latch masuk di `shootMaxDistance` (12.5 m), batal jika melebihi max + hysteresis (13.7 m). Jika terlalu dekat (`< shootMinDistance` 1.6 m), AI mundur (`tooCloseBackoff`) atau melompat (`tooCloseJumpChance`).
    4. **Safety Terjatuh/Hilang Bola:** jika AI terjatuh atau bola lepas saat SHOOT, state segera dialihkan ke `RECOVER` atau `CHASE_BALL`.
    5. **Error Kesulitan (Easy besar, Hard kecil):** dulu memakai `shootAimErrorDeg`/`shootChargeError`; sekarang digantikan skala goyangan jarak `shotSpread.difficultyScale` (lihat entri penalti jarak di atas).
  - **Verifikasi Headless:** harness `scripts/ai-shot-flexibility.mjs` mensimulasikan AI memegang bola pada 5 jarak berbeda (near, medium, far, max, pushed_away) serta 20 percobaan sukses per kesulitan. Hasil: **100% tembakan terlepas dalam batas waktu di semua jarak**, dan persentase masuk tercatat dengan sukses.
  - `npm run build` berhasil bersih (`dist/assets/index-m45eNOdQ.js` 254.99 kB / 60.12 kB gzip). PROGRESS diperbarui, tanpa commit.
- Menu & Bug 2 Fix (`src/render/ui.ts`, `src/core/game.ts`):
  - Pemilihan tingkat kesulitan (Easy/Normal/Hard) dan mode game (1P vs AI / 2 Pemain) bisa via klik mouse (kotak UI) ATAU tombol panah / W/S.
  - Opsi aktif ditampilkan dengan jelas berbingkai warna cerah.
  - Petunjuk "jump" dihapus dari menu; kontrol hanya tampil saat countdown/match.
  - Tombol MULAI diperjelas ("Press Enter or Space to START").
- Browser lokal untuk uji manual tersedia di `http://localhost:5173/`; pemeriksaan console awal tidak menemukan error.
- `npm run build` (`tsc --noEmit && vite build`) bersih: `dist/assets/index-B5dtSWqs.js` 252.80 kB (59.63 kB gzip).

## Sedang dikerjakan
- —

## Bug diketahui / batasan
- UI menu menggunakan teks dan panel polos bergaya pixel art sesuai batasan MVP Fase 4.

## Catatan keputusan penting / Decision Log
- Goyangan akurasi tembakan dihitung sekali di `RagdollController.throwBall` dari jarak torso ke ring lawan; AI hanya menskalakan `shotSpreadScale` sesuai kesulitan, sehingga pemain dan bot memakai rumus yang sama.
- `aiMaxChargeTime: 1.0` di `CONFIG.ragdoll.arm` menjadi batas charge dalam `SHOOT`, bukan timeout yang melepas bola di sembarang posisi.
- State `SHOOT` dikecualikan dari watchdog/evaluasi state sampai lepas dan cooldown selesai; reset match tetap membersihkan seluruh state AI.
- Listener klik mouse pada canvas untuk menu utama mempermudah pengujian manual tanpa keyboard.

## Langkah berikutnya
- Memulai Fase 5 — Art & Polish Visual.
