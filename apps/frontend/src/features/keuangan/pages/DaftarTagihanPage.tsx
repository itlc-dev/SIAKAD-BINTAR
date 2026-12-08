import { CAlert, CBadge, CButton, CCard, CCardBody, CFormInput, CFormSelect, CInputGroup, CInputGroupText, CSpinner, CTable } from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilSearch, cilX } from '@coreui/icons';
import { STATUS_TAGIHAN_LIST, type StatusTagihan } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { hasRole } from '../../../lib/access';
import { tanggalIndonesia } from '../../../lib/format';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { daftarTagihan } from '../api';
import { labelStatusTagihan, namaBulan, rupiah } from '../keuangan';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const BATAS = 20;

/**
 * KSR-06 Daftar tagihan (sprint Putaran 5, baca saja). Dipasang di portal kasir dan admin (`/kasir/tagihan`, `/admin/keuangan/tagihan`).
 * Pencarian dilakukan server (`q`: nama siswa, NIS/NISN, jenis tagihan) karena daftarnya berpaginasi.
 * Ubah diskon (`PATCH /keuangan/tagihan/:id`, `sp_ubah_diskon`) belum ada di MVP.
 */
export function DaftarTagihanPage() {
  const me = useSesi((s) => s.me);
  const bolehBayar = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'BENDAHARA'], host.jenjang);
  const [params] = useSearchParams();
  const idSiswa = params.get('id_siswa') ?? undefined;
  const [status, setStatus] = useState<StatusTagihan | ''>((params.get('status') as StatusTagihan | null) ?? '');
  const [cari, setCari] = useState('');
  const [kata, setKata] = useState('');
  const [halaman, setHalaman] = useState(1);
  // Tunda 300 ms supaya tiap ketukan tidak menjadi satu permintaan; pencarian baru selalu mulai dari halaman 1.
  useEffect(() => {
    const t = setTimeout(() => {
      setKata(cari.trim());
      setHalaman(1);
    }, 300);
    return () => clearTimeout(t);
  }, [cari]);
  const q = useQuery({
    queryKey: [host.jenjang ?? 'YAYASAN', 'keuangan', 'tagihan', idSiswa, status, kata, halaman],
    queryFn: () => daftarTagihan({ id_siswa: idSiswa, status: status || undefined, q: kata || undefined, page: halaman, limit: BATAS }),
    placeholderData: (sebelumnya) => sebelumnya, // daftar lama tetap tampil selama hasil pencarian dimuat (tidak berkedip)
  });
  const meta = q.data?.meta;
  const baris = q.data?.data ?? [];

  return (
    <>
      <h4 className="mb-3">Daftar Tagihan</h4>
      <div className="d-flex flex-wrap gap-2 mb-3">
        <CInputGroup style={{ maxWidth: 420, flex: '1 1 260px' }}>
          <CInputGroupText><CIcon icon={cilSearch} /></CInputGroupText>
          <CFormInput
            type="text"
            inputMode="search"
            aria-label="Cari tagihan"
            placeholder="Cari nama siswa, NIS/NISN, atau jenis tagihan"
            value={cari}
            onChange={(e) => setCari(e.target.value)}
          />
          {cari && (
            <CButton type="button" color="secondary" variant="outline" aria-label="Hapus pencarian" onClick={() => setCari('')}>
              <CIcon icon={cilX} />
            </CButton>
          )}
        </CInputGroup>
        <CFormSelect aria-label="Status" value={status} style={{ maxWidth: 220 }} onChange={(e) => { setStatus(e.target.value as StatusTagihan | ''); setHalaman(1); }}>
          <option value="">Semua status</option>
          {STATUS_TAGIHAN_LIST.map((s) => <option key={s} value={s}>{labelStatusTagihan(s).teks}</option>)}
        </CFormSelect>
      </div>
      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}
      <CCard>
        <CCardBody>
          {q.isLoading ? <CSpinner size="sm" /> : (
            <CTable small responsive hover className="mb-2">
              <thead>
                <tr>
                  <th>Siswa</th><th>Jenis</th><th>Bulan</th><th>Jatuh tempo</th><th className="text-end">Total</th><th className="text-end">Sisa</th><th>Status</th>
                  {bolehBayar && <th className="text-end">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {baris.length === 0 && (
                  <tr><td colSpan={bolehBayar ? 8 : 7} className="text-center text-body-secondary py-4">{kata ? `Tidak ada tagihan yang cocok dengan "${kata}".` : 'Belum ada tagihan.'}</td></tr>
                )}
                {baris.map((t) => {
                  const l = labelStatusTagihan(t.status_tagihan);
                  return (
                    <tr key={t.id}>
                      <td>{t.nama_siswa}<div className="small text-body-secondary">{t.nis ?? '-'}</div></td>
                      <td>{t.jenis_tagihan}</td>
                      <td>{namaBulan(t.bulan)}</td>
                      <td>{tanggalIndonesia(t.tgl_jatuh_tempo)} {t.terlambat && <CBadge color="danger">Lewat</CBadge>}</td>
                      <td className="text-end">{rupiah(t.total_tagihan)}{t.nominal_diskon > 0 && <div className="small text-body-secondary">diskon {rupiah(t.nominal_diskon)}</div>}</td>
                      <td className="text-end">{rupiah(t.sisa_tagihan)}</td>
                      <td><CBadge color={l.warna}>{l.teks}</CBadge></td>
                      {bolehBayar && (
                        <td className="text-end">
                          {t.sisa_tagihan > 0 && t.status_tagihan !== 'BATAL' ? (
                            <Link
                              to="/kasir/pembayaran"
                              state={{
                                siswa: {
                                  id: t.id_siswa,
                                  nama_lengkap: t.nama_siswa,
                                  nis: t.nis,
                                  nisn: null,
                                  nama_rombel: null,
                                  total_tunggakan: t.sisa_tagihan,
                                },
                              }}
                              className="btn btn-sm btn-outline-primary"
                            >
                              Bayar
                            </Link>
                          ) : null}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </CTable>
          )}
          {meta && meta.total_pages > 1 && (
            <div className="d-flex justify-content-between align-items-center">
              <span className="small text-body-secondary">Halaman {meta.page} dari {meta.total_pages} ({meta.total} tagihan)</span>
              <div className="d-flex gap-2">
                <CButton size="sm" color="secondary" variant="outline" disabled={halaman <= 1} onClick={() => setHalaman((h) => h - 1)}>Sebelumnya</CButton>
                <CButton size="sm" color="secondary" variant="outline" disabled={halaman >= meta.total_pages} onClick={() => setHalaman((h) => h + 1)}>Berikutnya</CButton>
              </div>
            </div>
          )}
        </CCardBody>
      </CCard>
    </>
  );
}
