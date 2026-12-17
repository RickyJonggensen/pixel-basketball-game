# BLUEPRINT — Ragdoll Basketball (working title: "Ragdoll Hoops")

> File ini adalah SUMBER KEBENARAN proyek. Agent (opencode) WAJIB membaca file ini
> di awal setiap sesi, lalu membaca `PROGRESS.md`. Jangan menyimpang dari keputusan di sini
> tanpa mencatat alasannya di bagian "Decision Log" paling bawah.

---

## 0. Cara Kerja Agent (BACA DULU)

1. Awal sesi: baca `BLUEPRINT.md` dan `PROGRESS.md`.
2. Kerjakan HANYA satu fase (lihat Bagian 12) per sesi/prompt. Jangan lompat fase.
3. Setelah fase selesai: jalankan `npm run build` dan `npm run dev`, pastikan tidak ada error, lalu update `PROGRESS.md` (apa yang selesai, apa yang rusak, langkah berikut).
4. Jangan menulis ulang file yang sudah jalan kecuali diminta. Ubah seminimal mungkin.
5. Semua angka tuning (gravitasi, kekuatan lompat, dll.) ditaruh di `src/config.ts`, JANGAN hardcode tersebar.
6. Jika ada keputusan ambigu, pilih opsi paling sederhana yang sesuai blueprint, lalu catat di Decision Log.
7. Game harus SELALU bisa dijalankan di akhir tiap fase (tidak boleh meninggalkan state rusak).

---

## 1. Konsep Singkat

Game olahraga 2D side-view bergaya ragdoll physics (mirip game olahraga fisika kocak di CrazyGames seperti Soccer Physics / Football Legends), tapi versi **basket**.

- Karakter berupa ragdoll pixel-art yang bergerak "lucu & kacau" karena fisika.
- Dua tim: **Biru (Team A)** vs **Merah (Team B)**.
- Dua ring, satu di tiap sisi layar. Masukkan bola ke ring lawan.
- Pertandingan singkat (60–90 detik per ronde), mudah dipahami, cocok HTML5 browser + mobile.
- Kontrol sederhana (sedikit tombol), skill ceiling datang dari fisika.

**Pilar desain:**
1. Fisika ragdoll yang lucu tapi bisa dikontrol (bukan murni chaos).
2. Siap main dalam <5 detik dari membuka game.
3. Pixel art konsisten dengan referensi.
4. Ringan (60 FPS di HP kelas menengah).

---

## 2. Tech Stack (WAJIB)

| Hal | Pilihan |
|---|---|
| Bahasa | TypeScript |
| Bundler | Vite |
| Render | HTML5 Canvas 2D (tanpa framework game berat) |
| Fisika | **planck.js** (port Box2D; mendukung revolute joint + angle limit + motor, penting untuk ragdoll) |
| Audio | WebAudio via library kecil (howler.js) atau WebAudio langsung |
| Target | Browser desktop + mobile, siap submit ke **CrazyGames** (HTML5 SDK) |
| Aset | PNG pixel-art + sfx; kalau belum ada, pakai placeholder prosedural |

Jangan pakai: Phaser, Unity, atau library besar lain (ukuran build dijaga kecil, target < 5 MB awal).

Matter.js TIDAK dipakai karena tidak punya angle limit joint bawaan.

---

## 3. Resolusi & Rendering

- Resolusi internal tetap: **960 x 540** (16:9).
- Canvas di-scale ke layar dengan menjaga rasio (letterbox), `image-rendering: pixelated`, `ctx.imageSmoothingEnabled = false`.
- Skala fisika: **30 px = 1 meter**.
- Fixed timestep fisika **1/60 s**, render dengan interpolasi. Batasi delta agar tidak "meledak" saat tab di-background.
- Kamera statis (seluruh lapangan terlihat). Efek kecil: screen shake saat dunk/skor.
- Z-order gambar: background → ring bagian belakang → karakter belakang → bola → karakter depan → ring bagian depan (jaring) → efek/partikel → UI.

