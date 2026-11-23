import { CFormInput, CFormSelect, CPagination, CPaginationItem, CTable } from '@coreui/react';
import { Fragment, useEffect, type ReactNode } from 'react';

export interface Kolom<T> {
  judul: string;
  /** 'kanan' untuk angka (R6). */
  rata?: 'tengah' | 'kanan';
  lebar?: string;
  sel: (baris: T) => ReactNode;
}

export interface DataTableProps<T> {
  kolom: Kolom<T>[];
  baris: T[];
  /** Total seluruh data di server (paginasi server, PLAN §7.5). */
  total: number;
  halaman: number;
  batas: number;
  cari: string;
  loading?: boolean;
  /** Sembunyikan kolom cari bila endpoint tidak punya parameter pencarian. */
  tanpaCari?: boolean;
  /** Petunjuk di kotak cari, mis. kolom apa saja yang dicari. */
  placeholderCari?: string;
  onHalaman: (halaman: number) => void;
  onBatas: (batas: number) => void;
  onCari: (cari: string) => void;
  kunci: (baris: T) => string;
}

const PILIHAN_BATAS = [10, 20, 50, 100];

/**
 * Halaman yang valid untuk `total` dan `batas` (BUG-018). Setelah baris terakhir di halaman terakhir dihapus, halaman aktif
 * melewati jumlah halaman. Total 0 tidak dikoreksi: itu data yang belum dimuat atau memang kosong.
 */
export function halamanTerkoreksi(halaman: number, total: number, batas: number): number {
  if (total <= 0) return halaman;
  return Math.min(halaman, Math.max(1, Math.ceil(total / batas)));
}

/** Perangkat tabel bergaya DataTables berbahasa Indonesia (R6-R7). */
export function DataTable<T>(p: DataTableProps<T>) {
  const totalHalaman = Math.max(1, Math.ceil(p.total / p.batas));
  const { halaman, loading, onHalaman, total, batas } = p;

  // Data stale selama `loading` bisa membuat total lama: koreksi hanya setelah data terbaru dimuat.
  useEffect(() => {
    if (loading) return;
    const benar = halamanTerkoreksi(halaman, total, batas);
    if (benar !== halaman) onHalaman(benar);
  }, [halaman, total, batas, loading, onHalaman]);

  const awal = p.total === 0 ? 0 : (p.halaman - 1) * p.batas + 1;
  const akhir = Math.min(p.total, p.halaman * p.batas);

  // Jendela paginasi: halaman pertama, terakhir, dan dua tetangga halaman aktif.
  const nomor = Array.from({ length: totalHalaman }, (_, i) => i + 1).filter(
    (n) => n === 1 || n === totalHalaman || Math.abs(n - p.halaman) <= 2,
  );

  return (
    <div>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <label className="d-flex align-items-center gap-2 mb-0">
          Tampilkan
          <CFormSelect size="sm" value={p.batas} onChange={(e) => p.onBatas(Number(e.target.value))} style={{ width: 'auto' }}>
            {PILIHAN_BATAS.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </CFormSelect>
          data
        </label>
        {!p.tanpaCari && (
          <label className="d-flex align-items-center gap-2 mb-0">
            Cari:
            <CFormInput size="sm" value={p.cari} placeholder={p.placeholderCari} onChange={(e) => p.onCari(e.target.value)} style={{ width: p.placeholderCari ? '20rem' : '14rem' }} />
          </label>
        )}
      </div>

      <div className="table-responsive">
        <CTable small bordered striped hover className="table-aksen mb-2" aria-busy={p.loading}>
          <thead>
            <tr>
              <th className="text-center" style={{ width: '3.5rem' }}>No</th>
              {p.kolom.map((k) => (
                <th key={k.judul} className={k.rata === 'kanan' ? 'text-end' : k.rata === 'tengah' ? 'text-center' : ''} style={{ width: k.lebar }}>
                  {k.judul}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {p.baris.length === 0 ? (
              <tr>
                <td colSpan={p.kolom.length + 1} className="text-center text-body-secondary py-4">
                  Tidak ada data yang ditampilkan
                </td>
              </tr>
            ) : (
              p.baris.map((b, i) => (
                <tr key={p.kunci(b)}>
                  <td className="text-center">{awal + i}</td>
                  {p.kolom.map((k) => (
                    <td key={k.judul} className={k.rata === 'kanan' ? 'text-end' : k.rata === 'tengah' ? 'text-center' : ''}>
                      {k.sel(b)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </CTable>
      </div>

      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <small className="text-body-secondary">
          Menampilkan {awal} sampai {akhir} dari {p.total} data
        </small>
        <CPagination size="sm" className="mb-0" aria-label="Halaman">
          <CPaginationItem disabled={p.halaman <= 1} onClick={() => p.onHalaman(p.halaman - 1)}>Sebelumnya</CPaginationItem>
          {nomor.map((n, i) => (
            <Fragment key={n}>
              {i > 0 && n - nomor[i - 1] > 1 && <CPaginationItem disabled>…</CPaginationItem>}
              <CPaginationItem active={n === p.halaman} onClick={() => p.onHalaman(n)}>{n}</CPaginationItem>
            </Fragment>
          ))}
          <CPaginationItem disabled={p.halaman >= totalHalaman} onClick={() => p.onHalaman(p.halaman + 1)}>Berikutnya</CPaginationItem>
        </CPagination>
      </div>
    </div>
  );
}
