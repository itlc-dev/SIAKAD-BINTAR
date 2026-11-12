## Ringkasan

<!-- Apa yang berubah, kenapa, dan cara mengujinya. Satu PR = satu tugas. Aturan: docs/03_rencana/00_ATURAN.md §6. -->

Tugas: T2-??
Fitur: R?
Closes #

<!-- Ganti "T2-??" dengan ID dari docs/03_rencana/ROADMAP.md (F0-01 s.d. F6-10, T2-01 s.d. T2-12) atau USL-0xx.
     "Closes #<nomor issue tugas>" menutup issue saat PR di-merge. Bila tugas tidak punya issue, ganti baris itu dengan
     "Issue: tidak ada". CI `tracker` menolak PR kode tanpa keduanya. -->

Pemilik tugas: `Yosua | Vasha | Bayu | Barik | Nabil` · commit dan push dari akun pemilik

## Gerbang

- [ ] `pnpm install --frozen-lockfile && pnpm bootstrap && pnpm -r typecheck && pnpm lint && pnpm test && pnpm -r build` hijau
- [ ] Menyentuh `database/`: `pnpm db:deploy` sukses **dua kali berturut-turut** di database kosong
- [ ] Menyentuh kontrak API: `API_AND_DB_LOGIC.md` dan `packages/shared-types` ikut diubah (usulan sudah DI-ACC), Barik di-mention
- [ ] Tanpa trailer `Co-Authored-By` AI, tanpa `.env`, `dist/`, `generated/`, `graphify-out/`, `.bundle/`

## Larangan di PR tugas

- [ ] Tidak mengubah `docs/03_rencana/STATUS.md`, `ROADMAP.md`, `TASK.md`, dan `docs/CHANGELOG.md` (Nabil memperbaruinya setelah merge)
- [ ] Tidak mengubah `docs/03_rencana/00_ATURAN.md` (hanya Yosua)
- [ ] Hanya berkas di folder pemilik tugas (`00_ATURAN.md` §3), base `main`, tidak ditumpuk di branch orang lain

## Review dan merge

Review Yosua untuk semua PR (PR Yosua direview Nabil atau Vasha), ditambah pasangan silang: Vasha ↔ Yosua (database), Yosua ↔ Bayu (backend), Barik ↔ Nabil (UI dan uji), Bayu ↔ Nabil (laporan). **Merge hanya oleh Nabil** dengan "Create a merge commit".