---

## 4. Struktur Folder

```
/
├─ BLUEPRINT.md
├─ PROGRESS.md
├─ index.html
├─ package.json
├─ vite.config.ts
├─ public/
│  └─ assets/
│     ├─ sprites/
│     │  ├─ team_blue/   (head_smile, head_tongue, head_cool, torso, upper_arm, lower_arm, upper_leg, lower_leg)
│     │  ├─ team_red/    (sama)
│     │  ├─ balls/       (basketball, golden, beach, bowling, giant)
│     │  ├─ hoops/       (classic, streetball, snowy, beach)
│     │  └─ backgrounds/ (gym, snow, beach, rooftop)
│     └─ audio/
└─ src/
   ├─ main.ts
   ├─ config.ts            (SEMUA angka tuning)
   ├─ core/
   │  ├─ game.ts           (loop utama, state machine)
   │  ├─ input.ts          (keyboard, touch, gamepad opsional)
   │  ├─ assets.ts         (loader + fallback placeholder)
   │  └─ audio.ts
   ├─ physics/
   │  ├─ world.ts
   │  ├─ ragdoll.ts        (bangun badan + joint)
   │  ├─ ragdollController.ts (gerak, lompat, ayun lengan)
   │  ├─ ball.ts
   │  └─ hoop.ts           (rim sensor, papan, jaring visual)
   ├─ gameplay/
   │  ├─ match.ts          (skor, timer, reset posisi)
   │  ├─ ai.ts
   │  ├─ modes.ts
   │  └─ powerups.ts       (fase lanjut)
   ├─ render/
   │  ├─ renderer.ts
   │  ├─ characterRenderer.ts
   │  ├─ effects.ts        (partikel, shake)
   │  └─ ui.ts
   ├─ scenes/              (menu, select, match, result)
   └─ platform/
      └─ crazygames.ts     (wrapper SDK, aman jika SDK tidak ada)
```

---

## 5. Aset & Art Style (Referensi dari Pemilik)

Gaya: **pixel art outline hitam tebal**, warna cerah jenuh, kepala botak polos, jersey nomor "1", sepatu putih-biru/merah.

### 5.1 Bagian karakter (per tim)
- **Head**: 3 ekspresi → `smile` (normal), `tongue` (kena hantam/jatuh/stun), `cool` (kacamata hitam, saat mencetak skor/menang)
- **Torso**: jersey bernomor 1 (satu sprite per tim)
- **Upper arm / Lower arm**: lengan atas & bawah dengan wristband
- **Upper leg / Lower leg**: celana pendek, kaos kaki, sepatu
- Tim Biru: jersey `#1F5FE0`-ish; Tim Merah: jersey merah. Tinggal beda warna palet.

Sprite referensi sering punya beberapa variasi per bagian (pose sudut berbeda). Untuk MVP: **pakai SATU sprite per bagian** dan putar sesuai rotasi body fisika. Variasi sprite hanya dipakai jika sempat (polish).

### 5.2 Bola & Props
Basketball (default), Golden Basketball, Beach Ball (ringan, memantul tinggi), Bowling Ball (berat), Giant Basketball (besar).

### 5.3 Ring/Papan
Classic Indoor, Streetball (papan grafiti), Snowy Outdoor, Beach Umbrella.

### 5.4 Lingkungan
Classic Gym (lantai kayu), Snowy Outdoor Court, Sunny Beach Court, Rooftop Court (sunset).
Tiap lingkungan = background + lantai + (opsional) modifier fisika (lihat Bagian 9).

### 5.5 Aturan Aset untuk Agent
- Aset asli akan diletakkan pemilik di `public/assets/...`. Agent TIDAK bisa membuat PNG pixel-art bagus, jadi:
  1. Buat **placeholder prosedural** (kotak/lingkaran berwarna dengan outline hitam, 2–3 px) untuk setiap bagian agar game langsung bisa dimainkan.
  2. Loader (`assets.ts`) harus mencoba memuat PNG; kalau file tidak ada, otomatis pakai placeholder. Penggantian aset = cukup taruh file dengan nama yang benar.
