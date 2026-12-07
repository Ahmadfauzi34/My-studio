# My-studio — Remake for AI Studio (Modular)

Proyek ini memecah `Remake_for_AI_Studio.user.js` menjadi modul-modul terpisah agar lebih mudah dikembangkan dan dirawat, namun tetap menghasilkan 1 file `.user.js` yang kompatibel penuh dengan Tampermonkey (termasuk Lemur Browser di Android).

## Struktur Folder
- `src/meta.user.js` — Header metadata Tampermonkey & lisensi.
- `src/00_core.js` s.d. `src/14_speech_tts.js` — 15 modul terpisah sesuai urutan eksekusi.
- `build.mjs` — Script build Node.js (tanpa dependency eksternal) untuk menggabungkan semua modul dan mengecek sintaks.
- `server.mjs` — Server lokal (`port 3000`) untuk pratinjau modul dan instalasi/rebuild otomatis `.user.js`.
- `dist/Remake_for_AI_Studio.user.js` — Hasil build siap pasang ke Tampermonkey.

## Cara Build & Jalankan
Pastikan Node.js (v18+) terpasang, lalu jalankan:
```bash
npm run build
```
Untuk menjalankan server pengembangan lokal (rebuild otomatis saat modul di `src/` berubah):
```bash
npm run dev
```

## Cara Pasang di Tampermonkey (PC / Lemur Browser Android)
1. Buka **Tampermonkey → Utilitas → Impor → Pilih File** dan pilih `dist/Remake_for_AI_Studio.user.js`, atau buka langsung tautan `/Remake_for_AI_Studio.user.js` dari server lokal.
2. Untuk update otomatis via GitHub, arahkan `@updateURL` dan `@downloadURL` di `src/meta.user.js` ke URL Raw GitHub file `dist/Remake_for_AI_Studio.user.js` Anda.