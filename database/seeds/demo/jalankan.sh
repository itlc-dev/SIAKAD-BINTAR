#!/usr/bin/env bash
# database/seeds/demo/jalankan.sh: menjalankan seluruh lapisan cerita demo secara berurutan, lalu pemeriksaan.
# Prasyarat: seed sintetis biasa untuk jenjang itu sudah dijalankan (lihat README.md di folder ini) dan klien `psql` terpasang.
# Koneksi memakai variabel standar psql, sebagai role siakad_owner:
#   export PGHOST=... PGPORT=5432 PGUSER=siakad_owner PGPASSWORD=... PGDATABASE=siakad_demo
#
#   bash database/seeds/demo/jalankan.sh            # jenjang demo (bawaan)
#   bash database/seeds/demo/jalankan.sh demo cek   # hanya pemeriksaan (tanpa mengubah data)
#
# Aman diulang: menjalankannya lagi = reset panggung demo (absen hari ini, SAS Matematika, pembayaran Nabila, rapor DIAJUKAN, dst.).
set -euo pipefail

JENJANG="${1:-demo}"
MODE="${2:-semua}"
LING="${SEED_LINGKUNGAN:-uji}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KODE="$(echo "$JENJANG" | tr '[:lower:]' '[:upper:]')"

command -v psql >/dev/null || { echo "psql tidak ditemukan. Pasang klien PostgreSQL (mis. apt install postgresql-client)." >&2; exit 1; }
: "${PGDATABASE:?PGDATABASE belum diisi}" "${PGUSER:?PGUSER belum diisi}"

jenjang_sql() { PGOPTIONS="-c search_path=schema_${JENJANG} -c seed.lingkungan=${LING}" psql -X -v ON_ERROR_STOP=1 -q -f "$DIR/$1"; }

if [ "$MODE" != "cek" ]; then
  echo "== 05 akun global: demo.yayasan, demo.developer, demo.pustakawan"
  PGOPTIONS="-c seed.lingkungan=${LING}" psql -X -v ON_ERROR_STOP=1 -q -f "$DIR/05_akun_global.sql"
  echo "== 10 yayasan: profil unit, kalender, pengumuman, PPDB, perpustakaan"
  PGOPTIONS="-c seed.lingkungan=${LING} -c demo.jenjang=${KODE}" psql -X -v ON_ERROR_STOP=1 -q -f "$DIR/10_yayasan.sql"
  echo "== 20 cerita kelas: tokoh, nama unik, nilai, absensi, SPP, kartu, periode input"
  jenjang_sql 20_cerita_kelas.sql
  echo "== 30 rapor: kokurikuler, hitung, ajukan"
  jenjang_sql 30_rapor.sql
  echo "== 40 layanan: dispensasi, pengaduan, surat, mutasi, prestasi, inventaris"
  jenjang_sql 40_layanan.sql
fi

echo "== 90 pemeriksaan"
PGOPTIONS="-c search_path=schema_${JENJANG}" psql -X -P pager=off -q -f "$DIR/90_cek_demo.sql"