- Pivot sprite: titik sendi (ujung atas lengan/kaki, bawah kepala) — definisikan di tabel `SPRITE_PIVOTS` di `config.ts`.
- Penamaan file: `snake_case`, contoh `team_blue/upper_arm.png`.

---

## 6. Ragdoll Spec (INTI GAME)

### 6.1 Body (11 bagian)
`head`, `torso`, `upperArmL/R`, `lowerArmL/R`, `upperLegL/R`, `lowerLegL/R`

Tiap bagian = dynamic body dengan fixture box/kapsul kecil. Ukuran (px, sebelum skala): head ~ 40x40, torso ~ 44x60, upper arm ~ 14x28, lower arm ~ 14x26, upper leg ~ 20x30, lower leg ~ 18x34. (Tuning di config.)

### 6.2 Joint (revolute, dengan limit)
| Joint | Limit sudut (derajat) | Catatan |
|---|---|---|
| head–torso (leher) | -35 .. 35 | spring lemah agar kepala "goyang" |
| torso–upperArm (bahu) | -170 .. 170 | motor dipakai untuk ayun |
| upperArm–lowerArm (siku) | 0 .. 140 | hanya menekuk satu arah |
| torso–upperLeg (pinggul) | -90 .. 70 | motor untuk melangkah |
| upperLeg–lowerLeg (lutut) | -120 .. 0 | hanya menekuk satu arah |

### 6.3 Collision filtering
- Bagian tubuh **tim yang sama TIDAK bertabrakan satu sama lain** (self-collision off) agar tidak nyangkut.
- Karakter beda tim saling bertabrakan (dorong-dorongan seru), tapi gaya dorong dibatasi.
- Semua bertabrakan dengan lantai, dinding, papan, dan bola.
- Ring (rim) hanya bertabrakan dengan bola (bukan karakter) agar karakter bisa "nge-dunk" tanpa nyangkut.

### 6.3b Kestabilan
- Torso diberi **PD controller** (torsi penegak) agar cenderung tegak, kekuatan bisa dikurangi saat "stun".
- Damping sudut & linear moderat supaya tidak jitter.
- Batas kecepatan maksimum tiap body agar tidak tembus dinding (tunneling). Gunakan `bullet` untuk bola.

### 6.4 Kontrol karakter
Dua aksi dasar + gerak:

| Aksi | P1 | P2 | Mobile |
|---|---|---|---|
| Kiri/Kanan | A / D | ← / → | tombol layar kiri |
| Lompat | W | ↑ | tombol layar |
| Tendang | otomatis (sentuh bola) | otomatis (sentuh bola) | otomatis |

- **Gerak**: motor kaki melangkah bergantian + gaya horizontal kecil pada torso (agar responsif).
- **Lompat**: hanya jika kaki menyentuh tanah (sensor foot contact); impuls ke atas pada torso + kaki. Ada cooldown pendek.
- **Tendang otomatis**: begitu bola menyentuh bagian tubuh mana pun, bola langsung ditendang ke arah ring lawan. Kekuatan = `HIT_BASE_SPEED + HIT_SPEED_GAIN * |vx pemain|` (lari cepat = tendangan lebih keras), sudut elevasi diinterpolasi dari lambat ke cepat plus jitter kecil, dan lengan full power sedangkan torso/kepala lebih lemah. Ada cooldown singkat per pemain. Lengan tetap berayun otomatis ke arah bola saat dekat (kosmetik/kinetik, tanpa tombol).
- Karakter menghadap ke arah gerak terakhir (flip sprite horizontal).
- **Stun**: jika torso terkena benturan keras/terjatuh terbalik, ekspresi kepala jadi `tongue` selama ~1 detik dan kontrol melemah.

---

## 7. Aturan Pertandingan

