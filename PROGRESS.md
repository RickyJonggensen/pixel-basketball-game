# PROGRESS

> Agent: baca file ini di awal setiap sesi (setelah BLUEPRINT.md).
> Update file ini di akhir setiap fase atau sesi kerja.

## Fase saat ini
Fase 4 — AI & Mode (selesai - Bug Fixes Done)

## Selesai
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
    5. **Error Kesulitan (Easy besar, Hard kecil):** parameter `shootAimErrorDeg` dan `shootChargeError` diatur di `src/config.ts` per difficulty (Easy: 0 deg / 0 error, Normal/Hard disesuaikan).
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
- `aiMaxChargeTime: 1.0` di `CONFIG.ragdoll.arm` menjadi batas charge dalam `SHOOT`, bukan timeout yang melepas bola di sembarang posisi.
- State `SHOOT` dikecualikan dari watchdog/evaluasi state sampai lepas dan cooldown selesai; reset match tetap membersihkan seluruh state AI.
- Listener klik mouse pada canvas untuk menu utama mempermudah pengujian manual tanpa keyboard.

## Langkah berikutnya
- Memulai Fase 5 — Art & Polish Visual.
