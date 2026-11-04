# design/

Folder milik Barik (`.github/CODEOWNERS`). Isinya bahan desain yang dipakai bersama oleh Figma dan kode.

| Berkas | Isi | Status |
|--------|-----|--------|
| `tokens.css` | **Satu-satunya** tempat warna dan token visual. Dibaca langsung oleh `apps/frontend/src/main.tsx` | Placeholder (`SEMENTARA:`) sampai sekolah memberi warna resmi (`PREREQUISITES_AND_ASSETS.md` §1.3, batas H2) |
| `figma/` | Export Figma (PNG/SVG frame) tiap akhir minggu | Belum ada. Menunggu file Figma dibuat (lihat di bawah) |
| `logo/` | Logo yayasan dan 5 jenjang | Belum ada. Menunggu aset sekolah (batas H3). Sampai itu login memakai lingkaran berisi singkatan jenjang |

## Aturan token

- Komponen **tidak boleh menulis hex**. Warna selalu lewat variabel (`var(--warna-aksen)`) atau warna semantik CoreUI (`success`, `warning`, `danger`, `info`) untuk status. Gradien dan bayangan blur besar dilarang (PLAN frontend §9.5 R18).
- Warna aksen berganti per jenjang lewat atribut `data-jenjang` di `<html>` (`SD`, `SMP`, `MTS`, `SMA`, `SMK`, `YAYASAN`). Atribut dipasang `pasangTema()` di `apps/frontend/src/app/host.ts` dari label pertama hostname.
- Mengganti warna resmi cukup mengubah nilai di `tokens.css`. Penimpa kelas CoreUI (tombol, `thead`, paginasi, fokus input) ada di `apps/frontend/src/styles/theme-jenjang.css` dan hanya membaca variabel itu.
- Cek sisa placeholder sebelum gate G5: `grep -rn "SEMENTARA:" design apps/frontend`.

## Figma (F1-10): belum dibuat

Ruang lingkup yang dikerjakan di Figma, dari pustaka komponen CoreUI dan aturan R1-R20 (`docs/frontend-plan/PLAN.md` §9.5):

1. **Token** sebagai Figma variables: padanan `tokens.css` (aksen per jenjang, sidebar, kanvas, garis), tipografi dasar 14 px, radius 0,25 rem.
2. **Komponen dasar** (PLAN §8): `AppShell` (sidebar 256 px, header 56 px, breadcrumb, footer; R1-R3), `PanelCard` (R4), `StatCard` (R5), tabel `thead` aksen + perangkat DataTables (R6-R7), form horizontal di modal `lg` (R8), `ConfirmDialog`/`AlertDialog` (R11-R12), `StatusBadge`, login terbelah (R15).
3. **Wireframe** tiap portal: Publik, Siswa/Ortu (mobile 360 px), Admin/Guru, Kasir, Yayasan.

Yang sudah ada di kode dan bisa dijadikan acuan visual: login (`PUB-01`), `AppShell`, tabel dan form ADM-05, dialog sukses/gagal/konfirmasi.

Export tiap akhir minggu ke `design/figma/<tanggal>/` (PNG per frame penting). Final export H21 (`SPRINT_PLAN.md`).
