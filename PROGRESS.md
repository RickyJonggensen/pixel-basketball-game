# PROGRESS

> Agent: baca file ini di awal setiap sesi (setelah BLUEPRINT.md).
> Update file ini di akhir setiap fase atau sesi kerja.

## Fase saat ini
Fase 4 — AI & Mode (selesai - Bug Fixes Done)

## Selesai
- Perbaikan Bug Bola Tembus Dinding lalu Hilang (`src/config.ts`, `src/physics/world.ts`, `src/physics/ball.ts`, `src/core/game.ts`, `scripts/wall-stress.mjs`):
  - **Dinding tebal & tinggi:** Ketebalan dinding (`wallThickness`) dinaikkan menjadi **2.5 m** dan tinggi dinding (`wallHeight`) menjadi **40 m** di `src/config.ts` dan `src/physics/world.ts`, mencegah objek menembus atau melompati batas atas/samping dinding.
  - **Continuous collision & substeps:** Bola tetap memakai properti `bullet: true`, dan `PhysicsWorld.step` kini menjalankan **3 substeps** per fixed frame (`subSteps: 3`) untuk memastikan deteksi tabrakan presisi tinggi pada kecepatan ekstrem.
  - **Batas kecepatan bola:** `BALL_MAX_SPEED` ditambahkan di `src/config.ts` dan dibatasi pada pembaruan fisik bola (`maxSpeed`).
  - **Jaring pengaman arena (Safety Net):** Game loop memeriksa posisi bola; jika bola karena suatu hal keluar batas arena (`x < -3` atau `> width + 3`, atau `y < -3` atau `> height + 5`), bola otomatis di-respawn di tengah dengan jump ball, berlaku juga di Golden Basket.
  - **Verifikasi Headless:** `node scripts/wall-stress.mjs` mensimulasikan 200 tembakan acak dengan kecepatan maksimum langsung ke dinding dan sudut ekstrem, menghasilkan **0 bola lolos (0/200)**.
  - `npm run build` bersih: `dist/assets/index-BXRw65ut.js` 260.72 kB (62.18 kB gzip). Tanpa commit.

  - **Sensor skor lebih lebar:** `RIM_SENSOR_WIDTH_SCALE = 1.4`; sensor atas/bawah kini 1.68 m (lebih lebar dari ring visual 1.2 m), dihitung dari `rimRadius` agar tidak ada angka lebar sensor terpisah.
  - **Magnet ring:** `applyMagnet` menarik bola hanya saat turun (`vy < 0`), di atas pusat ring, dan dalam `RIM_MAGNET_RADIUS = 1.5 m`; kekuatan `RIM_MAGNET_STRENGTH = 30` melemah linear di tepi radius, tidak menjamin masuk.
  - **Restitusi rendah:** `RIM_RESTITUTION = 0.35`, `BACKBOARD_RESTITUTION = 0.5` agar bola tidak memantul jauh keluar ring.
  - **Bola vs lubang:** `BALL_RADIUS_PX = 11` (diameter 0.73 m) terhadap celah dalam ring ~1.02 m, rasio ~0.72 sesuai target "jelas lebih kecil, ~0.75".
  - **Aim assist & spread:** `assistRecovery = 0.55`, `SHOT_SPREAD_NEAR/FAR = 4.6/13.5°`, `fullChargeStart = 0.6` + `fullChargeScale = 0.7` (charge tinggi mengurangi goyangan).
  - **Make rate pemain (charge ideal, 100 tembakan/jarak):** dekat **92%**, sedang **60%**, jauh **35%**, lewat tengah **16%** (target 85/65/35/12, toleransi ±10; semua lolos).
  - **Shot clock bot:** `AI_SHOT_CLOCK = 2.5 s`; `shootMinCharge` diturunkan ke `0.05` agar tembakan dekat memakai charge solver, bukan overcharge. Bot menembak normal setelah `shotSetupTime = 0.5 s` bila berada di `idealMin/MaxDistance = 2.5–12.5 m`; jika belum, shot clock memaksa lepas dari posisi mana pun (tidak ada gate jarak maksimum).
  - **Lob terhalang/terdorong:** lawan di antara bot dan ring, dorongan keras (`pushShotSpeed = 6.0`), atau perpindahan ≥ `pushDistanceDelta = 3.0 m` dari titik pegang awal memicu tembakan langsung dengan bonus charge lob. Bot selalu membidik ring lawan (diverifikasi `aimOpponentRing=100/100`).
  - **Follow-through:** setelah melepas, bot tetap di tempat selama `shootCooldown = 1.0 s` agar tidak mengejar/menangkap tembakannya sendiri; `throwClearTime` dinaikkan 0.3 → 0.6 s agar bola lob dekat tidak menabrak lengan pelempar.
  - **Verifikasi shot clock (headless):** seluruh jarak melepas 0.57–0.97 s; `blocked` 0.33 s (lob), `pushed_far` 0.67 s (lob) — semuanya < 2.5 s pada easy/normal/hard. Make rate bot normal: **92/56/43/22%**.
  - **Regresi:** `node scripts/ot-diagnose.mjs` dan `node scripts/ball-bounce.mjs` lolos; `node scripts/ai-headless.mjs easy normal hard --require-shot` menghasilkan tembakan (easy/normal 1, hard 2; hard mencetak 2 poin).
  - `npm run build` bersih: `dist/assets/index-DNzolkgr.js` 260.51 kB (62.09 kB gzip). Tanpa commit.
