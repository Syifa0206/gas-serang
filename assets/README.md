# Aset 3D GASs Serang (.glb)

## Status aset saat ini

- `assets/bus.glb` tersedia dan sudah diaktifkan melalui `ASSET_CONFIG`.
- Model motor pemain, mobil, dan motor NPC belum tersedia. Ketiganya sengaja memakai model prosedural bawaan agar game tetap bisa dimainkan tanpa permintaan file yang gagal.

## Menambahkan model berikutnya

Simpan file GLB di folder `assets/` dengan nama dan konfigurasi berikut:

| Peran | Nama file |
| --- | --- |
| Motor pemain + pengendara | `player-motor.glb` |
| Mobil NPC | `car.glb` |
| Motor NPC | `npc-motor.glb` |

Setelah file benar-benar tersedia, isi path yang sesuai pada `config.js` di dalam `ASSET_CONFIG.MODELS`. Jangan mengaktifkan path yang belum ada. Loader akan menormalisasi ukuran model dan menolak model dengan dimensi tidak wajar; model prosedural tetap menjadi fallback.

## Pedoman aset

- Format: GLB 2.0.
- Utamakan aset berlisensi yang mengizinkan penggunaan dan redistribusi dalam game.
- Catat sumber dan lisensi setiap model sebelum memasukkannya.
- Target ukuran ideal sekitar 1–2 MB per model agar unduhan dan pemuatan di Android tetap ringan.
- Periksa orientasi depan kendaraan, skala, titik dasar (ground), tekstur, dan roda di preview game sebelum rilis.
