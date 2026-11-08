import { CNav, CNavItem, CNavLink } from '@coreui/react';
import { useState } from 'react';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import type { Kategori, Ruangan } from '../../master/tipe';
import { angkaOpsional, teks, teksOpsional } from '../../master/util';

// Kontrak hanya GET dan POST untuk keduanya (ADM-33): tanpa `dariBaris` dan `hapus`, jadi tombol Ubah/Hapus tidak ada.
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
    { judul: 'Kondisi', sel: (r) => r.kondisi ?? '-' },
  ],
  fields: [
    { nama: 'kode_ruangan', label: 'Kode Ruangan', wajib: true, maxLength: 20 },
    { nama: 'nama_ruangan', label: 'Nama Ruangan', wajib: true, maxLength: 100 },
    { nama: 'jenis_ruangan', label: 'Jenis Ruangan', maxLength: 50 },
    { nama: 'kapasitas', label: 'Kapasitas', tipe: 'number', min: 1 },
    { nama: 'lantai', label: 'Lantai', maxLength: 10 },
    { nama: 'kondisi', label: 'Kondisi', maxLength: 50 },
  ],
  awal: { kode_ruangan: '', nama_ruangan: '', jenis_ruangan: '', kapasitas: '', lantai: '', kondisi: '' },
  keBody: (n) => ({
    kode_ruangan: teks(n.kode_ruangan),
    nama_ruangan: teks(n.nama_ruangan),
    jenis_ruangan: teksOpsional(n.jenis_ruangan),
    kapasitas: angkaOpsional(n.kapasitas),
    lantai: teksOpsional(n.lantai),
    kondisi: teksOpsional(n.kondisi),
  }),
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
  keBody: (n) => ({ kode_kategori: teks(n.kode_kategori), nama_kategori: teks(n.nama_kategori) }),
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
