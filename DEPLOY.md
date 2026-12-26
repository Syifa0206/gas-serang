# Panduan Deploy GASs Serang

## Arsitektur
- **Frontend (tampilan game):** GitHub Pages (gratis & bersih tanpa banner)
- **Backend (leaderboard global):** Supabase (PostgreSQL + REST API)

## 1. Setup Backend (Supabase)
1. Buka proyek Anda di Supabase Dashboard.
2. Masuk ke **SQL Editor > New query**, salin seluruh isi file `SUPABASE_SETUP.sql`, lalu klik **Run**.
3. Masuk ke **Project Settings > API**, lalu salin **Project URL** dan **anon public key**.
4. Buka `config.js`, isi `SUPABASE_CONFIG.URL` dan `SUPABASE_CONFIG.ANON_KEY`, lalu ubah `ENABLED: false` menjadi `ENABLED: true`.
   *(Jangan pernah menaruh `service_role` key di file frontend.)*

## 2. Deploy Frontend (GitHub Pages)
1. Buat repository baru di GitHub (misalnya `gass-serang`).
2. Upload seluruh isi folder (`index.html`, `style.css`, `config.js`, `game.js`, dan folder `assets/`).
3. Masuk ke **Settings > Pages**, pilih Branch `main` dan folder `/ (root)`, lalu klik **Save**.
4. Setelah 1–2 menit, game aktif di `https://username.github.io/gass-serang/`.

## 3. Tambah Model 3D Asli (.glb) — Opsional
Taruh file `player-motor.glb`, `car.glb`, `bus.glb`, dan `npc-motor.glb` di folder `assets/`, lalu ubah `USE_GLB_MODELS: true` di `config.js`.
