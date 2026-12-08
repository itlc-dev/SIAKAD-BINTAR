import { cilCheckCircle, cilClock, cilCloudDownload, cilPeople, cilWarning } from '@coreui/icons';
import CIcon from '@coreui/icons-react';
import { CAlert, CBadge, CButton, CCol, CFormSelect, CProgress, CRow, CSpinner, CTable } from '@coreui/react';
import type { Rombel, Semester } from '@siakad/shared-types';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { StatCard } from '../../../components/ui/StatCard';
import { ApiError } from '../../../lib/api-client';
import { angkaIndonesia } from '../../../lib/format';
import { ambilSemua } from '../../master/semua';
import { ringkasanEksporRapor, unduhEksporRaporZip } from '../api';
import {
  formatUkuranZip,
  namaFileZipFallback,
  persenKesiapanRapor,
  statusKesiapanRombel,
} from '../ekspor-zip';

const pesanGalat = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server';

/**
 * ADM-53 · Ekspor Rapor ZIP per Jenjang (F5-17 / USL-020 / R4).
 * Hanya ADMIN_JENJANG (dan SUPER_ADMIN): pilih semester & rombel opsional, tinjau kesiapan PDF final, lalu unduh ZIP.
 */
export function EksporRaporZipPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();

  const [semesterDipilih, setSemesterDipilih] = useState('');
  const [idRombel, setIdRombel] = useState('');
  const [targetUnduh, setTargetUnduh] = useState<string | null>(null);

  const semesterQ = useQuery({
    queryKey: [jenjang, 'semester', 'semua'],
    queryFn: () => ambilSemua<Semester>('/semester'),
  });

  const daftarSemester = semesterQ.data?.data ?? [];
  const semesterAktif = daftarSemester.find((s) => s.is_active) ?? daftarSemester[0];
  const idSemester = semesterDipilih || semesterAktif?.id || '';

  const rombelQ = useQuery({
    queryKey: [jenjang, 'rombel', 'semester', idSemester],
    queryFn: () => ambilSemua<Rombel>('/rombel', { id_semester: idSemester }),
    enabled: idSemester !== '',
  });

  const ringkasanQ = useQuery({
    queryKey: [jenjang, 'rapor', 'ekspor-zip', 'ringkasan', idSemester, idRombel],
    queryFn: () => ringkasanEksporRapor({ id_semester: idSemester, ...(idRombel ? { id_rombel: idRombel } : {}) }),
    enabled: idSemester !== '',
    retry: false,
    // Auto-polling tiap 10 detik selama masih ada PDF sedang dirender pdf-worker (UX-WF-A12).
    refetchInterval: (query) => ((query.state.data?.data?.total_diproses ?? 0) > 0 ? 10_000 : false),
  });

  const unduhMut = useMutation({
    mutationFn: async (opsi: { idRombel?: string; namaFallback: string; labelTarget: string }) => {
      setTargetUnduh(opsi.labelTarget);
      return unduhEksporRaporZip(
        { id_semester: idSemester, ...(opsi.idRombel ? { id_rombel: opsi.idRombel } : {}) },
        opsi.namaFallback,
      );
    },
    onSuccess: (namaBerkas) => {
      dialog.sukses(`Berkas ZIP "${namaBerkas}" berhasil diunduh`);
    },
    onError: (err) => {
      dialog.gagal(pesanGalat(err));
    },
    onSettled: () => {
      setTargetUnduh(null);
    },
  });

  const d = ringkasanQ.data?.data;
  const persenSiap = d ? persenKesiapanRapor(d.total_siap, d.total_siswa) : 0;

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div>
          <h4 className="mb-1">Ekspor Rapor ZIP</h4>
          <p className="text-body-secondary small mb-0">
            Unduh kumpulan rapor PDF final per semester atau per rombel lengkap dengan <code>_MANIFEST.csv</code> dan{' '}
            <code>_RINGKASAN.txt</code>.
          </p>
        </div>
        {d && (
          <CButton
            color="primary"
            disabled={d.total_siap === 0 || unduhMut.isPending}
            onClick={() =>
              unduhMut.mutate({
                idRombel: idRombel || undefined,
                namaFallback: namaFileZipFallback(d),
                labelTarget: 'semua',
              })
            }
          >
            {unduhMut.isPending && targetUnduh === 'semua' ? (
              <CSpinner size="sm" className="me-2" />
            ) : (
              <CIcon icon={cilCloudDownload} className="me-2" />
            )}
            Unduh Rapor ZIP ({angkaIndonesia(d.total_siap)} PDF)
          </CButton>
        )}
      </div>

      <PanelCard judul="Pilih Cakupan Ekspor">
        {semesterQ.isLoading ? (
          <CSpinner size="sm" />
        ) : semesterQ.isError ? (
          <CAlert color="danger" className="mb-0">{pesanGalat(semesterQ.error)}</CAlert>
        ) : daftarSemester.length === 0 ? (
          <CAlert color="info" className="mb-0">
            Belum ada semester terdaftar. Siapkan tahun ajaran dan semester terlebih dahulu.
          </CAlert>
        ) : (
          <div className="d-flex flex-wrap align-items-end gap-3">
            <div>
              <label htmlFor="ekspor-semester" className="form-label small mb-1">
                Semester
              </label>
              <CFormSelect
                id="ekspor-semester"
                size="sm"
                value={idSemester}
                disabled={unduhMut.isPending}
                onChange={(e) => {
                  setSemesterDipilih(e.target.value);
                  setIdRombel('');
                }}
                style={{ minWidth: '15rem' }}
              >
                {daftarSemester.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama}
                    {s.is_active ? ' (Aktif)' : ''}
                  </option>
                ))}
              </CFormSelect>
            </div>

            <div>
              <label htmlFor="ekspor-rombel" className="form-label small mb-1">
                Rombel (opsional)
              </label>
              <CFormSelect
                id="ekspor-rombel"
                size="sm"
                value={idRombel}
                disabled={rombelQ.isLoading || unduhMut.isPending}
                onChange={(e) => setIdRombel(e.target.value)}
                style={{ minWidth: '15rem' }}
              >
                <option value="">Semua rombel pada semester ini</option>
                {(rombelQ.data?.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nama_rombel}
                  </option>
                ))}
              </CFormSelect>
            </div>

            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              disabled={ringkasanQ.isFetching || unduhMut.isPending}
              onClick={() => void ringkasanQ.refetch()}
            >
              {ringkasanQ.isFetching && <CSpinner size="sm" className="me-1" />}
              Segarkan Status
            </CButton>
          </div>
        )}
      </PanelCard>

      {unduhMut.isPending && (
        <CAlert color="info" className="d-flex align-items-center gap-2 py-2">
          <CSpinner size="sm" />
          <span>Menyiapkan dan mengalirkan berkas ZIP rapor dari server… Jangan tutup halaman ini sampai unduhan selesai.</span>
        </CAlert>
      )}

      {idSemester && ringkasanQ.isLoading && <CSpinner size="sm" className="mb-3" />}
      {idSemester && ringkasanQ.isError && (
        <CAlert color="danger" className="d-flex justify-content-between align-items-center">
          <span>{pesanGalat(ringkasanQ.error)}</span>
          <CButton size="sm" color="danger" variant="outline" onClick={() => void ringkasanQ.refetch()}>
            Coba Lagi
          </CButton>
        </CAlert>
      )}

      {d && (
        <>
          <CRow className="mb-1">
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="Total Siswa" nilai={angkaIndonesia(d.total_siswa)} satuan="Siswa" warna="info" ikon={cilPeople} />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard
                label="Rapor Siap Ekspor"
                nilai={angkaIndonesia(d.total_siap)}
                satuan={`(${persenSiap}%)`}
                warna="success"
                ikon={cilCheckCircle}
              />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="PDF Sedang Diproses" nilai={angkaIndonesia(d.total_diproses)} satuan="Siswa" warna="warning" ikon={cilClock} />
            </CCol>
            <CCol sm={6} lg={3} className="mb-3">
              <StatCard label="Belum Final" nilai={angkaIndonesia(d.total_belum_final)} satuan="Siswa" warna="danger" ikon={cilWarning} />
            </CCol>
          </CRow>

          {d.total_siap === 0 ? (
            <CAlert color="warning" className="py-2">
              Belum ada rapor PDF final (disetujui &amp; selesai dirender) yang siap diekspor untuk pilihan ini.
            </CAlert>
          ) : d.total_diproses > 0 || d.total_belum_final > 0 ? (
            <CAlert color="info" className="py-2 small">
              Hanya <strong>{angkaIndonesia(d.total_siap)}</strong> rapor berstatus final &amp; PDF siap yang akan dimasukkan ke dalam berkas ZIP
              (estimasi <strong>{formatUkuranZip(d.estimasi_ukuran_bytes)}</strong>). Siswa yang belum final atau sedang diproses tetap tercatat statusnya di{' '}
              <code>_MANIFEST.csv</code>.
            </CAlert>
          ) : (
            <CAlert color="success" className="py-2 small">
              Seluruh <strong>{angkaIndonesia(d.total_siap)}</strong> rapor PDF siap diekspor (estimasi ukuran{' '}
              <strong>{formatUkuranZip(d.estimasi_ukuran_bytes)}</strong>).
            </CAlert>
          )}

          <PanelCard
            judul={`Kesiapan Per Rombel · ${d.nama_tahun_ajaran} ${d.nama_semester}`}
            aksi={
              <div className="d-flex flex-wrap align-items-center gap-2">
                {d.total_diproses > 0 && (
                  <CBadge color="warning">Memperbarui otomatis tiap 10 dtk…</CBadge>
                )}
                <span className="small text-body-secondary">
                  Estimasi ukuran: <strong className="text-body">{formatUkuranZip(d.estimasi_ukuran_bytes)}</strong>
                </span>
              </div>
            }
          >
            {d.total_siswa > 0 && (
              <div className="mb-3">
                <div className="d-flex justify-content-between small mb-1">
                  <span>Kelengkapan PDF Final</span>
                  <span>
                    {angkaIndonesia(d.total_siap)} / {angkaIndonesia(d.total_siswa)} ({persenSiap}%)
                  </span>
                </div>
                <CProgress value={persenSiap} color={persenSiap === 100 ? 'success' : 'info'} height={8} />
              </div>
            )}

            {d.rombel.length === 0 ? (
              <p className="text-body-secondary mb-0">Tidak ada rombel pada pilihan semester ini.</p>
            ) : (
              <div className="table-responsive">
                <CTable small bordered striped hover className="align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Kelas</th>
                      <th>Rombel</th>
                      <th className="text-end">Siswa</th>
                      <th className="text-end">Siap</th>
                      <th className="text-end">Diproses</th>
                      <th className="text-end">Belum Final</th>
                      <th className="text-center">Status</th>
                      <th className="text-center" style={{ width: '9rem' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.rombel.map((r) => {
                      const st = statusKesiapanRombel(r);
                      const sedangRombelIni = unduhMut.isPending && targetUnduh === r.id_rombel;
                      return (
                        <tr key={r.id_rombel}>
                          <td>{r.nama_kelas}</td>
                          <td className="fw-medium">{r.nama_rombel}</td>
                          <td className="text-end">{angkaIndonesia(r.total_siswa)}</td>
                          <td className="text-end">{angkaIndonesia(r.siap)}</td>
                          <td className="text-end">{angkaIndonesia(r.diproses)}</td>
                          <td className="text-end">{angkaIndonesia(r.belum_final)}</td>
                          <td className="text-center">
                            <CBadge color={st.warna}>{st.label}</CBadge>
                          </td>
                          <td className="text-center text-nowrap">
                            <div className="d-inline-flex gap-1">
                              <CButton
                                size="sm"
                                color="primary"
                                variant="outline"
                                disabled={r.siap === 0 || unduhMut.isPending}
                                title={r.siap === 0 ? 'Belum ada PDF rapor siap diunduh untuk rombel ini' : undefined}
                                onClick={() =>
                                  unduhMut.mutate({
                                    idRombel: r.id_rombel,
                                    namaFallback: namaFileZipFallback({
                                      jenjang: d.jenjang,
                                      kode_tahun_ajaran: d.kode_tahun_ajaran,
                                      nama_semester: d.nama_semester,
                                      nama_rombel: r.nama_rombel,
                                    }),
                                    labelTarget: r.id_rombel,
                                  })
                                }
                              >
                                {sedangRombelIni && <CSpinner size="sm" className="me-1" />}
                                Unduh ZIP
                              </CButton>
                              {r.belum_final > 0 && (
                                <Link
                                  className="btn btn-sm btn-outline-secondary"
                                  to={`/admin/rapor?id_rombel=${encodeURIComponent(r.id_rombel)}&id_semester=${encodeURIComponent(idSemester)}`}
                                  title="Lihat dan selesaikan rapor yang belum final"
                                >
                                  Rapor →
                                </Link>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </CTable>
              </div>
            )}
            <p className="small text-body-secondary mt-2 mb-0">
              Susunan berkas ZIP: <code>&lt;JENJANG&gt;_&lt;TA&gt;_&lt;Semester&gt;/&lt;Kelas&gt;/&lt;Rombel&gt;/&lt;NISN&gt;_&lt;Nama&gt;.pdf</code>.
              Maksimum 1 ekspor serentak berjalan di server pada saat bersamaan.
            </p>
          </PanelCard>
        </>
      )}
    </>
  );
}