### 7.1 Format
- 1v1 (utama). Mode lain di Bagian 8.
- Ronde berdurasi **60 detik** (konfigurabel). Skor tertinggi menang. Seri → **Golden Basket** (skor berikutnya menang).
- Skor: dunk/tembakan normal = **2 poin**; tembakan dari jarak jauh (di luar garis tengah-area) = **3 poin**. Kenapa disederhanakan: tidak butuh garis tiga angka rumit.

### 7.2 Alur
`MENU → PILIH MODE/TIM/ARENA → COUNTDOWN 3-2-1 → PLAY → (skor: slow-mo singkat + reset posisi) → WAKTU HABIS → HASIL → ULANG / MENU`

### 7.3 Bola & Ring
- Bola = circle dynamic dengan restitution ~0.7, friksi ~0.4 (angka di config, beda tiap tipe bola).
- Ring = dua sensor: **sensor atas** dan **sensor bawah** di dalam lingkaran ring. Skor dihitung **hanya jika bola melewati sensor atas lalu sensor bawah berurutan dari atas ke bawah** (anti-curang dari bawah).
- Papan (backboard) = static solid, bola memantul. Rim = dua titik static kecil di kiri-kanan lubang (bola bisa "nyangkut & muter" ala asli).
- Jaring = efek visual (verlet/sprite sederhana), tidak memengaruhi fisika berat.
- **Tendang otomatis menggantikan genggam + aim assist**: arah tendangan dibias kuat ke ring lawan (`hoopBias` di config) dengan jitter elevasi kecil, sehingga lari menembus bola = percobaan skor. Make rate midfield dikalibrasi ~50–60% (harness `scripts/momentum-shot.mjs`).
- Anti-stuck: bola diam > 3 detik di titik tak terjangkau → respawn dari tengah dengan jump ball.
- Tidak ada aturan traveling/foul. Bebas dorong.

### 7.4 Setelah skor
- Efek: partikel, shake kecil, kepala pencetak skor jadi `cool`, kepala yang kebobolan `tongue`.
- Reset: karakter & bola kembali ke posisi awal (tanpa reload scene), jeda ~1.2 detik.

---

## 8. Mode Game

| Mode | Deskripsi | Fase |
|---|---|---|
| **VS AI** | 1 pemain vs komputer, 3 level kesulitan | MVP |
| **2 Pemain Lokal** | Satu keyboard / dua sisi layar sentuh | MVP |
| **Turnamen** | 4 lawan beruntun, tiap lawan beda arena/aturan | Fase lanjut |
| **Practice** | Sendirian, tanpa timer | Fase lanjut |
| **Online** | TIDAK dalam scope awal | — |

### 8.1 AI (sederhana, state machine)
State: `CHASE_BALL` (kejar bola), `POSITION` (jaga antara bola dan ring sendiri), `ATTACK` (berlari menembus bola ke arah ring lawan agar tendang otomatis terjadi), `RECOVER` (bangun setelah jatuh).
- Input AI = sama persis dengan pemain (kiri/kanan/lompat) agar adil; tendangan terjadi otomatis lewat kontak fisika.
- Kesulitan mengatur: kecepatan gerak, waktu reaksi, probabilitas salah langkah (tanpa mengubah aturan tendangan).
- Tambahkan sedikit noise agar tidak robotik.

---

## 9. Variasi (Konten)

### 9.1 Arena & modifier
| Arena | Modifier |
|---|---|
| Classic Gym | normal |
| Snowy Outdoor | lantai licin (friksi rendah) |
| Sunny Beach | lantai pasir (friksi tinggi, lompat sedikit lebih rendah) |
| Rooftop | normal + angin ringan opsional |

### 9.2 Bola
Basketball (normal), Golden (sama, hanya visual/skor bonus mode), Beach Ball (ringan, bouncy), Bowling (berat, tidak memantul), Giant (besar, ring lebih mudah dimasuki).

### 9.3 Ring
Classic, Streetball, Snowy, Beach Umbrella — murni kosmetik di MVP (mengikuti arena); hitbox sama.

