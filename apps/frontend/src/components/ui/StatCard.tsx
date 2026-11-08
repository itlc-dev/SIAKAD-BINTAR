import { CCard, CCardBody, CCardFooter } from '@coreui/react';
import CIcon from '@coreui/icons-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/**
 * Kartu statistik dashboard (PLAN frontend §8, R5, desain Figma `StatCard`): blok ikon berwarna semantik rata kiri, label kecil
 * di atas, angka besar dengan satuan kecil di bawahnya, dan footer "› Lihat semua data". Dipakai dalam baris 4 kartu
 * (`CRow` + `CCol sm={6} lg={3}`). Warna hanya semantik CoreUI (R18), bukan warna merek.
 * Disusun dari CCard, bukan CWidgetStatsF, karena CWidgetStatsF menaruh angka kecil berwarna di atas label (beda dari desain).
 */
export type WarnaStatCard = 'info' | 'success' | 'warning' | 'danger';

export interface StatCardProps {
  label: string;
  /** Angka tampilan yang sudah diformat (mis. `Rp 12.500.000`), bukan hasil hitung di klien (PLAN §7.2). */
  nilai: string | number;
  /** Satuan kecil di belakang angka, mis. "Siswa". */
  satuan?: string;
  warna: WarnaStatCard;
  /** Ikon garis dari `@coreui/icons` (R17). */
  ikon: string | string[];
  /** Route halaman rinci. Tanpa ini footer tidak ditampilkan. */
  tautan?: string;
  /** Kartu dimuat terpisah: saat true angka diganti penanda muat (SO-01: satu kartu gagal tidak menggagalkan halaman). */
  memuat?: boolean;
  /** Pesan galat per kartu. Menggantikan angka. */
  galat?: string;
}

export function StatCard({ label, nilai, satuan, warna, ikon, tautan, memuat, galat }: StatCardProps) {
  let isi: ReactNode;
  if (galat) isi = <span className="fs-6 fw-normal text-danger">{galat}</span>;
  else if (memuat) isi = <span className="text-body-secondary" aria-busy="true">…</span>;
  else
    isi = (
      <>
        {nilai}
        {satuan && <small className="fs-6 fw-normal ms-1">{satuan}</small>}
      </>
    );

  return (
    <CCard className="h-100 overflow-hidden">
      <CCardBody className="d-flex p-0 flex-grow-1">
        <div className={`d-flex align-items-center justify-content-center text-white bg-${warna}`} style={{ width: 72, flexShrink: 0 }}>
          <CIcon icon={ikon} height={24} />
        </div>
        <div className="px-3 py-2">
          <div className="small text-body-secondary">{label}</div>
          <div className="fs-4 fw-semibold">{isi}</div>
        </div>
      </CCardBody>
      {tautan && (
        <CCardFooter className="py-1">
          <Link to={tautan} className="text-decoration-none small text-body-secondary">› Lihat semua data</Link>
        </CCardFooter>
      )}
    </CCard>
  );
}
