import {
  CAlert, CBadge, CButton, CButtonGroup, CFormInput, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { STATUS_KEHADIRAN_LIST } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { sekarangWib } from '../../jadwal/grid';
import {
  dariServerMapel, jumlahBerubahMapel, keBodyMapel, LABEL_STATUS, labelJam, ringkasan, selisihHari, tandaiSemuaHadir, warnaTerisi, type PetaIsian,
} from '../absensi';
import { absensiMapel, sesiAbsensiMapel, simpanAbsensiMapel } from '../api';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-54 Presensi Mapel (buku mapel, KEP-25). Guru pengampu mengisi presensi siswa per jam pelajaran sesuai jadwal: pilih tanggal,
 * pilih jam pelajaran hari itu, lalu tandai H/S/I/A dan isi alasan. AJ melihat semua jam pelajaran hari itu dan boleh mengoreksi.
 * Independen dari absensi harian (ADM-25): tidak mengubah rekap atau rapor. Status yang berbeda dari absensi harian tampil di panel
 * "Perlu Ditinjau" ADM-25 untuk wali kelas. Tanggal default hari ini, tidak boleh masa depan; tanggal harus jatuh pada hari jam itu.
 */
export function AbsensiMapelPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const semua = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const hariIni = sekarangWib().tanggal;
  const [params, setParams] = useSearchParams();
  const tanggal = params.get('tanggal') || hariIni;
  const idJadwal = params.get('id_jadwal') || '';
  const [isian, setIsian] = useState<PetaIsian>({});

  const sesi = useQuery({
    queryKey: [jenjang, 'absensi', 'mapel', 'sesi', tanggal],
    queryFn: () => sesiAbsensiMapel(tanggal),
    retry: false,
  });
  const q = useQuery({
    queryKey: [jenjang, 'absensi', 'mapel', idJadwal, tanggal],
    queryFn: () => absensiMapel(idJadwal, tanggal),
    enabled: idJadwal !== '',
    retry: false,
  });
  const server = useMemo(() => q.data?.data.baris ?? [], [q.data]);
  useEffect(() => setIsian(dariServerMapel(server)), [server]);

  const simpan = useMutation({
    mutationFn: () => simpanAbsensiMapel(idJadwal, tanggal, keBodyMapel(isian)),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'absensi'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const atur = (ubah: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(ubah)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };
  const r = ringkasan(isian);
  const berubah = jumlahBerubahMapel(isian, server);
  const lampau = selisihHari(tanggal, hariIni);
  const daftarSesi = sesi.data?.data ?? [];
  const info = q.data?.data.sesi;

  return (
    <>
      <h4 className="mb-3">Presensi Mapel</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Tanggal:
          <CFormInput size="sm" type="date" value={tanggal} max={hariIni}
            onChange={(e) => e.target.value && atur({ tanggal: e.target.value, id_jadwal: null })} style={{ width: 'auto' }} />
        </label>
        {idJadwal && <CButton size="sm" color="secondary" variant="outline" onClick={() => atur({ id_jadwal: null })}>Kembali ke Daftar Jam</CButton>}
      </div>
      {lampau < -7 && <CAlert color="warning">Anda mengubah presensi {-lampau} hari yang lalu.</CAlert>}

      {!idJadwal && (
        <PanelCard judul={`Jam Pelajaran · ${tanggal}`}>
          {sesi.isLoading ? <CSpinner size="sm" /> : sesi.isError ? <p className="text-danger mb-0">{pesanGalat(sesi.error)}</p>
            : daftarSesi.length === 0 ? (
              <p className="text-body-secondary mb-0">
                {semua ? 'Tidak ada jam pelajaran pada tanggal ini.' : 'Anda tidak punya jam mengajar pada tanggal ini.'}
              </p>
            ) : (
              <CTable hover responsive small className="align-middle mb-0">
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell>Jam</CTableHeaderCell>
                    <CTableHeaderCell>Mata Pelajaran</CTableHeaderCell>
                    <CTableHeaderCell>Rombel</CTableHeaderCell>
                    {semua && <CTableHeaderCell>Guru</CTableHeaderCell>}
                    <CTableHeaderCell>Terisi</CTableHeaderCell>
                    <CTableHeaderCell style={{ width: 120 }} />
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {daftarSesi.map((s) => (
                    <CTableRow key={s.id_jadwal}>
                      <CTableDataCell>{labelJam(s)}</CTableDataCell>
                      <CTableDataCell>{s.nama_mapel}</CTableDataCell>
                      <CTableDataCell>{s.nama_rombel}</CTableDataCell>
                      {semua && <CTableDataCell>{s.nama_guru}</CTableDataCell>}
                      <CTableDataCell>
                        <CBadge color={warnaTerisi(s.jumlah_terisi, s.jumlah_peserta)}>{s.jumlah_terisi} / {s.jumlah_peserta}</CBadge>
                      </CTableDataCell>
                      <CTableDataCell className="text-end">
                        <CButton size="sm" color="primary" variant="outline" onClick={() => atur({ id_jadwal: s.id_jadwal })}>
                          {s.jumlah_terisi > 0 ? 'Ubah' : 'Isi Presensi'}
                        </CButton>
                      </CTableDataCell>
                    </CTableRow>
                  ))}
                </CTableBody>
              </CTable>
            )}
        </PanelCard>
      )}

      {idJadwal && (
        <PanelCard
          judul={info ? `${info.nama_mapel} · ${info.nama_rombel} · ${labelJam(info)} · ${tanggal}` : 'Daftar siswa'}
          aksi={<CButton size="sm" color="success" variant="outline" disabled={r.belum === 0} onClick={() => setIsian(tandaiSemuaHadir(isian))}>Tandai semua hadir</CButton>}
        >
          {q.isLoading ? <CSpinner size="sm" /> : q.isError ? <p className="text-danger mb-0">{pesanGalat(q.error)}</p> : (
            <>
              <CTable hover responsive small className="align-middle">
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell style={{ width: 50 }}>No</CTableHeaderCell>
                    <CTableHeaderCell>Nama</CTableHeaderCell>
                    <CTableHeaderCell>Status</CTableHeaderCell>
                    <CTableHeaderCell>Alasan</CTableHeaderCell>
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {server.map((b, i) => {
                    const x = isian[b.id_siswa] ?? { status: null, keterangan: '' };
                    return (
                      <CTableRow key={b.id_siswa}>
                        <CTableDataCell>{b.nomor_urut ?? i + 1}</CTableDataCell>
                        <CTableDataCell>{b.nama_lengkap}</CTableDataCell>
                        <CTableDataCell>
                          <CButtonGroup size="sm" role="group" aria-label={`Status ${b.nama_lengkap}`}>
                            {STATUS_KEHADIRAN_LIST.map((s) => (
                              <CButton key={s} color={LABEL_STATUS[s].warna} variant={x.status === s ? undefined : 'outline'} title={s}
                                onClick={() => setIsian({ ...isian, [b.id_siswa]: { ...x, status: s } })}>
                                {LABEL_STATUS[s].singkat}
                              </CButton>
                            ))}
                          </CButtonGroup>
                        </CTableDataCell>
                        <CTableDataCell>
                          <CFormInput size="sm" maxLength={255} value={x.keterangan} placeholder={x.status && x.status !== 'HADIR' ? 'Disarankan diisi' : ''}
                            aria-label={`Alasan ${b.nama_lengkap}`}
                            onChange={(e) => setIsian({ ...isian, [b.id_siswa]: { ...x, keterangan: e.target.value } })} />
                        </CTableDataCell>
                      </CTableRow>
                    );
                  })}
                </CTableBody>
              </CTable>
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div className="d-flex gap-2 flex-wrap">
                  {STATUS_KEHADIRAN_LIST.map((s) => <CBadge key={s} color={LABEL_STATUS[s].warna}>{s} {r[s]}</CBadge>)}
                  <CBadge color="secondary">Belum diisi {r.belum}</CBadge>
                </div>
                <CButton color="primary" disabled={simpan.isPending || lampau > 0 || keBodyMapel(isian).length === 0} onClick={() => simpan.mutate()}>
                  Simpan{berubah > 0 ? ` (${berubah} berubah)` : ''}
                </CButton>
              </div>
            </>
          )}
        </PanelCard>
      )}
    </>
  );
}