- Golden Basket & Overtime (OT) (`src/gameplay/match.ts`, `src/gameplay/overtime.ts`, `src/core/game.ts`, `src/render/ui.ts`, `src/config.ts`):
  - **Penyebab macet:** skor regulation yang imbang memang memicu `state='golden'`, tetapi `Match.tick` langsung `return` di fase golden sehingga `timeLeft` tetap 0 dan tidak ada jam OT; satu-satunya jalan keluar adalah skor, jadi pertandingan bisa menggantung tanpa batas. Jalur skor golden sendiri sudah benar (hasil + pemenang, tanpa hitung dobel).
  - **Jam OT:** `CONFIG.match.otMaxTime = 45` dan `Match.otTimeLeft`; hitungan hanya berjalan di state `golden`. Skor pertama (termasuk gol bunuh diri) langsung mengakhiri laga ke layar hasil dengan pemenang yang berhak; jika 45 detik habis tanpa skor, `state='over'` dengan `winner=null` (DRAW) dan tawaran main lagi.
  - **Anti-stuck OT:** `CONFIG.match.otStuckTime = 4` dan `otPileRadius = 1.8`; `src/gameplay/overtime.ts` (`classifyOvertimeStuck`) mendeteksi bola diam atau tumpukan pemain+bola. Saat batas waktu tercapai, `Game.trackOvertimeStuck` memanggil `resetPositions` (jump ball di tengah + kedua pemain kembali ke spawn). Selama golden, aturan ini menggantikan `trackStuckBall` biasa.
  - **UI:** HUD menampilkan `OT 0:45`; banner golden menampilkan sisa waktu; layar hasil menampilkan `OVERTIME OVER` / `DRAW` / `No score in overtime` beserta tawaran replay. Di layar hasil, Jump/ARM memulai ulang countdown, R kembali ke menu.
  - **Verifikasi Headless:** `node scripts/ot-diagnose.mjs` lolos semua pemeriksaan — timeout OT berakhir DRAW (`winner=null`), skor golden dan gol bunuh diri menghasilkan `scene=result` dengan pemenang benar dan tanpa double-count, serta classifier mengembalikan `null`/`still`/`pile` sesuai kondisi.
  - `npm run build` bersih: `dist/assets/index-B3EMnb3Y.js` 258.65 kB (61.45 kB gzip). Tanpa commit.
- Kekuatan Tembakan Absolut & Jangkauan Lob (`src/config.ts`, `src/physics/ragdollController.ts`):
  - **Model tenaga:** `SHOT_POWER_MIN = 8.0` dan `SHOT_POWER_MAX = 19.5` (m/s) dipakai linear terhadap charge, menggantikan clamp ke busur `requiredLaunch`. Charge penuh kini boleh melewati busur ideal sehingga lob dekat bisa naik sampai atas layar, sedangkan tembakan tengah lapangan tetap mencapai ring lawan. Bot memakai skala yang sama.
  - **Aim assist sadar drag:** `requiredLaunch` sekarang mengompensasi `ball.linearDamping` — solver bisection per sudut mencari kecepatan yang membuat bola turun tepat di target dengan sudut masuk ~60°. Sebelumnya busur mengabaikan drag sehingga tembakan jauh jatuh pendek.
  - **Bola tidak menabrak pelempar:** `throwClearTime` dinaikkan 0.2 → 0.3 s agar bola tidak memantul ke limb tepat setelah dilepas (penyebab utama tembakan dekat gagal).
  - **Tanpa atap tambahan:** hanya plafon dunia di tepi atas canvas (`world.height = 18 m`); atap fisik 11.5 m sudah dihapus.
  - **Verifikasi Headless:** `node scripts/shot-spread.mjs` — puncak charge penuh: dekat **17.59 m** (canvas 18.0 m, `top=YES`), sedang **16.29 m**, jauh **16.27 m**, lewat tengah **15.85 m**; keempat jarak tetap mencapai ring secara horizontal (`ring=YES`).
