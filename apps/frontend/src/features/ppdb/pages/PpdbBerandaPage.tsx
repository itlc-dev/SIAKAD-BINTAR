import { CAlert, CBadge, CButton, CCard, CCardBody, CSpinner } from '@coreui/react';
import type { PeriodePpdbPublik } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ApiError } from '../../../lib/api-client';
import { hariIni, tanggalIndonesia } from '../../../lib/format';
import { periodePublik } from '../api';
import { PpdbShell } from '../components/PpdbShell';
import { periodeMasihBerlaku, sisaHari } from '../ppdb';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/** Kelompokkan per jenjang dengan urutan jenjang pertama kali muncul (server sudah mengurutkan). */
function kelompokkan(daftar: PeriodePpdbPublik[]): [string, PeriodePpdbPublik[]][] {
  const peta = new Map<string, PeriodePpdbPublik[]>();
  for (const p of daftar) peta.set(p.jenjang, [...(peta.get(p.jenjang) ?? []), p]);
  return [...peta.entries()];
}

/**
 * PUB-02 · Beranda PPDB (`ppdb.<domain>/`). Periode yang sedang dibuka dari seluruh jenjang, dikelompokkan per jenjang.
 * Periode di luar rentang tanggal tidak menampilkan tombol daftar meski statusnya masih dibuka.
 */
export function PpdbBerandaPage() {
  const query = useQuery({ queryKey: ['ppdb', 'periode-publik'], queryFn: periodePublik });
  const hari = hariIni();
  const daftar = query.data?.data ?? [];
  const kelompok = kelompokkan(daftar);

  return (
    <PpdbShell judul="Pendaftaran yang sedang dibuka">
      {query.isPending && (
        <div className="text-center py-5">
          <CSpinner />
        </div>
      )}
      {query.isError && (
        <CAlert color="warning">
          {pesanGalat(query.error)}{' '}
          <CButton size="sm" color="warning" variant="outline" onClick={() => void query.refetch()}>
            Coba lagi
          </CButton>
        </CAlert>
      )}
      {query.isSuccess && kelompok.length === 0 && (
        <CAlert color="info">Belum ada pendaftaran yang dibuka. Silakan kembali lagi nanti atau hubungi sekolah yang dituju.</CAlert>
      )}

      {kelompok.map(([jenjang, periode]) => (
        <section key={jenjang} className="mb-4" aria-label={`Jenjang ${jenjang}`}>
          <h3 className="h6 text-uppercase text-body-secondary mb-2">{jenjang}</h3>
          <div className="d-flex flex-column gap-3">
            {periode.map((p) => {
              const berlaku = periodeMasihBerlaku(p, hari);
              const sisa = sisaHari(p.tgl_tutup, hari);
              return (
                <CCard key={p.id}>
                  <CCardBody>
                    <div className="d-flex flex-wrap justify-content-between align-items-start gap-2">
                      <div>
                        <h4 className="h6 mb-1">{p.nama_periode}</h4>
                        <div className="small text-body-secondary">
                          Tahun ajaran {p.tahun_ajaran} · {tanggalIndonesia(p.tgl_buka)} s.d. {tanggalIndonesia(p.tgl_tutup)}
                        </div>
                      </div>
                      {berlaku ? (
                        <CBadge color={sisa !== null && sisa <= 3 ? 'warning' : 'success'}>
                          {sisa === 0 ? 'Hari terakhir' : `${sisa} hari lagi`}
                        </CBadge>
                      ) : (
                        <CBadge color="secondary">{hari < p.tgl_buka ? 'Belum dimulai' : 'Sudah ditutup'}</CBadge>
                      )}
                    </div>
                    {p.persyaratan.length > 0 && (
                      <div className="mt-3">
                        <div className="small fw-semibold mb-1">Berkas yang disiapkan</div>
                        <ul className="small mb-0 ps-3">
                          {p.persyaratan.map((s) => (
                            <li key={s.jenis_berkas}>
                              {s.nama}
                              {s.wajib ? '' : ' (opsional)'}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {berlaku && (
                      <Link to={`/daftar/${p.id}`} className="btn btn-primary btn-sm mt-3">
                        Daftar Sekarang
                      </Link>
                    )}
                  </CCardBody>
                </CCard>
              );
            })}
          </div>
        </section>
      ))}

      <p className="text-body-secondary small mt-4 mb-0">
        Sudah mendaftar? <Link to="/lacak">Lacak status pendaftaran</Link> dengan nomor pendaftaran dan tanggal lahir.
      </p>
    </PpdbShell>
  );
}
