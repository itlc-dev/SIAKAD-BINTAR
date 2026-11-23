import { CNav, CNavItem, CNavLink } from '@coreui/react';
import { JENIS_RUANGAN_BAKU } from '@siakad/shared-types';
import { useState } from 'react';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import type { Kategori, Ruangan } from '../../master/tipe';
import { angkaOpsional, teks, teksOpsional } from '../../master/util';
import { jenisDariForm, jenisKeForm, JENIS_RUANGAN_MAKS, KETERANGAN_KONDISI_MAKS, KONDISI_RUANGAN_LIST, LAINNYA, periksaRuangan } from '../ruangan-form';

// BUG-088/089: ruangan dan kategori bisa diubah dan dihapus (hapus ditolak 409 bila masih dipakai). Kondisi BAIK/TIDAK BAIK + keterangan;
// jenis Kelas, Lab, Aula, atau Lainnya dengan isian teks. Aset sendiri masih dikunci SCOPE §3 (K-06).
const JENIS_PILIHAN = [...JENIS_RUANGAN_BAKU, LAINNYA].map((j) => ({ nilai: j, label: j }));
const KONDISI_PILIHAN = KONDISI_RUANGAN_LIST.map((k) => ({ nilai: k, label: k === 'BAIK' ? 'Baik' : 'Tidak baik' }));

const RUANGAN: MasterConfig<Ruangan> = {
  judul: 'Data Ruangan',
  item: 'Ruangan',
  kunci: 'ruangan',
  path: '/inventaris/ruangan',
  paramCari: 'q',
  kolom: [
    { judul: 'Kode', sel: (r) => r.kode_ruangan },
    { judul: 'Nama Ruangan', sel: (r) => r.nama_ruangan },
    { judul: 'Jenis', sel: (r) => r.jenis_ruangan ?? '-' },
    { judul: 'Kapasitas', rata: 'kanan', sel: (r) => r.kapasitas ?? '-' },
    { judul: 'Lantai', rata: 'tengah', sel: (r) => r.lantai ?? '-' },
    { judul: 'Kondisi', sel: (r) => (r.kondisi ? (r.keterangan_kondisi ? `${r.kondisi} · ${r.keterangan_kondisi}` : r.kondisi) : '-') },
  ],
  fields: (nilai) => [
    { nama: 'kode_ruangan', label: 'Kode Ruangan', wajib: true, maxLength: 20 },
    { nama: 'nama_ruangan', label: 'Nama Ruangan', wajib: true, maxLength: 100 },
    { nama: 'jenis', label: 'Jenis Ruangan', tipe: 'select', pilihan: JENIS_PILIHAN },
    ...(nilai.jenis === LAINNYA ? [{ nama: 'jenis_lain', label: 'Jenis ruangan (isian)', wajib: true, maxLength: JENIS_RUANGAN_MAKS }] : []),
    { nama: 'kapasitas', label: 'Kapasitas', tipe: 'number' as const, min: 1 },
    { nama: 'lantai', label: 'Lantai', maxLength: 10 },
    { nama: 'kondisi', label: 'Kondisi', tipe: 'select' as const, pilihan: KONDISI_PILIHAN },
    { nama: 'keterangan_kondisi', label: 'Keterangan kondisi', maxLength: KETERANGAN_KONDISI_MAKS },
  ],
  awal: { kode_ruangan: '', nama_ruangan: '', jenis: '', jenis_lain: '', kapasitas: '', lantai: '', kondisi: '', keterangan_kondisi: '' },
  dariBaris: (r) => ({
    kode_ruangan: r.kode_ruangan, nama_ruangan: r.nama_ruangan, ...jenisKeForm(r.jenis_ruangan), kapasitas: r.kapasitas === null ? '' : String(r.kapasitas),
    lantai: r.lantai ?? '', kondisi: r.kondisi ?? '', keterangan_kondisi: r.keterangan_kondisi ?? '',
  }),
  periksa: (n) => periksaRuangan({ jenis: teks(n.jenis), jenis_lain: teks(n.jenis_lain), kondisi: teks(n.kondisi), keterangan_kondisi: teks(n.keterangan_kondisi) }),
  keBody: (n, mode) => {
    const ubah = mode === 'ubah';
    // Saat ubah, kolom kosong dikirim null supaya benar-benar dikosongkan; saat tambah, kolom kosong tidak dikirim.
    const kosong = ubah ? null : undefined;
    return {
      kode_ruangan: teks(n.kode_ruangan),
      nama_ruangan: teks(n.nama_ruangan),
      jenis_ruangan: jenisDariForm(teks(n.jenis), teks(n.jenis_lain)) ?? kosong,
      kapasitas: angkaOpsional(n.kapasitas) ?? kosong,
      lantai: teksOpsional(n.lantai) ?? kosong,
      kondisi: teksOpsional(n.kondisi) ?? kosong,
      keterangan_kondisi: teksOpsional(n.keterangan_kondisi) ?? kosong,
    };
  },
  hapus: { pesan: (r) => `Ruangan ${r.nama_ruangan} akan dihapus. Ruangan yang masih dipakai kelas, rombel, aset, jadwal, atau ruang ujian ditolak server.` },
  roleUbah: ['STAF_TU', 'ADMIN_JENJANG'],
};

const KATEGORI: MasterConfig<Kategori> = {
  judul: 'Kategori Aset',
  item: 'Kategori',
  kunci: 'kategori-aset',
  path: '/inventaris/kategori',
  kolom: [
    { judul: 'Kode', sel: (k) => k.kode_kategori },
    { judul: 'Nama Kategori', sel: (k) => k.nama_kategori },
  ],
  fields: [
    { nama: 'kode_kategori', label: 'Kode Kategori', wajib: true, maxLength: 20 },
    { nama: 'nama_kategori', label: 'Nama Kategori', wajib: true, maxLength: 100 },
  ],
  awal: { kode_kategori: '', nama_kategori: '' },
  dariBaris: (k) => ({ kode_kategori: k.kode_kategori, nama_kategori: k.nama_kategori }),
  keBody: (n) => ({ kode_kategori: teks(n.kode_kategori), nama_kategori: teks(n.nama_kategori) }),
  hapus: { pesan: (k) => `Kategori ${k.nama_kategori} akan dihapus. Kategori yang masih dipakai aset ditolak server.` },
  roleUbah: ['STAF_TU', 'ADMIN_JENJANG'],
};

/** ADM-33. SEMENTARA: `/inventaris/kategori` belum ada di backend (F3-06); `/inventaris/ruangan` ada di PR #114. */
export function MasterInventarisPage() {
  const [tab, setTab] = useState<'ruangan' | 'kategori'>('ruangan');
  return (
    <>
      <h4 className="mb-3">Ruangan & Kategori Aset</h4>
      <CNav variant="tabs" className="mb-3">
        <CNavItem>
          <CNavLink href="#" active={tab === 'ruangan'} onClick={(e) => { e.preventDefault(); setTab('ruangan'); }}>Ruangan</CNavLink>
        </CNavItem>
        <CNavItem>
          <CNavLink href="#" active={tab === 'kategori'} onClick={(e) => { e.preventDefault(); setTab('kategori'); }}>Kategori</CNavLink>
        </CNavItem>
      </CNav>
      {tab === 'ruangan' ? <MasterCrud config={RUANGAN} /> : <MasterCrud config={KATEGORI} />}
    </>
  );
}
