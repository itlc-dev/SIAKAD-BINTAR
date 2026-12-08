import { cilLockLocked, cilTrash } from '@coreui/icons';
import CIcon from '@coreui/icons-react';
import { CButton, CFormInput, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow } from '@coreui/react';
import type { SelNilai } from '@siakad/shared-types';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { bacaNilai, kunciSel, tampilNilai, tempelBlok2D, ubahSel, type PetaDraf } from './nilai';

export interface KolomGrid {
  kunci: string;
  judul: string;
  /** Tooltip kepala kolom (deskripsi TP). */
  keterangan?: string;
  /** Default true bila `onHapusKolom` diberikan; set false untuk menyembunyikan tombol hapus pada kolom tertentu. */
  bisaHapus?: boolean;
}

export interface BarisGrid {
  id_siswa: string;
  nomor_urut: number | null;
  nis: string | null;
  nama_lengkap: string;
  terkunci: boolean;
}

const STICKY_NO: CSSProperties = { position: 'sticky', left: 0, zIndex: 2, width: 44, minWidth: 44, backgroundColor: 'var(--cui-body-bg)' };
const STICKY_NAMA: CSSProperties = { position: 'sticky', left: 44, zIndex: 2, minWidth: 180, backgroundColor: 'var(--cui-body-bg)' };

/**
 * Grid nilai Pro (`ADM-18`/`ADM-19`, `FITUR-03`, `UX-WF-A5`, `UX-WF-A8`).
 * - Navigasi panah 4 arah + Enter + auto-select saat fokus.
 * - Tempel blok 2D dari Excel (`\t` lintas kolom, `\n` lintas baris), melewati baris & kolom terkunci.
 * - Header dan kolom No/Nama menempel (sticky) untuk kelas besar.
 * - Mode baca-saja proaktif (`bacaSaja` & `kolomTerkunci`) serta tombol hapus kolom di header.
 */
