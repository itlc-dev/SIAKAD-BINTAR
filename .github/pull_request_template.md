## Ringkasan

<!-- Apa yang berubah dan kenapa. Sebut ID tugas (mis. F1-02) dan nomor PR yang ditumpuk bila ada. -->

Tugas: `F?-??` · Pemilik tugas di plan: `Yosua | Vasha | Bayu | Barik | Nabil` · Akun commit sesuai pemilik

## Gerbang

- [ ] `pnpm -r typecheck && pnpm lint && pnpm test && pnpm -r build` hijau
- [ ] Menyentuh `database/`: `pnpm db:deploy` sukses dua kali berturut-turut di DB kosong
- [ ] Tanpa trailer `Co-Authored-By` AI, tanpa `.env`, `dist/`, `generated/`, `graphify-out/`

## Tracker (wajib, di PR ini)

Aturan: [`docs/rencana/TASK_DISTRIBUTION.md`](../docs/rencana/TASK_DISTRIBUTION.md) bagian "Aturan Penyelesaian Tugas". Berlaku untuk anggota dan model AI mana pun.

- [ ] `TASK_DISTRIBUTION.md`: ☐ → ✅ (atau 🟡) dan tabel "Giliran Berikutnya" (pindahkan `▶`)
- [ ] `URUTAN_KERJA_TIM.md`: status langkah dan "Posisi Estafet Sekarang"
- [ ] `MASTER_ROADMAP.md`: ⬜ → ✅ `<hash atau PR>`, 🔒 dilepas bila keputusannya ada
- [ ] `README.md` (rencana): angka progres dan baris posisi
- [ ] `CHECKPOINT.md`: §1, §3, §6/§7, dan baris baru di §8
- [ ] `JADWAL_DAN_PUSH.md` §3: baris bagian ditandai ✅
- [ ] `KEPUTUSAN.md` (hanya bila ada keputusan) dan `docs/usulan.md` (bila menyentuh kontrak/ERD/scope)
- [ ] `docs/log.md`: satu baris untuk PR ini

## GitHub (setelah PR dibuka / di-merge)

- [ ] `node scripts/sync-tracker.mjs --apply` dijalankan (issue ditutup, Status Project, due date milestone)

## Review

Pasangan review silang: Vasha ↔ Yosua (database), Yosua ↔ Bayu (backend), Barik ↔ Nabil (UI + uji), Bayu ↔ Nabil (laporan). Merge dengan **"Create a merge commit"**, bukan squash.
