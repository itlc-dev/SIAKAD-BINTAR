import {
  CAlert, CBadge, CButton, CButtonGroup, CFormInput, CFormSelect, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { STATUS_KEHADIRAN_LIST } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { useJagaPerubahan } from '../../../hooks/useJagaPerubahan';
import { ApiError } from '../../../lib/api-client';
import { daftarSlot } from '../../jadwal/api';
import { sekarangWib } from '../../jadwal/grid';
import {
  alasanHariLibur, bolehBukti, dariServer, jumlahBerubah, keBody, LABEL_STATUS, labelJam, periksaBerkasBukti, ringkasan, selisihHari,
  tandaiSemuaHadir, type PetaIsian,
} from '../absensi';
import { absensiHarian, konflikAbsensi, lihatBukti, simpanAbsensi, unggahBukti } from '../api';
import { usePilihanRombel } from '../pilihan-rombel';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-25 Input Absensi Harian (buku harian kelas, KEP-25). Tulis: wali kelas atau akun sekretaris kelas rombel itu (dan AJ).
 * Tanggal default hari ini, tidak boleh masa depan. Baris yang belum disentuh tidak dikirim (belum diisi ≠ hadir).
 * Bukti surat sakit/izin (`POST` dan `GET /absensi/:id/bukti`): hanya wali kelas dan AJ, untuk catatan SAKIT/IZIN yang sudah
 * tersimpan; unggahan baru menggantikan yang lama. Berkas disimpan di disk VPS 2 (USL-018). Sekretaris tidak melihat kolom Bukti.
 * Panel "Perlu Ditinjau" (wali kelas dan AJ): siswa yang presensi mapelnya (ADM-54) berbeda dengan absensi harian tanggal itu.
 * Tidak ada yang diubah otomatis: wali kelas yang memutuskan apakah absensi harian perlu diubah.
 */
export function AbsensiHarianPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const hariIni = sekarangWib().tanggal;
  const [params, setParams] = useSearchParams();
  const pilihan = usePilihanRombel(['ADMIN_JENJANG']);
  const idRombel = params.get('id_rombel') || pilihan.daftar[0]?.id || '';
  const tanggal = params.get('tanggal') || hariIni;
  const [isian, setIsian] = useState<PetaIsian>({});
  const pilihBerkas = useRef<HTMLInputElement>(null);
  const [targetBukti, setTargetBukti] = useState<string | null>(null);
  // Akun sekretaris hanya mengisi status dan keterangan: tanpa bukti (data pribadi siswa lain) dan tanpa panel konflik.
  const sekretaris = pilihan.daftar.find((x) => x.id === idRombel)?.peran === 'SEKRETARIS_KELAS';

  const q = useQuery({
    queryKey: [jenjang, 'absensi', 'harian', idRombel, tanggal],
    queryFn: () => absensiHarian(idRombel, tanggal),
    enabled: idRombel !== '',
    retry: false,
  });
  const konflik = useQuery({
    queryKey: [jenjang, 'absensi', 'konflik', idRombel, tanggal],
    queryFn: () => konflikAbsensi(idRombel, tanggal),
    enabled: idRombel !== '' && !sekretaris && !pilihan.memuat,
    retry: false,
  });
  const slotQ = useQuery({
    queryKey: [jenjang, 'jadwal', 'slot'],
    queryFn: () => daftarSlot(),
    enabled: !sekretaris && !pilihan.memuat,
    retry: false,
  });
  const alasanLibur = alasanHariLibur(tanggal, slotQ.isSuccess ? slotQ.data.data : undefined);
  const server = useMemo(() => q.data?.data.baris ?? [], [q.data]);
  useEffect(() => setIsian(dariServer(server)), [server]);

  const simpan = useMutation({
    mutationFn: () => simpanAbsensi(idRombel, tanggal, keBody(isian)),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'absensi'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const unggah = useMutation({
    mutationFn: ({ id, berkas }: { id: string; berkas: File }) => unggahBukti(id, berkas),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'absensi', 'harian'] });
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const lihat = useMutation({ mutationFn: (id: string) => lihatBukti(id), onError: (e) => dialog.gagal(pesanGalat(e)) });
  const saatBerkasDipilih = (berkas: File | undefined) => {
    const id = targetBukti;
    setTargetBukti(null);
    if (pilihBerkas.current) pilihBerkas.current.value = '';
    if (!berkas || !id) return;
    const galat = periksaBerkasBukti(berkas);
    if (galat) dialog.gagal(galat);
    else unggah.mutate({ id, berkas });
  };

  const r = ringkasan(isian);
  const berubah = jumlahBerubah(isian, server);
  const lampau = selisihHari(tanggal, hariIni);
  const daftarKonflik = konflik.data?.data ?? [];

  useJagaPerubahan(berubah > 0, 'Perubahan absensi harian belum disimpan. Tinggalkan halaman ini?');

  const atur = async (kunci: 'id_rombel' | 'tanggal', nilai: string) => {
    if (berubah > 0 && !(await dialog.konfirmasi({
      pesan: `${berubah} perubahan absensi belum disimpan dan akan dibuang. Lanjutkan?`,
      tombol: 'Buang perubahan',
    }))) return;
    const p = new URLSearchParams(params);
    p.set(kunci, nilai);
    setParams(p, { replace: true });
  };

  const terapkanKonflikKeDraf = (idSiswa: string, status: (typeof STATUS_KEHADIRAN_LIST)[number], alasan?: string | null) => {
    setIsian((prev) => {
      const lama = prev[idSiswa] ?? { status: null, keterangan: '' };
      return {
        ...prev,
        [idSiswa]: {
          status,
          keterangan: alasan?.trim() ? alasan.trim() : lama.keterangan,
        },
      };
    });
    dialog.sukses('Status diterapkan ke draf absensi harian. Klik Simpan untuk menyimpannya.');
  };

  return (
    <>
      <h4 className="mb-3">Absensi Harian</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Rombel:
          <CFormSelect size="sm" value={idRombel} onChange={(e) => void atur('id_rombel', e.target.value)} style={{ width: 'auto' }}>
            {pilihan.daftar.length === 0 && <option value="">Tidak ada rombel</option>}
            {pilihan.daftar.map((x) => <option key={x.id} value={x.id}>{x.nama_rombel}</option>)}
          </CFormSelect>
        </label>
        <label className="d-flex align-items-center gap-2">
          Tanggal:
          <CFormInput size="sm" type="date" value={tanggal} max={hariIni} onChange={(e) => e.target.value && void atur('tanggal', e.target.value)} style={{ width: 'auto' }} />
        </label>
      </div>
      {pilihan.galat && <CAlert color="danger">{pesanGalat(pilihan.galat)}</CAlert>}
      {!pilihan.memuat && pilihan.daftar.length === 0 && !pilihan.galat && (
        <CAlert color="info">Anda bukan wali kelas atau sekretaris rombel mana pun pada semester aktif. Absensi harian diisi oleh wali kelas atau sekretaris kelas.</CAlert>
      )}
      {lampau < -7 && <CAlert color="warning">Anda mengubah absensi {-lampau} hari yang lalu.</CAlert>}
      {alasanLibur && <CAlert color="warning">{alasanLibur}</CAlert>}
      {!sekretaris && daftarKonflik.length > 0 && (
        <CAlert color="warning" className="py-2 small d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span>
            <strong>{daftarKonflik.length} siswa</strong> memiliki presensi mapel yang berbeda dari absensi harian pada tanggal ini.
          </span>
          <a href="#panel-perlu-ditinjau" className="btn btn-sm btn-outline-dark">Tinjau Perbedaan ↓</a>
        </CAlert>
      )}

      {idRombel && (
        <PanelCard
          judul={q.data ? `${q.data.data.nama_rombel} · ${tanggal}` : 'Daftar siswa'}
          aksi={<CButton size="sm" color="success" variant="outline" disabled={r.belum === 0 || alasanLibur !== null} onClick={() => setIsian(tandaiSemuaHadir(isian))}>Tandai semua hadir</CButton>}
        >
          {q.isLoading ? <CSpinner size="sm" /> : q.isError ? <p className="text-danger mb-0">{pesanGalat(q.error)}</p> : (
            <>
              <CTable hover responsive small className="align-middle">
                <CTableHead>
                  <CTableRow>
                    <CTableHeaderCell style={{ width: 50 }}>No</CTableHeaderCell>
                    <CTableHeaderCell>Nama</CTableHeaderCell>
                    <CTableHeaderCell>Status</CTableHeaderCell>
                    <CTableHeaderCell>Keterangan</CTableHeaderCell>
                    {!sekretaris && <CTableHeaderCell style={{ width: 150 }}>Bukti</CTableHeaderCell>}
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
                        </CTableDataCell>
                        <CTableDataCell>
                          <CFormInput size="sm" maxLength={255} value={x.keterangan} placeholder={x.status === 'SAKIT' || x.status === 'IZIN' ? 'Disarankan diisi' : ''}
                            onChange={(e) => setIsian({ ...isian, [b.id_siswa]: { ...x, keterangan: e.target.value } })} />
                        </CTableDataCell>
                        {!sekretaris && <CTableDataCell>
                          {bolehBukti(b, isian) && b.id ? (
                            <div className="d-flex gap-1">
                              <CButton size="sm" color="secondary" variant="outline" disabled={unggah.isPending}
                                onClick={() => { setTargetBukti(b.id); pilihBerkas.current?.click(); }}>
                                {b.ada_bukti ? 'Ganti' : 'Unggah'}
                              </CButton>
                              {b.ada_bukti && <CButton size="sm" color="info" variant="outline" disabled={lihat.isPending} onClick={() => lihat.mutate(b.id as string)}>Lihat</CButton>}
                            </div>
                          ) : (x.status === 'SAKIT' || x.status === 'IZIN') ? (
                            <span className="small text-body-secondary">Simpan dulu untuk unggah bukti</span>
                          ) : b.ada_bukti ? <CBadge color="info">Ada bukti</CBadge> : null}
                        </CTableDataCell>}
                      </CTableRow>
                    );
                  })}
                </CTableBody>
              </CTable>
              <input ref={pilihBerkas} type="file" hidden accept="application/pdf,image/jpeg,image/png" onChange={(e) => saatBerkasDipilih(e.target.files?.[0])} />
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div className="d-flex gap-2 flex-wrap">
                  {STATUS_KEHADIRAN_LIST.map((s) => <CBadge key={s} color={LABEL_STATUS[s].warna}>{s} {r[s]}</CBadge>)}
                  <CBadge color="secondary">Belum diisi {r.belum}</CBadge>
                </div>
                <CButton
                  color="primary"
                  disabled={simpan.isPending || lampau > 0 || alasanLibur !== null || berubah === 0}
                  title={berubah === 0 ? 'Belum ada perubahan absensi untuk disimpan' : alasanLibur ?? undefined}
                  onClick={() => simpan.mutate()}
                >
                  Simpan{berubah > 0 ? ` (${berubah} berubah)` : ''}
                </CButton>
              </div>
            </>
          )}
        </PanelCard>
      )}

      {idRombel && !sekretaris && (
        <div id="panel-perlu-ditinjau">
          <PanelCard judul="Perlu Ditinjau">
            <p className="text-body-secondary small">
              Siswa yang presensi mapelnya berbeda dengan absensi harian pada tanggal ini. Klik <strong>Terapkan ke Harian</strong> untuk menyalin ke draf di atas, lalu klik Simpan.
            </p>
            {konflik.isLoading ? <CSpinner size="sm" /> : konflik.isError ? <p className="text-danger mb-0">{pesanGalat(konflik.error)}</p>
              : daftarKonflik.length === 0 ? <p className="text-body-secondary mb-0">Tidak ada data yang ditampilkan</p> : (
                <CTable hover responsive small className="align-middle mb-0">
                  <CTableHead>
                    <CTableRow>
                      <CTableHeaderCell style={{ width: 50 }}>No</CTableHeaderCell>
                      <CTableHeaderCell>Nama</CTableHeaderCell>
                      <CTableHeaderCell>Absensi Harian</CTableHeaderCell>
                      <CTableHeaderCell>Presensi Mapel</CTableHeaderCell>
                    </CTableRow>
                  </CTableHead>
                  <CTableBody>
                    {daftarKonflik.map((k, i) => (
                      <CTableRow key={k.id_siswa}>
                        <CTableDataCell>{k.nomor_urut ?? i + 1}</CTableDataCell>
                        <CTableDataCell>{k.nama_lengkap}</CTableDataCell>
                        <CTableDataCell>
                          <CBadge color={LABEL_STATUS[k.status_harian].warna}>{k.status_harian}</CBadge>
                          {k.keterangan_harian && <div className="small text-body-secondary">{k.keterangan_harian}</div>}
                        </CTableDataCell>
                        <CTableDataCell>
                          {k.mapel.map((m) => (
                            <div key={m.id_absensi_mapel} className="small d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                              <span>
                                <CBadge color={LABEL_STATUS[m.status_kehadiran].warna} className="me-1">{m.status_kehadiran}</CBadge>
                                {labelJam(m)} {m.nama_mapel} · {m.nama_guru}
                                {m.alasan && <span className="text-body-secondary">: {m.alasan}</span>}
                              </span>
                              <CButton
                                size="sm"
                                color="primary"
                                variant="outline"
                                className="py-0 px-2"
                                onClick={() => terapkanKonflikKeDraf(k.id_siswa, m.status_kehadiran, m.alasan)}
                              >
                                Terapkan ke Harian
                              </CButton>
                            </div>
                          ))}
                        </CTableDataCell>
                      </CTableRow>
                    ))}
                  </CTableBody>
                </CTable>
              )}
          </PanelCard>
        </div>
      )}
    </>
  );
}