### 9.4 Power-up (fase lanjut, bukan MVP)
Muncul acak di lapangan: Speed boost, Mega jump, Bola raksasa, Freeze lawan 1 detik. Durasi pendek, tampil ikon di atas kepala.

---

## 10. UI/UX

- Font pixel (mis. "Press Start 2P" / "Silkscreen", ditanam lokal, bukan CDN eksternal).
- Layar: Menu utama (Play, Mode, Setting), Pilih Tim (warna + 3 ekspresi preview), Pilih Arena/Bola, HUD (skor besar atas, timer tengah, nama tim), Layar Hasil.
- Tombol sentuh besar (≥ 64px), tidak menutupi lapangan, aktif otomatis di perangkat sentuh.
- Setting: Suara on/off, Aim assist on/off, Kesulitan.
- Bahasa UI: **Inggris** (target global CrazyGames).
- Tutorial singkat 5 detik di match pertama (gambar kontrol).

---

## 11. Audio

SFX: bounce bola, swish (masuk jaring), clang (kena rim), tabrakan badan, lompat, peluit start/end, sorak singkat saat skor.
Musik: loop pendek ceria per arena (opsional, bisa belakangan).
Aturan: audio dimulai setelah interaksi pertama pengguna (kebijakan browser), ada mute global, volume diredam saat iklan CrazyGames tampil.

---

## 12. Roadmap Fase (kerjakan BERURUTAN)

### Fase 1 — Fondasi
- Setup Vite + TS + planck.js, canvas 960x540 ter-scale, game loop fixed timestep.
- Lantai, dinding, debug-draw fisika.
- Input keyboard.
- **Selesai jika**: kotak jatuh dan bisa digerakkan, FPS stabil, tanpa error.

### Fase 2 — Ragdoll
- Bangun 11 bagian + joint + limit + collision filter.
- Gerak, lompat, torso PD controller.
- Render pakai placeholder (kotak berwarna per bagian).
- **Selesai jika**: satu karakter bisa berjalan, melompat, jatuh, dan bangun/tegak lagi tanpa jitter parah.

### Fase 3 — Bola, Ring, Skor
- Bola, papan, rim, sensor atas-bawah, aksi lengan/lempar + aim assist.
- Dua ring, skor, timer, reset setelah skor, jump ball.
- **Selesai jika**: dua pemain lokal bisa bertanding satu ronde penuh dan skor tercatat benar.

### Fase 4 — AI & Mode
- AI state machine, 3 kesulitan, mode VS AI.
- Alur scene: menu → pilih → match → hasil.
- **Selesai jika**: bisa memainkan satu ronde melawan AI dari menu sampai hasil lalu ulang.

### Fase 5 — Art & Polish Visual
- Integrasi sprite asli (Bagian 5), ekspresi kepala dinamis, flip arah.
- 4 arena + modifier, tipe bola, jenis ring.
- Partikel, shake, jaring animasi, slow-mo skor.

### Fase 6 — Audio, UI Lengkap, Mobile
- SFX/musik, HUD final, setting, kontrol sentuh, tutorial.

### Fase 7 — Konten Lanjut
- Turnamen, power-up, practice mode, penyimpanan progres (localStorage).

### Fase 8 — Rilis CrazyGames
- Integrasi SDK (Bagian 13), optimasi ukuran, uji berbagai ukuran layar, QA checklist (Bagian 14).

---

## 13. Integrasi CrazyGames (Fase 8)

- Muat SDK resmi CrazyGames; bungkus semua pemanggilan di `platform/crazygames.ts` dan buat **aman jika SDK tidak tersedia** (mode dev lokal).
- Panggil `gameplayStart` saat match dimulai dan `gameplayStop` saat selesai/pause.
- Iklan midgame hanya di jeda alami (setelah hasil ronde), bukan saat bermain; mute game saat iklan.
- Jangan ada link eksternal, branding lain, atau tombol "more games" sendiri.
- Simpan data via localStorage (atau API data SDK jika tersedia).
- Pastikan game fokus otomatis, tidak men-scroll halaman (cegah default tombol panah/space).

