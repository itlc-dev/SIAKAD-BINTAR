import { cilLockLocked } from '@coreui/icons';
import CIcon from '@coreui/icons-react';
import { CFormInput, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react';
import type { SelNilai } from '@siakad/shared-types';
import type { KeyboardEvent, ReactNode } from 'react';
import { bacaNilai, kunciSel, tampilNilai, tempelKolom, ubahSel, type PetaDraf } from './nilai';

export interface KolomGrid {
  kunci: string;
  judul: string;
  /** Tooltip kepala kolom (deskripsi TP). */
  keterangan?: string;
}

export interface BarisGrid {
  id_siswa: string;
  nomor_urut: number | null;
  nis: string | null;
  nama_lengkap: string;
  terkunci: boolean;
}

/**
 * Grid nilai (`NilaiGrid` di spesifikasi ADM-18/ADM-19). Enter dan panah bawah pindah ke baris berikut, panah atas ke baris
 * sebelumnya; tempel beberapa baris angka mengisi ke bawah mulai sel aktif. Sel tidak sah merah, sel yang berubah kuning, sel yang
 * ditolak 409 (diubah pengguna lain) bergaris merah tebal dengan nilai terbaru dari server. Baris terkunci baca-saja.
 */
export function GridNilai(p: {
  kolom: KolomGrid[];
  baris: BarisGrid[];
  server: (k: string) => SelNilai | undefined;
  draf: PetaDraf;
  setDraf: (d: PetaDraf) => void;
  konflik: Set<string>;
  /** Baris kepala tambahan di atas judul kolom (kelompok LM). */
  kepalaAtas?: ReactNode;
  /** Kolom tambahan di kanan (mis. teknik penilaian, status kelengkapan). */
  kolomEkstra?: { judul: string; isi: (b: BarisGrid) => ReactNode }[];
}) {
  const urutan = p.baris.map((b) => b.id_siswa);
  const terkunci = (id: string) => p.baris.find((b) => b.id_siswa === id)?.terkunci ?? false;

  const pindah = (baris: number, kolom: number) => {
    document.querySelector<HTMLInputElement>(`[data-sel="${baris}:${kolom}"]`)?.focus();
  };
  const saatTombol = (e: KeyboardEvent<HTMLInputElement>, baris: number, kolom: number) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); pindah(baris + 1, kolom); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); pindah(baris - 1, kolom); }
  };

  return (
    <CTable bordered small responsive className="align-middle mb-2 tabel-nilai">
      <CTableHead>
        {p.kepalaAtas}
        <CTableRow>
          <CTableHeaderCell style={{ width: 44 }}>No</CTableHeaderCell>
          <CTableHeaderCell style={{ minWidth: 180 }}>Nama</CTableHeaderCell>
          {p.kolom.map((c) => (
            <CTableHeaderCell key={c.kunci} className="text-center" title={c.keterangan} style={{ minWidth: 72 }}>{c.judul}</CTableHeaderCell>
          ))}
          {p.kolomEkstra?.map((x) => <CTableHeaderCell key={x.judul}>{x.judul}</CTableHeaderCell>)}
        </CTableRow>
      </CTableHead>
      <CTableBody>
        {p.baris.map((b, i) => (
          <CTableRow key={b.id_siswa} color={b.terkunci ? 'light' : undefined}>
            <CTableDataCell>{b.nomor_urut ?? i + 1}</CTableDataCell>
            <CTableDataCell>
              {b.nama_lengkap}
              {b.terkunci && (
                <span className="ms-1 text-body-secondary align-middle" title="Rapor sudah disahkan: nilai tidak dapat diubah" aria-label="Terkunci">
                  <CIcon icon={cilLockLocked} size="sm" />
                </span>
              )}
              {b.nis && <div className="small text-body-secondary">{b.nis}</div>}
            </CTableDataCell>
            {p.kolom.map((c, j) => {
              const k = kunciSel(b.id_siswa, c.kunci);
              const d = p.draf[k];
              const teks = d ? d.teks : tampilNilai(p.server(k)?.nilai);
              const galat = d ? bacaNilai(d.teks).galat : null;
              const kelas = galat ? 'is-invalid' : p.konflik.has(k) ? 'border-danger border-2' : d ? 'bg-warning-subtle' : '';
              return (
                <CTableDataCell key={c.kunci} className="p-1">
                  <CFormInput
                    size="sm" inputMode="decimal" className={`text-end ${kelas}`} value={teks} disabled={b.terkunci}
                    data-sel={`${i}:${j}`} aria-label={`${c.judul} ${b.nama_lengkap}`}
                    title={galat ?? (p.konflik.has(k) ? 'Nilai ini baru saja diubah pengguna lain; yang tampil adalah nilai terbaru' : undefined)}
                    onChange={(e) => p.setDraf(ubahSel(p.draf, k, e.target.value, p.server(k)))}
                    onKeyDown={(e) => saatTombol(e, i, j)}
                    onPaste={(e) => {
                      const isi = e.clipboardData.getData('text');
                      if (!isi.includes('\n')) return;
                      e.preventDefault();
                      p.setDraf(tempelKolom(p.draf, isi, urutan, i, c.kunci, p.server, terkunci));
                    }}
                  />
                </CTableDataCell>
              );
            })}
            {p.kolomEkstra?.map((x) => <CTableDataCell key={x.judul}>{x.isi(b)}</CTableDataCell>)}
          </CTableRow>
        ))}
      </CTableBody>
    </CTable>
  );
}