export function GridNilai(p: {
  kolom: KolomGrid[];
  baris: BarisGrid[];
  server: (k: string) => SelNilai | undefined;
  draf: PetaDraf;
  setDraf: (d: PetaDraf) => void;
  konflik: Set<string>;
  /** Mode baca-saja seluruh grid (role non-tulis atau semua periode tutup, UX-WF-A5). */
  bacaSaja?: boolean;
  /** Himpunan kunci kolom yang dikunci periode (untuk non-admin, UX-WF-A5). */
  kolomTerkunci?: ReadonlySet<string>;
  /** Tooltip alasan saat kolom dikunci (Zero Silent Disabled Controls). */
  alasanKolomTerkunci?: (kunciKolom: string) => string | undefined;
  /** Callback tombol hapus kolom (FITUR-03). */
  onHapusKolom?: (kolom: KolomGrid) => void;
  /** Baris kepala tambahan di atas judul kolom (kelompok LM). */
  kepalaAtas?: ReactNode;
  /** Kolom tambahan di kanan (mis. teknik penilaian, status kelengkapan). */
  kolomEkstra?: { judul: string; isi: (b: BarisGrid) => ReactNode }[];
}) {
  const urutanSiswa = p.baris.map((b) => b.id_siswa);
  const urutanKolom = p.kolom.map((c) => c.kunci);
  const terkunciBaris = (id: string) => p.baris.find((b) => b.id_siswa === id)?.terkunci ?? false;
  const terkunciKolom = (kunciKolom: string) => Boolean(p.bacaSaja || p.kolomTerkunci?.has(kunciKolom));

  const pindah = (baris: number, kolom: number) => {
    const el = document.querySelector<HTMLInputElement>(`[data-sel="${baris}:${kolom}"]`);
    if (el && !el.disabled) el.focus();
  };

  const saatTombol = (e: KeyboardEvent<HTMLInputElement>, baris: number, kolom: number) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      pindah(baris + 1, kolom);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      pindah(baris - 1, kolom);
    } else if (e.key === 'ArrowLeft') {
      const input = e.currentTarget;
      if (input.selectionStart === 0 && input.selectionEnd === 0) {
        e.preventDefault();
        pindah(baris, kolom - 1);
      }
    } else if (e.key === 'ArrowRight') {
      const input = e.currentTarget;
      if (input.selectionStart === input.value.length && input.selectionEnd === input.value.length) {
        e.preventDefault();
        pindah(baris, kolom + 1);
      }
    }
  };

  return (
    <div className="table-responsive mb-2" style={{ maxHeight: '65vh', overflow: 'auto' }}>
      <CTable bordered small className="align-middle mb-0 tabel-nilai">
        <CTableHead style={{ position: 'sticky', top: 0, zIndex: 3, backgroundColor: 'var(--cui-body-bg)' }}>
          {p.kepalaAtas}
          <CTableRow>
            <CTableHeaderCell style={{ ...STICKY_NO, zIndex: 4 }}>No</CTableHeaderCell>
            <CTableHeaderCell style={{ ...STICKY_NAMA, zIndex: 4 }}>Nama</CTableHeaderCell>
            {p.kolom.map((c) => {
              const kolDikunci = terkunciKolom(c.kunci);
              const tampilHapus = Boolean(p.onHapusKolom) && c.bisaHapus !== false && !kolDikunci;
              const alasanKunci = p.alasanKolomTerkunci?.(c.kunci);
              return (
                <CTableHeaderCell key={c.kunci} className="text-center" title={alasanKunci ?? c.keterangan} style={{ minWidth: 84 }}>
                  <div className="d-inline-flex align-items-center justify-content-center gap-1">
                    <span>{c.judul}</span>
                    {kolDikunci && !p.bacaSaja && (
                      <span className="text-body-secondary" title={alasanKunci ?? 'Periode kolom ini sedang ditutup'}>
                        <CIcon icon={cilLockLocked} size="sm" />
                      </span>
                    )}
                    {tampilHapus && (
                      <CButton
                        size="sm"
                        color="danger"
                        variant="ghost"
                        className="p-0 px-1"
                        title={`Hapus seluruh nilai pada kolom ${c.judul}`}
                        aria-label={`Hapus kolom ${c.judul}`}
                        onClick={() => p.onHapusKolom?.(c)}
                      >
                        <CIcon icon={cilTrash} size="sm" />
                      </CButton>
                    )}
                  </div>
                </CTableHeaderCell>
              );
            })}
            {p.kolomEkstra?.map((x) => <CTableHeaderCell key={x.judul}>{x.judul}</CTableHeaderCell>)}
          </CTableRow>
        </CTableHead>
        <CTableBody>
          {p.baris.map((b, i) => (
            <CTableRow key={b.id_siswa} color={b.terkunci ? 'light' : undefined}>
              <CTableDataCell style={STICKY_NO}>{b.nomor_urut ?? i + 1}</CTableDataCell>
              <CTableDataCell style={STICKY_NAMA}>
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
                const nonaktif = b.terkunci || terkunciKolom(c.kunci);
                const kelas = galat ? 'is-invalid' : p.konflik.has(k) ? 'border-danger border-2' : d ? 'bg-warning-subtle' : '';
                const tooltip = galat
                  ?? (p.konflik.has(k) ? 'Nilai ini baru saja diubah pengguna lain; yang tampil adalah nilai terbaru' : undefined)
                  ?? (b.terkunci ? 'Rapor siswa ini sudah dikunci' : undefined)
                  ?? (terkunciKolom(c.kunci) ? (p.alasanKolomTerkunci?.(c.kunci) ?? 'Mode baca saja') : undefined);
                return (
                  <CTableDataCell key={c.kunci} className="p-1">
                    <CFormInput
                      size="sm" inputMode="decimal" className={`text-end ${kelas}`} value={teks} disabled={nonaktif}
                      data-sel={`${i}:${j}`} aria-label={`${c.judul} ${b.nama_lengkap}`}
                      title={tooltip}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => p.setDraf(ubahSel(p.draf, k, e.target.value, p.server(k)))}
                      onKeyDown={(e) => saatTombol(e, i, j)}
                      onPaste={(e) => {
                        if (nonaktif) return;
                        const isi = e.clipboardData.getData('text');
                        if (!isi.includes('\n') && !isi.includes('\t')) return;
                        e.preventDefault();
                        p.setDraf(tempelBlok2D(p.draf, isi, urutanSiswa, urutanKolom, i, j, p.server, terkunciBaris, terkunciKolom));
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
    </div>
  );
}