- Bola Lebih Membal & Gol Bunuh Diri (`src/config.ts`, `src/physics/world.ts`, `src/physics/ball.ts`, `src/core/game.ts`, `src/gameplay/match.ts`, `src/render/ui.ts`):
  - **Pantulan bola:** restitusi bola dan dinding/lantai/papan dinaikkan ke `0.88` di `src/config.ts`.
  - **Damping & Max Speed:** `ball.update` menerapkan batas kecepatan maksimum (`maxSpeed: 28`) dan damping udara (`linearDamping: 0.15`, `angularDamping: 0.2`) agar bola akhirnya tenang dan tidak tembus dinding; sifat `bullet` (continuous collision) tetap dipertahankan.
  - **Gol Bunuh Diri (Own Goal):** bola yang masuk ring sendiri mendeteksi pelempar terakhir; jika berasal dari tim pemilik ring tersebut, poin sah dicatat untuk **lawan** pemilik ring, dan banner menampilkan teks khusus `"OWN GOAL!"`. Sensor atas-bawah tetap berfungsi ganda dengan benar tanpa double-count.
  - **Verifikasi Headless:** harness `scripts/ball-bounce.mjs` menguji pelepasan bola dari ketinggian 3 m, 6 m, dan 10 m; seluruh bola berhasil memantul dan tenang/settle dalam waktu wajar (`2.47s` s.d. `8.52s`) tanpa kabur/tembus bounds.
  - `npm run build` sukses bersih: `dist/assets/index-CgfTTAFr.js` 256.21 kB (60.60 kB gzip). Tanpa commit.
- Penalti Akurasi Tembakan Berbasis Jarak (`src/physics/ragdollController.ts`, `src/config.ts`, `src/gameplay/ai.ts`):
  - **Aturan universal:** saat `throwBall`, jarak horizontal pelempar (torso) ke ring lawan dihitung, lalu arah dan kecepatan lemparan diberi goyangan acak yang membesar halus mengikuti jarak. Berlaku untuk pemain dan bot; fisika tetap menentukan masuk/tidak (tanpa roll persentase).
  - **Parameter `src/config.ts`:** `SHOT_SPREAD_NEAR = 3°`, `SHOT_SPREAD_FAR = 14°`, `shotSpread.curveStart/curveEnd` (4.0–22.0 m) memakai kurva smoothstep, `powerPerDeg = 0.017`, serta batas `maxDeg = 10°` / `maxPower = 0.18` agar tembakan jauh tetap mungkin masuk. Goyangan tenaga diturunkan dari goyangan arah.
  - **Kombinasi gerak:** pengali `runFactor 1.6`, `airFactor 1.35`, `pushedFactor 2.0` (di atas `pushSpeed 6.0 m/s`) menumpuk di atas goyangan jarak tanpa mengganti aim assist atau fisika yang sudah ada.
  - **Bot:** memakai `getShotSpread` yang sama; kesulitan hanya menskalakan goyangan (`easy 1.7`, `normal 1.0`, `hard 0.5`). Error arah/charge khusus AI yang lama dihapus agar aturannya benar-benar sama dengan pemain.
  - **Hook dev:** `node scripts/shot-spread.mjs` mensimulasikan 100 tembakan dengan charge ideal di 4 jarak. Hasil final: dekat **77%**, sedang **52%**, jauh **21%**, lewat tengah **6%** (target ~75/55/25/7, toleransi ±10; semua lolos). Baseline tanpa spread 100% di semua jarak.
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
- OT: skor pertama (termasuk gol bunuh diri) langsung menang; tanpa skor sampai `otMaxTime` (45 s) hasilnya `DRAW` dengan `winner = null`. Jam OT hanya berjalan di state `golden`, dan anti-stuck dihitung di `Game.trackOvertimeStuck` memakai classifier murni `classifyOvertimeStuck`.
- Atap fisik tambahan sudah dihapus; satu-satunya batas atas adalah plafon dunia di tepi canvas (18 m).
- Goyangan akurasi tembakan dihitung sekali di `RagdollController.throwBall` dari jarak torso ke ring lawan; AI hanya menskalakan `shotSpreadScale` sesuai kesulitan, sehingga pemain dan bot memakai rumus yang sama.
- `aiMaxChargeTime: 1.0` di `CONFIG.ragdoll.arm` menjadi batas charge dalam `SHOOT`, bukan timeout yang melepas bola di sembarang posisi.
- State `SHOOT` dikecualikan dari watchdog/evaluasi state sampai lepas dan cooldown selesai; reset match tetap membersihkan seluruh state AI.
- Listener klik mouse pada canvas untuk menu utama mempermudah pengujian manual tanpa keyboard.

## Langkah berikutnya
- Memulai Fase 5 — Art & Polish Visual.
