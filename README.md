# My-studio — Remake for AI Studio (Modular)

Proyek ini memecah `Remake_for_AI_Studio.user.js` menjadi modul-modul terpisah agar lebih mudah dikembangkan dan dirawat, namun tetap menghasilkan 1 file `.user.js` yang kompatibel penuh dengan Tampermonkey (termasuk Lemur Browser di Android).

## Pasang via Tampermonkey (Import from URL)
Tempelkan URL rilis terbaru berikut ke menu **Tampermonkey → Utilitas → Import from URL → Pasang**:

```text
https://github.com/Ahmadfauzi34/My-studio/releases/latest/download/Remake_for_AI_Studio.user.js
```

## Struktur Folder
- `src/meta.user.js` — Header metadata Tampermonkey (`@downloadURL` & `@updateURL` mengarah ke GitHub Releases) & lisensi.
- `src/00_core.js` s.d. `src/14_speech_tts.js` — 15 modul terpisah sesuai urutan eksekusi.
- `build.mjs` — Script build Node.js (tanpa dependency eksternal) untuk menggabungkan semua modul dan mengecek sintaks.
- `server.mjs` — Server lokal (`port 3000`) untuk pratinjau modul dan instalasi/rebuild otomatis `.user.js`.
- `dist/Remake_for_AI_Studio.user.js` — Hasil build siap rilis & pasang ke Tampermonkey.
- `.github/workflows/release.yml` — GitHub Actions otomatis untuk membangun dan melampirkan `Remake_for_AI_Studio.user.js` ke GitHub Release.

## Cara Build & Rilis ke GitHub
1. Build lokal & cek sintaks:
   ```bash
   npm run build
   npm run check
   ```
2. Rilis otomatis via GitHub Actions:
   - Push tag versi (misalnya `git tag v2.0.0 && git push origin v2.0.0`), **atau**
   - Jalankan workflow **Release Userscript** secara manual dari tab **Actions** di GitHub.
3. Rilis manual: buat Release baru di GitHub lalu unggah file `dist/Remake_for_AI_Studio.user.js` sebagai asset (nama file harus persis `Remake_for_AI_Studio.user.js`).