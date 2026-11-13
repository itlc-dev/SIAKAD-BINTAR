# design/

> **Status dokumen: AKTIF** · aset desain dan token warna (Barik) · diperbarui 2026-11-08 · posisi proyek: [`STATUS.md`](../docs/03_rencana/STATUS.md)

Folder milik Barik (`.github/CODEOWNERS`). Isinya bahan desain yang dipakai bersama oleh Figma dan kode.

| Berkas | Isi | Status |
|--------|-----|--------|
| `tokens.css` | **Satu-satunya** tempat warna dan token visual. Dibaca langsung oleh `apps/frontend/src/main.tsx` | Placeholder (`SEMENTARA:`) sampai sekolah memberi warna resmi (`PREREQUISITES_AND_ASSETS.md` §1.3, batas H2) |
| `figma/2026-11-05/` | Export Figma (PNG) tiap akhir minggu: token, Button, StatusBadge, ADM-05, login desktop dan ponsel, dialog R11-R12 | Ada. File: https://www.figma.com/design/RelirXwmYPvLMvsno6ZM0N |
| `logo/` | Logo yayasan dan 5 jenjang | Belum ada. Menunggu aset sekolah (batas H3). Sampai itu login memakai lingkaran berisi singkatan jenjang |

## Aturan token

- Komponen **tidak boleh menulis hex**. Warna selalu lewat variabel (`var(--warna-aksen)`) atau warna semantik CoreUI (`success`, `warning`, `danger`, `info`) untuk status. Gradien dan bayangan blur besar dilarang (PLAN frontend §9.5 R18).
- Warna aksen berganti per jenjang lewat atribut `data-jenjang` di `<html>` (`SD`, `SMP`, `MTS`, `SMA`, `SMK`, `YAYASAN`). Atribut dipasang `pasangTema()` di `apps/frontend/src/app/host.ts` dari label pertama hostname.
- Mengganti warna resmi cukup mengubah nilai di `tokens.css`. Penimpa kelas CoreUI (tombol, `thead`, paginasi, fokus input) ada di `apps/frontend/src/styles/theme-jenjang.css` dan hanya membaca variabel itu.
- Cek sisa placeholder sebelum gate G5: `grep -rn "SEMENTARA:" design apps/frontend`.

## Figma (F1-10): sebagian

File: <https://www.figma.com/design/RelirXwmYPvLMvsno6ZM0N> ("SIAKAD Bina Taruna - Design System"), dibuat 2026-11-05 di tim **ITLC's team** (akun `itlc012026@gmail.com`). Pindahkan ke tim Barik bila perlu.

**Sudah ada** (aturan R1-R20, `docs/04_frontend/PLAN.md` §9.5):

| Halaman Figma | Isi |
|---------------|-----|
| Foundations | Variabel `Warna` (31: aksen per jenjang `jenjang/<kode>/*`, alias `warna/aksen*`, netral, status) dan `Layout` (6), kode sintaks WEB sama dengan `tokens.css`. Gaya teks: Isi 14 px, Kecil, Judul Halaman 24 px, Judul Card, Header Tabel. Spesimen warna |
| Komponen | `Button` (3 gaya x 2 bentuk), `StatusBadge` (4 status), `StatCard` (4 warna, R5), terikat ke variabel |
| Layar | ADM-05 (AppShell R1-R3, PanelCard R4, tabel R6-R7), ADM-05 form modal `lg` (R8), ADM-01 dashboard jenjang (R5), ADM-19 `NilaiGrid` (R9), YAY-01 dashboard yayasan, PUB-01 login desktop dan ponsel 360 px (R15), dialog Konfirmasi/Berhasil/Gagal (R11-R12) |

**Batasan dan sisa F1-10:**

- **Paket Figma Starter hanya 1 mode per koleksi**, jadi tidak ada mode per jenjang. `warna/aksen`, `warna/aksen-gelap`, `warna/aksen-muda` beralias ke Yayasan. Ubah tujuan alias untuk melihat file dalam warna jenjang lain, atau naikkan paket agar bisa memakai mode.
- Dibangun dari token repo, **bukan** dari Figma Kit CoreUI resmi (tidak terhubung). Ikon sidebar dan input masih kotak penanda (`Ikon (placeholder cil*)`), belum ikon `@coreui/icons`.
- **Opacity paint yang terikat variabel tidak tersimpan** (terbaca 1): backdrop modal, baris belang tabel, header card, dan panel login tampil lebih pekat dari rencana (backdrop 55%, belang 45%, header card 40%, panel login 55%). Perbaikan (set `opacity` pada salinan `fills` setelah dibind, atau pakai opacity tingkat node untuk backdrop) belum sempat diuji karena kuota tool Figma Starter habis.
- Sudah ada (2026-11-12): SO-01 Beranda Siswa/Ortu 360 px (R19), diekspor ke `figma/2026-11-12/SO-01-beranda-360.png`. Kolom jam jadwal belum rata (lebar teks jam belum dikunci 44 px).
- Belum ada: halaman wali kelas bertab (R10, ADM-20), wireframe Kasir KSR-01 (tanpa shift, shift aktif, dialog tutup shift). Terhenti karena kuota tool MCP Figma paket Starter habis; lanjutkan setelah kuota pulih. PNG ADM-01 belum diekspor ulang setelah tabel "Pintasan Tugas" diperbaiki.
- Warna masih placeholder (`SEMENTARA:`) sampai sekolah memberi warna resmi.

Export tiap akhir minggu ke `design/figma/<tanggal>/` (PNG per frame penting). Final export H21 (`SPRINT_PLAN.md`).
