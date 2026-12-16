# AGENTS.md

Game basket 2D ragdoll ("Ragdoll Hoops"): Vite + TypeScript + Canvas 2D + planck.js.
Status repo: **Fase 3 selesai** — Fase 1–3 sudah ada; lihat `PROGRESS.md` untuk status terbaru.

# Tool Efficiency
- Always prioritize using the `execute` tool (Code Mode) to run script logic, read multiple files in parallel, and combine operations in a single turn.

# Efisiensi Request (Wajib)
- Baca file target secara utuh dalam satu kali pemanggilan read jika ukurannya di bawah 500 baris (jangan dicicil per 50-100 baris).
- Gabungkan semua perubahan kode pada satu file ke dalam SATU kali pemanggilan edit atau write, jangan dicicil baris demi baris.
- Jangan jalankan pencarian file berulang jika nama file sudah disebutkan pengguna.

## Wajib dibaca lebih dulu
Di awal setiap sesi, wajib baca `BLUEPRINT.md` lalu `PROGRESS.md`.
Kerjakan hanya satu fase per sesi sesuai `BLUEPRINT.md`.
Di akhir sesi, update `PROGRESS.md`.

- `BLUEPRINT.md` = sumber kebenaran (stack, fisika, struktur folder di Bagian 4, roadmap 8 fase di Bagian 12). Jangan lompat fase atau mengerjakan fitur fase lain.
- Update `PROGRESS.md` mencakup selesai / bug / langkah berikutnya. Keputusan penting masuk "Decision Log" di `BLUEPRINT.md`.
- Game harus selalu bisa dijalankan di akhir setiap fase; jangan tinggalkan state rusak.

## Perintah
- Setelah Fase 1 membuat `package.json`: `npm run dev` dan `npm run build` harus bersih sebelum sesi dianggap selesai.
- Belum ada CI, lint, test, atau lockfile — jangan mengarang skrip yang tidak ada.

## Aturan yang mudah dilanggar
- **Semua** angka tuning (gravitasi, impuls lompat, limit joint, ukuran body, kecepatan) di `src/config.ts`; jangan hardcode tersebar.
- Stack dikunci: planck.js. **Jangan** pakai Matter.js (tanpa angle limit joint) atau Phaser/engine besar. Render pakai Canvas 2D polos.
- Fisika: 30 px = 1 m, fixed timestep 1/60 s, clamp delta; canvas internal 960x540 letterbox, `imageSmoothingEnabled = false`.
- Collision filter: bagian tubuh tim yang sama tidak saling bertabrakan; rim hanya bertabrakan dengan bola (bukan karakter).
- Skor hanya sah jika bola melewati sensor **atas lalu bawah** di ring; jangan hitung dari arah sebaliknya atau dobel.
- Aset: buat placeholder prosedural; loader harus fallback jika PNG belum ada. Nama file `snake_case`, pivot sprite di `SPRITE_PIVOTS` (`config.ts`). Jangan mengandalkan aset asli.
- UI berbahasa **Inggris** (target CrazyGames). Tidak ada request jaringan eksternal selain SDK CrazyGames (Fase 8). Di luar scope: multiplayer online, akun, shop, editor, 3D.
- Ikuti struktur folder blueprint Bagian 4; jangan bikin struktur paralel baru.