---

## 14. QA Checklist (sebelum dianggap selesai)

- [ ] 60 FPS di laptop biasa; ≥ 45 FPS di HP menengah
- [ ] Ragdoll tidak meledak/tembus dinding setelah 10 menit main
- [ ] Bola tidak bisa tersangkut permanen
- [ ] Skor hanya bertambah dari atas ke bawah ring, tidak double-count
- [ ] Tab di-background lalu kembali: game tidak rusak
- [ ] Resize/rotate layar tetap benar
- [ ] Tidak ada error konsol; tidak ada request jaringan eksternal selain SDK
- [ ] Ukuran build awal kecil (< 5 MB)
- [ ] Semua aset gagal-muat punya fallback

---

## 15. Template Prompt untuk opencode

Gunakan pola ini setiap sesi:

```
Baca BLUEPRINT.md dan PROGRESS.md terlebih dahulu.
Kerjakan HANYA Fase <N>: <nama fase>.
Ikuti tech stack, struktur folder, dan kriteria "Selesai jika" di blueprint.
Jangan mengerjakan fase lain. Semua angka tuning masuk src/config.ts.
Di akhir: jalankan build, perbaiki error, lalu update PROGRESS.md
(selesai / belum / bug diketahui / langkah berikutnya).
```

Contoh prompt perbaikan:
```
Baca BLUEPRINT.md bagian 6 (Ragdoll Spec) dan PROGRESS.md.
Masalah: <jelaskan bug>. Perbaiki tanpa mengubah fase lain,
dan catat penyebab & solusinya di PROGRESS.md.
```

---

## 16. Template PROGRESS.md (buat file ini di awal)

```
# PROGRESS
## Fase saat ini: 1
## Selesai
- (kosong)
## Sedang dikerjakan
- (kosong)
## Bug diketahui
- (kosong)
## Langkah berikutnya
- Mulai Fase 1
```

---

## 17. Decision Log

