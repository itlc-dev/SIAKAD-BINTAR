import {
  CAlert, CBadge, CButton, CCard, CCardBody, CCardHeader, CCol, CFormLabel, CFormSelect, CNav, CNavItem, CNavLink, CRow, CSpinner,
  CTable,
} from '@coreui/react';
import { LABEL_PREDIKAT_SIKAP_K13, labelSemester, type TranskripSemesterItem } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { useAnakOrtu } from '../../orang-tua/AnakOrtuContext';
import { transkripSaya, unduhPdfTranskrip } from '../api';
import { labelKeputusan, labelStatusTranskrip, labelTabTranskrip, ringkasTranskrip, rupiah, semesterTerbuka, tertahanSpp } from '../rapor';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

const LABEL_KELOMPOK: Record<string, string> = {
  UMUM: 'Umum',
  PILIHAN: 'Pilihan',
  KEJURUAN: 'Kejuruan',
  MULOK: 'Muatan Lokal',
};

/**
 * SO-02 Transkrip Nilai (portal siswa & orang tua, mobile-first).
 * Nilai per mata pelajaran hanya tampil untuk semester yang sudah berstatus `DISETUJUI` Kepala Sekolah DAN SPP semester itu lunas.
 */
export function TranskripNilaiPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const { idSiswaAktif, siap } = useAnakOrtu();
  const [idSemesterDipilih, setIdSemesterDipilih] = useState<string | null>(null);
  const [mengunduh, setMengunduh] = useState<string | null>(null);

  useEffect(() => {
    setIdSemesterDipilih(null);
  }, [idSiswaAktif]);

  const q = useQuery({
    queryKey: [jenjang, 'rapor', 'transkrip-saya', idSiswaAktif ?? 'saya'],
    queryFn: () => transkripSaya(idSiswaAktif),
    enabled: siap,
    retry: false,
  });
  const data = q.data?.data ?? null;
  const semuaSemester = data?.semester ?? [];
  const ringkas = ringkasTranskrip(semuaSemester);

  // Pilih otomatis semester pertama yang sudah disetujui dan lunas (atau tertahan SPP, atau terbaru).
  const semAktif: TranskripSemesterItem | null =
    semuaSemester.find((s) => s.id_semester === idSemesterDipilih)
    ?? semuaSemester.find(semesterTerbuka)
    ?? semuaSemester.find(tertahanSpp)
    ?? semuaSemester[0]
    ?? null;

  const statusLencana = semAktif ? labelStatusTranskrip(semAktif.status_rapor, semAktif.spp_lunas) : null;

  async function unduh(idSemester?: string, kodeTa?: string, semesterKe?: number) {
    if (!data) return;
    const kunci = idSemester ?? 'SEMUA';
    setMengunduh(kunci);
    try {
      const sufiks = idSemester && kodeTa && semesterKe ? `-${kodeTa.replace('/', '-')}-s${semesterKe}` : '';
      await unduhPdfTranskrip({
        idSemester,
        idSiswa: idSiswaAktif,
        namaBerkas: `transkrip-nilai-${data.siswa.nis}${sufiks}.pdf`,
      });
    } catch (e) {
      dialog.gagal(pesanGalat(e));
    } finally {
      setMengunduh(null);
    }
  }

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div>
          <h4 className="mb-0">Transkrip Nilai</h4>
          <small className="text-body-secondary">Ringkasan nilai akademik yang telah disetujui Kepala Sekolah</small>
        </div>
        {data && ringkas.semesterDisetujui > 0 && (
          <CButton color="primary" disabled={mengunduh !== null} onClick={() => void unduh()}>
            {mengunduh === 'SEMUA' ? 'Menyiapkan PDF…' : 'Unduh Transkrip Nilai (PDF)'}
          </CButton>
        )}
      </div>

      {siap && q.isLoading && <CSpinner size="sm" />}
      {q.isError && <CAlert color="danger">{pesanGalat(q.error)}</CAlert>}

      {data && (
        <>
          <CCard className="mb-3 border-0 shadow-sm" style={{ borderLeft: '4px solid #13294B' }}>
            <CCardBody>
              <CRow className="g-3 align-items-center">
                <CCol md={7}>
                  <div className="small text-uppercase text-body-secondary fw-semibold">Identitas Peserta Didik</div>
                  <div className="fs-5 fw-bold">{data.siswa.nama_lengkap}</div>
                  <div className="small text-body-secondary">
                    NIS: <strong>{data.siswa.nis}</strong>
                    {data.siswa.nisn && <> · NISN: <strong>{data.siswa.nisn}</strong></>}
                    {' '}· {data.sekolah}
                  </div>
                </CCol>
                <CCol md={5}>
                  <div className="d-flex flex-wrap justify-content-md-end gap-3">
                    <div>
                      <div className="small text-body-secondary">Semester Disetujui</div>
                      <div className="fs-5 fw-bold">{ringkas.semesterDisetujui}</div>
                    </div>
                    <div>
                      <div className="small text-body-secondary">Total Mapel</div>
                      <div className="fs-5 fw-bold">{ringkas.totalMapel}</div>
                    </div>
                    <div>
                      <div className="small text-body-secondary">Rata-Rata</div>
                      <div className="fs-5 fw-bold text-primary">
                        {ringkas.rataKumulatif !== null ? ringkas.rataKumulatif.toFixed(2) : '-'}
                      </div>
                    </div>
                  </div>
                </CCol>
              </CRow>
            </CCardBody>
          </CCard>

          <CAlert color="info" className="py-2 small">
            Transkrip Nilai merupakan ringkasan capaian akademik untuk informasi siswa/orang tua dan <strong>bukan pengganti Rapor resmi</strong>.
            Nilai setiap semester baru ditampilkan setelah disetujui Kepala Sekolah dan SPP semester tersebut lunas.
          </CAlert>

          {semuaSemester.length === 0 ? (
            <CAlert color="secondary">Belum ada data semester untuk siswa ini.</CAlert>
          ) : (
            <>
              <CRow className="g-2 align-items-end mb-3">
                <CCol xs={12} md={6}>
                  <CFormLabel htmlFor="transkrip-semester" className="small fw-semibold mb-1">
                    Pilih Semester / Tahun Ajaran (Riwayat Nilai)
                  </CFormLabel>
                  <CFormSelect
                    id="transkrip-semester"
                    aria-label="Pilih semester"
                    value={semAktif?.id_semester ?? ''}
                    onChange={(e) => setIdSemesterDipilih(e.target.value)}
                  >
                    {semuaSemester.map((s) => (
                      <option key={s.id_semester} value={s.id_semester}>
                        {s.kode_tahun_ajaran} · {s.nama_semester} ({s.nama_rombel}) · {labelTabTranskrip(s).teks}
                      </option>
                    ))}
                  </CFormSelect>
                </CCol>
              </CRow>

              {semuaSemester.length > 1 && (
                <CNav variant="pills" className="gap-2 mb-3 flex-wrap d-none d-md-flex">
                  {semuaSemester.map((s) => {
                    const terpilih = semAktif?.id_semester === s.id_semester;
                    const lencana = labelTabTranskrip(s);
                    return (
                      <CNavItem key={s.id_semester}>
                        <CNavLink
                          active={terpilih}
                          style={{ cursor: 'pointer' }}
                          onClick={() => setIdSemesterDipilih(s.id_semester)}
                          className="d-flex align-items-center gap-2"
                        >
                          <span>{labelSemester(s)}</span>
                          <CBadge
                            color={terpilih && lencana.warna === 'success' ? 'light' : lencana.warna}
                            textColor={terpilih && lencana.warna !== 'secondary' ? 'dark' : undefined}
                          >
                            {lencana.teks}
                          </CBadge>
                        </CNavLink>
                      </CNavItem>
                    );
                  })}
                </CNav>
              )}

              {semAktif && statusLencana && (
                <CCard className="mb-3">
                  <CCardHeader className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                    <div>
                      <div className="fw-semibold">
                        {labelSemester(semAktif)} · Rombel {semAktif.nama_rombel}
                        {semAktif.fase ? ` (Fase ${semAktif.fase})` : ''}
                      </div>
                      <div className="small text-body-secondary">{semAktif.nama_tahun_ajaran}</div>
                    </div>
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                      <CBadge color={statusLencana.warna}>
                        {statusLencana.teks}
                      </CBadge>
                      {semesterTerbuka(semAktif) && (
                        <CButton
                          size="sm"
                          color="primary"
                          variant="outline"
                          disabled={mengunduh !== null}
                          onClick={() => void unduh(semAktif.id_semester, semAktif.kode_tahun_ajaran, semAktif.semester_ke)}
                        >
                          {mengunduh === semAktif.id_semester ? 'Menyiapkan…' : 'Unduh Semester Ini'}
                        </CButton>
                      )}
                    </div>
                  </CCardHeader>
                  <CCardBody>
                    {tertahanSpp(semAktif) ? (
                      <CAlert color="warning" className="mb-0">
                        Rapor <strong>{labelSemester(semAktif)}</strong> sudah disetujui, tetapi nilai belum dapat dibuka karena SPP semester ini belum lunas
                        (sisa tagihan <strong>{rupiah(semAktif.sisa_spp)}</strong>). Silakan selesaikan pembayaran di kasir sekolah.{' '}
                        <Link to="/tagihan" className="alert-link">Lihat rincian tagihan</Link>
                      </CAlert>
                    ) : semAktif.status_rapor !== 'DISETUJUI' ? (
                      <CAlert color="secondary" className="mb-0">
                        Nilai untuk <strong>{labelSemester(semAktif)}</strong> belum tersedia karena rapor semester ini masih menunggu persetujuan Kepala Sekolah.
                      </CAlert>
                    ) : (
                      <>
                        {semAktif.mapel.some((m) => m.jenis_kurikulum === 'K13') ? (
                          <>
                            {semAktif.sikap_k13 && (
                              <div className="border rounded p-2 mb-3 small">
                                <div className="fw-semibold mb-1">Sikap Spiritual &amp; Sosial (Kurikulum 2013)</div>
                                <div>
                                  <strong>Spiritual:</strong>{' '}
                                  {semAktif.sikap_k13.predikat_spiritual
                                    ? `${semAktif.sikap_k13.predikat_spiritual} (${LABEL_PREDIKAT_SIKAP_K13[semAktif.sikap_k13.predikat_spiritual]})`
                                    : '-'}
                                  {semAktif.sikap_k13.deskripsi_spiritual ? ` - ${semAktif.sikap_k13.deskripsi_spiritual}` : ''}
                                </div>
                                <div className="mt-1">
                                  <strong>Sosial:</strong>{' '}
                                  {semAktif.sikap_k13.predikat_sosial
                                    ? `${semAktif.sikap_k13.predikat_sosial} (${LABEL_PREDIKAT_SIKAP_K13[semAktif.sikap_k13.predikat_sosial]})`
                                    : '-'}
                                  {semAktif.sikap_k13.deskripsi_sosial ? ` - ${semAktif.sikap_k13.deskripsi_sosial}` : ''}
                                </div>
                              </div>
                            )}

                            <div className="d-none d-md-block table-responsive">
                              <CTable small bordered hover className="align-middle mb-3">
                                <thead className="table-light">
                                  <tr>
                                    <th className="text-center" style={{ width: 44 }}>No</th>
                                    <th>Mata Pelajaran</th>
                                    <th className="text-center" style={{ width: 64 }}>KKM</th>
                                    <th className="text-center" style={{ width: 100 }}>Pengetahuan</th>
                                    <th className="text-center" style={{ width: 100 }}>Keterampilan</th>
                                    <th className="text-center" style={{ width: 88 }}>Nilai Akhir</th>
                                    <th>Deskripsi P &amp; K</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {semAktif.mapel.map((m, idx) => (
                                    <tr key={m.id_mata_pelajaran}>
                                      <td className="text-center text-body-secondary">{idx + 1}</td>
                                      <td className="fw-semibold">{m.nama_mapel}</td>
                                      <td className="text-center text-body-secondary">{m.kkm ?? '-'}</td>
                                      <td className="text-center">
                                        {m.nilai_pengetahuan !== null && m.nilai_pengetahuan !== undefined
                                          ? <>{Math.round(m.nilai_pengetahuan)} {m.predikat_pengetahuan && <CBadge color="info">{m.predikat_pengetahuan}</CBadge>}</>
                                          : '-'}
                                      </td>
                                      <td className="text-center">
                                        {m.nilai_keterampilan !== null && m.nilai_keterampilan !== undefined
                                          ? <>{Math.round(m.nilai_keterampilan)} {m.predikat_keterampilan && <CBadge color="info">{m.predikat_keterampilan}</CBadge>}</>
                                          : '-'}
                                      </td>
                                      <td className="text-center fw-bold">
                                        {m.nilai_akhir_angka === null ? '-' : (
                                          <>{Math.round(m.nilai_akhir_angka)} {m.predikat && <CBadge color="primary">{m.predikat}</CBadge>}</>
                                        )}
                                      </td>
                                      <td className="small">
                                        <div><strong>P:</strong> {m.deskripsi_pengetahuan || '-'}</div>
                                        <div className="mt-1"><strong>K:</strong> {m.deskripsi_keterampilan || '-'}</div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                                {semAktif.rata_rata !== null && (
                                  <tfoot>
                                    <tr className="table-light">
                                      <th colSpan={5} className="text-end">Rata-Rata Semester</th>
                                      <th className="text-center">{semAktif.rata_rata.toFixed(2)}</th>
                                      <th />
                                    </tr>
                                  </tfoot>
                                )}
                              </CTable>
                            </div>

                            <div className="d-md-none d-flex flex-column gap-2 mb-3">
                              {semAktif.mapel.map((m) => (
                                <CCard key={m.id_mata_pelajaran} className="border">
                                  <CCardBody className="py-2 px-3 small">
                                    <div className="d-flex justify-content-between align-items-start gap-2">
                                      <div className="fw-semibold">{m.nama_mapel}</div>
                                      <div className="text-nowrap fw-bold">
                                        {m.nilai_akhir_angka === null ? '-' : Math.round(m.nilai_akhir_angka)}{' '}
                                        {m.predikat && <CBadge color="primary">{m.predikat}</CBadge>}
                                      </div>
                                    </div>
                                    <div className="text-body-secondary mt-1">
                                      KKM {m.kkm ?? '-'} · P: {m.nilai_pengetahuan !== null && m.nilai_pengetahuan !== undefined ? Math.round(m.nilai_pengetahuan) : '-'} · K: {m.nilai_keterampilan !== null && m.nilai_keterampilan !== undefined ? Math.round(m.nilai_keterampilan) : '-'}
                                    </div>
                                    {(m.deskripsi_pengetahuan || m.deskripsi_keterampilan) && (
                                      <div className="mt-1">
                                        {m.deskripsi_pengetahuan && <div><strong>P:</strong> {m.deskripsi_pengetahuan}</div>}
                                        {m.deskripsi_keterampilan && <div><strong>K:</strong> {m.deskripsi_keterampilan}</div>}
                                      </div>
                                    )}
                                  </CCardBody>
                                </CCard>
                              ))}
                              {semAktif.rata_rata !== null && (
                                <div className="border rounded p-2 d-flex justify-content-between small fw-semibold bg-body-tertiary">
                                  <span>Rata-Rata Semester</span>
                                  <span>{semAktif.rata_rata.toFixed(2)}</span>
                                </div>
                              )}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="d-none d-md-block table-responsive">
                              <CTable small bordered hover className="align-middle mb-3">
                                <thead className="table-light">
                                  <tr>
                                    <th className="text-center" style={{ width: 48 }}>No</th>
                                    <th>Mata Pelajaran</th>
                                    <th style={{ width: 130 }}>Kelompok</th>
                                    <th className="text-center" style={{ width: 96 }}>Nilai Akhir</th>
                                    <th className="text-center" style={{ width: 90 }}>Predikat</th>
                                    <th>Capaian Kompetensi</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {semAktif.mapel.length === 0 ? (
                                    <tr>
                                      <td colSpan={6} className="text-center text-body-secondary py-3">Belum ada nilai mata pelajaran tercatat.</td>
                                    </tr>
                                  ) : (
                                    semAktif.mapel.map((m, idx) => (
                                      <tr key={m.id_mata_pelajaran}>
                                        <td className="text-center text-body-secondary">{idx + 1}</td>
                                        <td className="fw-semibold">{m.nama_mapel}</td>
                                        <td className="small text-body-secondary">
                                          {m.kelompok_mapel ? (LABEL_KELOMPOK[m.kelompok_mapel] ?? m.kelompok_mapel) : '-'}
                                        </td>
                                        <td className="text-center fw-bold">
                                          {m.nilai_akhir_angka === null ? '-' : Math.round(m.nilai_akhir_angka)}
                                        </td>
                                        <td className="text-center">
                                          {m.predikat ? <CBadge color="primary">{m.predikat}</CBadge> : '-'}
                                        </td>
                                        <td className="small" style={{ whiteSpace: 'pre-line' }}>{m.deskripsi_capaian || '-'}</td>
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                                {semAktif.rata_rata !== null && (
                                  <tfoot>
                                    <tr className="table-light">
                                      <th colSpan={3} className="text-end">Rata-Rata Semester</th>
                                      <th className="text-center">{semAktif.rata_rata.toFixed(2)}</th>
                                      <th colSpan={2} />
                                    </tr>
                                  </tfoot>
                                )}
                              </CTable>
                            </div>

                            <div className="d-md-none d-flex flex-column gap-2 mb-3">
                              {semAktif.mapel.length === 0 ? (
                                <p className="text-body-secondary small mb-0">Belum ada nilai mata pelajaran tercatat.</p>
                              ) : (
                                semAktif.mapel.map((m) => (
                                  <CCard key={m.id_mata_pelajaran} className="border">
                                    <CCardBody className="py-2 px-3 small">
                                      <div className="d-flex justify-content-between align-items-start gap-2">
                                        <div>
                                          <div className="fw-semibold">{m.nama_mapel}</div>
                                          {m.kelompok_mapel && (
                                            <div className="text-body-secondary">{LABEL_KELOMPOK[m.kelompok_mapel] ?? m.kelompok_mapel}</div>
                                          )}
                                        </div>
                                        <div className="text-nowrap fw-bold">
                                          {m.nilai_akhir_angka === null ? '-' : Math.round(m.nilai_akhir_angka)}{' '}
                                          {m.predikat && <CBadge color="primary">{m.predikat}</CBadge>}
                                        </div>
                                      </div>
                                      {m.deskripsi_capaian && (
                                        <div className="text-body-secondary mt-1" style={{ whiteSpace: 'pre-line' }}>
                                          {m.deskripsi_capaian}
                                        </div>
                                      )}
                                    </CCardBody>
                                  </CCard>
                                ))
                              )}
                              {semAktif.rata_rata !== null && (
                                <div className="border rounded p-2 d-flex justify-content-between small fw-semibold bg-body-tertiary">
                                  <span>Rata-Rata Semester</span>
                                  <span>{semAktif.rata_rata.toFixed(2)}</span>
                                </div>
                              )}
                            </div>
                          </>
                        )}

                        <CRow className="g-3 small">
                          <CCol md={4}>
                            <div className="border rounded p-2 h-100">
                              <div className="fw-semibold mb-1">Kehadiran</div>
                              <div>Sakit: <strong>{semAktif.sakit ?? 0}</strong> hari</div>
                              <div>Izin: <strong>{semAktif.izin ?? 0}</strong> hari</div>
                              <div>Tanpa Keterangan: <strong>{semAktif.alpha ?? 0}</strong> hari</div>
                            </div>
                          </CCol>
                          <CCol md={semAktif.keputusan ? 5 : 8}>
                            <div className="border rounded p-2 h-100">
                              <div className="fw-semibold mb-1">Catatan Wali Kelas</div>
                              <div className="text-body-secondary" style={{ whiteSpace: 'pre-line' }}>
                                {semAktif.catatan_wali_kelas || '-'}
                              </div>
                            </div>
                          </CCol>
                          {semAktif.keputusan && (
                            <CCol md={3}>
                              <div className="border rounded p-2 h-100">
                                <div className="fw-semibold mb-1">Keputusan</div>
                                <div className="fw-bold text-primary">
                                  {labelKeputusan(semAktif.keputusan, semAktif.tingkat && /^\d+$/.test(semAktif.tingkat) ? Number(semAktif.tingkat) : null)}
                                </div>
                              </div>
                            </CCol>
                          )}
                        </CRow>
                      </>
                    )}
                  </CCardBody>
                </CCard>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
