import {
  CAlert, CBadge, CButton, CButtonGroup, CFormInput, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { STATUS_KEHADIRAN_LIST, type SesiAbsensiMapel } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { useJagaPerubahan } from '../../../hooks/useJagaPerubahan';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { sekarangWib } from '../../jadwal/grid';
import {
  bedaDariHarian, bodySemuaHadir, dariServerMapel, harianBelumDiisi, jumlahBedaHarian, jumlahBerubahMapel, jumlahBisaDisalin, keBodyMapel,
  LABEL_STATUS, labelJam, ringkasan, salinDariHarian, selisihHari, tandaiSemuaHadir, warnaTerisi, type PetaIsian,
} from '../absensi';
import { absensiMapel, acuanDariSesi, sesiAbsensiMapel, simpanAbsensiMapel, type AcuanSesi } from '../api';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-54 Presensi Mapel (buku mapel, KEP-25). Guru pengampu mengisi presensi siswa per jam pelajaran sesuai jadwal: pilih tanggal,
 * pilih jam pelajaran hari itu, lalu tandai H/S/I/A dan isi alasan. AJ melihat semua jam pelajaran hari itu dan boleh mengoreksi.
 * Independen dari absensi harian (ADM-25): tidak mengubah rekap atau rapor. Status yang berbeda dari absensi harian tampil di panel
 * "Perlu Ditinjau" ADM-25 untuk wali kelas. Tanggal default hari ini, tidak boleh masa depan; tanggal harus jatuh pada hari jam itu.
 * Kolom "Harian" menampilkan status absensi harian siswa itu (hanya status). "Salin dari Absensi Harian" mengisi FORM untuk baris yang
 * belum diisi; guru lalu mengubah siswa yang berbeda saja dan menyimpan. Menyalin tidak menulis apa pun dan tidak menjadikan buku
 * mapel bergantung pada buku harian. "Semua Hadir" di daftar jam menandai HADIR hanya siswa yang belum diisi, setelah konfirmasi.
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
  // Sesi riwayat (BUG-095): jadwalnya sudah dipindah, dibuka lewat pengampu + slot jam.
  const idPengampu = params.get('id_pengampu') || '';
  const idSlot = params.get('id_slot_jam') || '';
  const acuan: AcuanSesi | null = idJadwal ? { id_jadwal: idJadwal } : idPengampu && idSlot ? { id_pengampu: idPengampu, id_slot_jam: idSlot } : null;
  const kunciAcuan = acuan ? JSON.stringify(acuan) : '';
  const [isian, setIsian] = useState<PetaIsian>({});

  const sesi = useQuery({
    queryKey: [jenjang, 'absensi', 'mapel', 'sesi', tanggal],
    queryFn: () => sesiAbsensiMapel(tanggal),
    retry: false,
  });
  const q = useQuery({
    queryKey: [jenjang, 'absensi', 'mapel', kunciAcuan, tanggal],
    queryFn: () => absensiMapel(acuan as AcuanSesi, tanggal),
    enabled: acuan !== null,
    retry: false,
  });
  const server = useMemo(() => q.data?.data.baris ?? [], [q.data]);
  useEffect(() => setIsian(dariServerMapel(server)), [server]);

  const simpan = useMutation({
    mutationFn: () => simpanAbsensiMapel(acuan as AcuanSesi, tanggal, keBodyMapel(isian)),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'absensi'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  // Pintasan di daftar jam: tandai HADIR hanya siswa yang belum diisi (yang sudah ada tidak diubah). Membaca ulang daftar dulu, jadi
  // tidak menimpa isian yang masuk setelah daftar jam dimuat; bila ternyata sudah penuh, cukup memuat ulang.
  const semuaHadirJam = useMutation({
    mutationFn: async (j: SesiAbsensiMapel) => {
      const items = bodySemuaHadir((await absensiMapel(acuanDariSesi(j), tanggal)).data.baris);
      return items.length === 0 ? null : simpanAbsensiMapel(acuanDariSesi(j), tanggal, items);
    },
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'absensi'] });
      if (r) dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const tandaiSatuJam = async (j: SesiAbsensiMapel) => {
    const kosong = j.jumlah_peserta - j.jumlah_terisi;
    const ya = await dialog.konfirmasi({
      pesan: `Tandai ${kosong} siswa yang belum diisi sebagai HADIR pada ${j.nama_mapel} ${j.nama_rombel} (${labelJam(j)})? Siswa yang sudah diisi tidak diubah.`,
      tombol: 'Ya, Tandai!',
    });
    if (ya) semuaHadirJam.mutate(j);
  };

  const r = ringkasan(isian);
  const berubah = jumlahBerubahMapel(isian, server);
  const bisaSalin = jumlahBisaDisalin(isian, server);
  const beda = jumlahBedaHarian(isian, server);
  const harianKosong = harianBelumDiisi(server);
  const lampau = selisihHari(tanggal, hariIni);
  const daftarSesi = sesi.data?.data ?? [];
  const info = q.data?.data.sesi;

  useJagaPerubahan(acuan !== null && berubah > 0, 'Perubahan presensi mapel belum disimpan. Tinggalkan halaman ini?');

  const atur = async (ubah: Record<string, string | null>) => {
    if (acuan !== null && berubah > 0 && !(await dialog.konfirmasi({
      pesan: `${berubah} perubahan presensi mapel belum disimpan dan akan dibuang. Lanjutkan?`,
      tombol: 'Buang perubahan',
    }))) return;
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(ubah)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    setParams(p, { replace: true });
  };

  /** Default aman UX-WF-A10: salin status harian dulu (agar Sakit/Izin harian tidak tertimpa HADIR), lalu hadirkan sisanya. */
  const ikutiHarianDanHadirkanSisanya = () => {
    setIsian((prev) => tandaiSemuaHadir(salinDariHarian(prev, server)));
  };

  return (
    <>
      <h4 className="mb-3">Presensi Mapel</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Tanggal:
          <CFormInput size="sm" type="date" value={tanggal} max={hariIni}
            onChange={(e) => e.target.value && void atur({ tanggal: e.target.value, id_jadwal: null, id_pengampu: null, id_slot_jam: null })} style={{ width: 'auto' }} />
        </label>
        {acuan && <CButton size="sm" color="secondary" variant="outline" onClick={() => void atur({ id_jadwal: null, id_pengampu: null, id_slot_jam: null })}>Kembali ke Daftar Jam</CButton>}
      </div>
      {lampau < -7 && <CAlert color="warning">Anda mengubah presensi {-lampau} hari yang lalu.</CAlert>}

      {!acuan && (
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
                    <CTableHeaderCell style={{ width: 230 }} />
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {daftarSesi.map((s) => (
                    <CTableRow key={s.id_jadwal ?? `${s.id_pengampu}:${s.id_slot_jam}`}>
                      <CTableDataCell>{labelJam(s)}</CTableDataCell>
                      <CTableDataCell>
                        {s.nama_mapel}
                        {s.riwayat && <CBadge color="warning" className="ms-2" title="Jadwal jam ini sudah dipindah; presensi tanggal ini tetap tercatat">Riwayat</CBadge>}
                      </CTableDataCell>
                      <CTableDataCell>{s.nama_rombel}</CTableDataCell>
                      {semua && <CTableDataCell>{s.nama_guru}</CTableDataCell>}
                      <CTableDataCell>
                        <CBadge color={warnaTerisi(s.jumlah_terisi, s.jumlah_peserta)}>{s.jumlah_terisi} / {s.jumlah_peserta}</CBadge>
                      </CTableDataCell>
                      <CTableDataCell className="text-end">
                        <div className="d-flex justify-content-end gap-2">
                          <CButton size="sm" color="success" variant="outline" title="Tandai HADIR siswa yang belum diisi"
                            disabled={s.jumlah_peserta === 0 || s.jumlah_terisi >= s.jumlah_peserta || semuaHadirJam.isPending}
                            onClick={() => void tandaiSatuJam(s)}>
                            Semua Hadir
                          </CButton>
                          <CButton size="sm" color="primary" variant="outline" onClick={() => void atur(s.id_jadwal ? { id_jadwal: s.id_jadwal } : { id_pengampu: s.id_pengampu, id_slot_jam: s.id_slot_jam })}>
                            {s.jumlah_terisi > 0 ? 'Ubah' : 'Isi Presensi'}
                          </CButton>
                        </div>
                      </CTableDataCell>
                    </CTableRow>
                  ))}
                </CTableBody>
              </CTable>
            )}
        </PanelCard>
      )}

      {acuan && (
        <PanelCard
          judul={info ? `${info.nama_mapel} · ${info.nama_rombel} · ${labelJam(info)} · ${tanggal}` : 'Daftar siswa'}
          aksi={(
            <div className="d-flex flex-wrap gap-2">
              <CButton
                size="sm"
                color="success"
                disabled={r.belum === 0}
                title={r.belum === 0 ? 'Semua siswa sudah terisi' : 'Salin Sakit/Izin/Alpha dari absensi harian terlebih dulu, lalu tandai HADIR bagi siswa sisanya'}
                onClick={ikutiHarianDanHadirkanSisanya}
              >
                Ikuti Harian &amp; Hadirkan Sisanya
              </CButton>
              <CButton
                size="sm"
                color="primary"
                variant="outline"
                disabled={bisaSalin === 0}
                title={harianKosong ? 'Absensi harian tanggal ini belum diisi' : bisaSalin === 0 ? 'Tidak ada baris yang bisa disalin' : 'Salin hanya siswa yang sudah punya absensi harian'}
                onClick={() => setIsian(salinDariHarian(isian, server))}
              >
                Salin Harian Saja
              </CButton>
            </div>
          )}
        >
          {q.isLoading ? <CSpinner size="sm" /> : q.isError ? <p className="text-danger mb-0">{pesanGalat(q.error)}</p> : (
            <>
              {harianKosong && <p className="text-body-secondary small">Absensi harian tanggal ini belum diisi oleh wali kelas atau sekretaris, jadi belum ada yang bisa disalin.</p>}
              <CTable hover responsive small className="align-middle">
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell style={{ width: 50 }}>No</CTableHeaderCell>
                    <CTableHeaderCell>Nama</CTableHeaderCell>
                    <CTableHeaderCell style={{ width: 120 }}>Harian</CTableHeaderCell>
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
                          {b.status_harian ? <CBadge color={LABEL_STATUS[b.status_harian].warna}>{b.status_harian}</CBadge> : <span className="text-body-secondary">-</span>}
                        </CTableDataCell>
                        <CTableDataCell>
                          <CButtonGroup size="sm" role="group" aria-label={`Status ${b.nama_lengkap}`}>
                            {STATUS_KEHADIRAN_LIST.map((s) => (
                              <CButton
                                key={s}
                                color={LABEL_STATUS[s].warna}
                                variant={x.status === s ? undefined : 'outline'}
                                title={s}
                                style={{ minWidth: 36, minHeight: 34 }}
                                onClick={() => setIsian({ ...isian, [b.id_siswa]: { ...x, status: s } })}
                              >
                                {LABEL_STATUS[s].singkat}
                              </CButton>
                            ))}
                          </CButtonGroup>
                          {bedaDariHarian(b, isian) && <CBadge color="warning" className="ms-2">Berbeda dari harian</CBadge>}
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
                  {beda > 0 && <CBadge color="warning">Berbeda dari harian {beda}</CBadge>}
                </div>
                <CButton
                  color="primary"
                  disabled={simpan.isPending || lampau > 0 || berubah === 0}
                  title={berubah === 0 ? 'Belum ada perubahan presensi untuk disimpan' : undefined}
                  onClick={() => simpan.mutate()}
                >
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