| Tanggal | Keputusan | Alasan |
|---|---|---|
| (awal) | planck.js, bukan Matter.js | butuh angle limit & motor joint untuk ragdoll |
| (awal) | Resolusi 960x540, fixed timestep 60 Hz | konsisten pixel art & fisika stabil |
| (awal) | 1 sprite per bagian tubuh di MVP | sederhanakan; variasi pose = polish |
| (awal) | Skor lewat 2 sensor berurutan | cegah skor curang dari bawah |
| 2026-12-13 | Pakai paket npm `planck` (1.5.x), bukan `planck-js` | `planck-js` deprecated; API sama |
| 2026-12-13 | Debug draw custom (polygon/circle), tanpa testbed | planck core tidak mengekspor DebugDraw; hindari peer dep stage-js |
| 2026-12-13 | Interpolasi render hanya untuk body dinamis | statis tidak bergerak; cukup untuk kebutuhan Fase 1 |
| 2026-12-13 | Dorong horizontal torso + kedua kaki saat jalan | mencegah torsi pitching antara torso dan kaki yang tertinggal |
| 2026-12-13 | Coyote time + jump buffer untuk lompat | kontak kaki bisa hilang sesaat saat langkah berjalan |
| 2026-12-13 | Recovery ragdoll lewat PD gain lebih tinggi saat jatuh | memenuhi kriteria bangun lagi tanpa state khusus |
| 2026-12-13 | Tim A/B memakai `groupIndex` -1/-2 | self-collision off per tim, tetapi tim berbeda tetap bertabrakan |
| 2026-12-13 | Rim `0x0004` hanya vs bola, sensor `0x0008` hanya bola, papan `0x0010` vs semua | karakter bisa dunk tanpa nyangkut; sensor tidak terpicu karakter |
| 2026-12-13 | Skor wajib sensor atas lalu bawah dalam 1.5 s + cooldown 0.5 s | cegah skor dari bawah dan double-count |
| 2026-12-13 | Aim assist balistik dengan sudut masuk 55°, charge menskalakan power | hasil lemparan konsisten; fallback 65° jika target tak terjangkau |
| 2026-12-13 | Bola non-collide dengan karakter saat dipegang dan 0.2 s setelah dilepas | cegah jitter dan bola menabrak lengan pelempar |
| 2026-12-13 | 2 poin normal; 3 poin jika origin lempar ≥ 7.5 m dari ring | aturan jarak jauh sederhana sesuai BLUEPRINT 7.2 |
| 2026-12-13 | Golden Basket: skor berikutnya langsung menang (direvisi 2026-12-15: ditambah batas waktu OT) | aturan seri blueprint |
| 2026-12-13 | Tuning gerak jalan ragdoll | Menambahkan `CONFIG.move` (`maxSpeed: 4.5`, `accelTime: 0.4`, `decelTime: 0.15`) dengan rampa kecepatan horizontal halus di `ragdollController` untuk mencapai target 4 detik dari ujung ke tengah lapangan. |
| 2026-12-13 | State `SHOOT` AI bersifat komit, dengan hysteresis jarak dan cooldown setelah lepas | Mencegah pelepasan probabilistik per tick pada charge rendah, re-grab langsung, dan pembatalan charge oleh transisi state; watchdog tetap berlaku di luar `SHOOT`. |
| 2026-12-14 | Penalti akurasi tembakan berbasis jarak dipusatkan di `RagdollController.throwBall` (smoothstep + power spread, cap `maxDeg`/`maxPower`) | Pemain dan bot memakai aturan sama; kesulitan hanya menskalakan goyangan dan fisika tetap menentukan skor. |
| 2026-12-14 | Bola lebih membal (`restitution: 0.88`), damping & max speed bola disetel, serta fitur gol bunuh diri dengan teks khusus | Membuat permainan lebih dinamis, mencegah bola kabur/tembus dinding, dan menangani skor ring sendiri untuk lawan. |
| 2026-12-15 | Atap fisik 11.5 m dihapus | Atap memantulkan lob tinggi secara tidak wajar; cukup plafon dunia di tepi atas canvas (18 m) sebagai batas |
| 2026-12-15 | OT dibatasi `match.otMaxTime = 45` s; skor pertama menang, tanpa skor = DRAW (`winner = null`) + tawaran replay | Tanpa jam, Golden Basket bisa menggantung selamanya karena `Match.tick` berhenti di state `golden` |
| 2026-12-15 | Anti-stuck OT: bola diam/tertahan atau tumpukan pemain+bola > 4 s memicu reset posisi dan dorongan lepas | Menghindari OT yang macet karena bola terjepit di badan atau sudut |
| 2026-12-15 | Dinding tebal 2.5 m & tinggi 40 m, substeps fisika (3 per frame), `BALL_MAX_SPEED`, dan jaring pengaman respawn bola otomatis jika keluar batas arena | Mencegah bug bola tembus dinding lalu hilang pada kecepatan tinggi |
| 2026-12-15 | Model tenaga absolut `SHOT_POWER_MIN/MAX` (8.0–19.5 m/s) menggantikan clamp ke busur `requiredLaunch`; solver `requiredLaunch` mengompensasi linear damping dan `throwClearTime = 0.3` | Lob dekat charge penuh harus bisa mencapai atas layar, tembakan tengah lapangan tetap sampai ring lawan, dan bola tidak menabrak limb pelempar |
| 2026-12-15 | Sensor skor ring dilebarkan ke `1.4 × rimRadius` (1.68 m), magnet ring hanya saat bola turun, restitusi rim/papan diturunkan ke 0.35/0.5, bola radius 11 px, aim assist 0.55 dan spread 4.6–13.5° | Membuat tembakan lebih mudah tanpa menjamin masuk: sensor menangkap bola nyaris, magnet halus membantu bola turun, dan bola besar tetap jelas lebih kecil dari lubang |
| 2026-12-15 | Bot memakai shot clock 2.5 s + tembakan normal setelah 0.5 s di jarak ideal 2.5–12.5 m; lob langsung saat jalur terhalang/terdorong jauh; tidak ada gate jarak maksimum; follow-through 1.0 s dan `throwClearTime = 0.6` | Menghilangkan kebiasaan bot menahan bola tanpa menembak dari jarak jauh, mencegah bot menabrak/menangkap tembakannya sendiri, dan tetap memaksa pelepasan dari posisi mana pun |
| 2026-12-17 | Mekanik tendang otomatis berbasis kecepatan, menggantikan charge; alasan: lebih simpel dan kocak. | Satu aturan universal pemain & bot (kontak = tendangan, kekuatan dari kecepatan lari); menghapus seluruh API genggam/charge dan kalibrasi make rate midfield 50–60% via `scripts/momentum-shot.mjs` |
| 2026-12-17 | Kalibrasi final tendangan: `baseSpeed: 15.16`, `speedGain: 0.2`, elevasi 55–58° (lambat) hingga 60–63° (cepat), `hoopBias: 0.6`, jitter 0.3°, `airBonusDeg: 2`, `cooldownPerPlayer: 0.25`, power lengan/kaki 1.0 vs torso/kepala 0.7 | Hasil `scripts/momentum-shot.mjs` 119/200 (59.5%) masuk band 50–60%; tendangan ground midfield cukup kuat mencapai ring tanpa overshoot |
| 2026-12-17 | Magnet ring `RIM_MAGNET_RADIUS = 3.2` dan `RIM_MAGNET_STRENGTH = 42`; lebar sensor `1.5 × rimRadius` | Menangkap bola nyaris masuk dari tendangan momentum tanpa menjamin gol; sensor lebih lebar dari ring visual |
| 2026-12-17 | Tendangan diantrekan saat `begin-contact` lalu dieksekusi setelah `physics.step()`; kecepatan lari direkam pra-solver via `captureKickSpeed() = max(|torso.vx|, |currentSpeed|)`; `kickSeparation = 0.08` searah lintasan dan kebal tabrakan karakter `kickImmunityTime = 0.4` s | Impuls pantulan solver tidak mengubah/menimpa kecepatan tendangan; ayunan langkah sesaat tidak menurunkan tenaga; bola tidak memantul ke penendang |
| 2026-12-17 | AI menunggu bola di posisi aman saat ketinggian energi `y + vy²/(2g) > 1.2` (`highBallWaitOffset: 5.0`), serbu dari tanah penuh kecepatan, camp di `idealX - ringDir * 3.5`, anti-buntu lompat setelah 3 s; sudut sendiri dijaga `ownCornerMargin: 2.5` dengan retret `cornerRetreat: 2.8` | Menghindari tendangan udara lengan yang overshoot, rebound jauh dikejar ke sudut, dan pinball/own-goal di pojok belakang papan sendiri |
| 2026-12-17 | Kesulitan: easy `0.95 / 0.3 s / 0.2`, normal `1.0 / 0.18 s / 0.12`, hard `1.03 / 0.06 s / 0.02` (kecepatan, reaksi, probabilitas salah langkah) | Easy tetap bisa mencetak gol dalam 60 s; hard lebih sigap tanpa melampaui kecepatan normal |
| 2026-12-17 | Harness `scripts/ai-headless.mjs` memarkir dummy tim A di `world.width - 1.5` dan reset anti-stuck hanya mereset bola/ring/antrean seperti `Game.resetJumpBall` | Dummy A di spawn 12.5 memblokir/menghalau tendangan B dan mencetak counter-goal sehingga bukan uji bot yang valid; reset harness harus mencerminkan game |

(Agent: tambahkan baris baru setiap membuat keputusan penting.)

---

## 18. Di Luar Scope (JANGAN dikerjakan kecuali diminta)

Multiplayer online, akun/login, shop berbayar, editor level, 3D, lebih dari 2 pemain per sisi, pelacakan statistik server.
