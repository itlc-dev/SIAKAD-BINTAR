import {
  CAlert, CBadge, CButton, CFormInput, CFormTextarea, CListGroup, CListGroupItem, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner, CTable,
} from '@coreui/react';
import { formatNamaTahunAjaran, labelSemester, namaSemester, validasiKodeTahunAjaran, type ApiFieldError } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import type { FieldDef, NilaiField, NilaiForm } from '../../../components/ui/FormBuilder';
import { InputSandi } from '../../../components/ui/InputSandi';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { FormModal } from '../../master/FormModal';
import { teks } from '../../master/util';
import {
  aktifkanSemester, aktifkanTahunAjaran, buatSemester, buatTahunAjaran, daftarSemester, daftarTahunAjaran,
  kesiapanNaikSemester, naikSemester, pratinjauAktifkanSemester, pratinjauAktifkanTahunAjaran, ubahSemester, ubahTahunAjaran,
} from '../api';
import { ModalImportTahunAjaran } from '../components/ModalImportTahunAjaran';
import { konfirmasiCocok, labelKonfirmasiSemester, ringkasanKenaikan, statusPeriodeSemester } from '../naik-semester';
import type { Semester, TahunAjaran } from '../../master/tipe';

const FIELD_TA: FieldDef[] = [
  { nama: 'kode', label: 'Kode (XXXX/XXXX)', wajib: true, maxLength: 9, placeholder: '2026/2027' },
  { nama: 'tgl_mulai', label: 'Tanggal Mulai', tipe: 'date', wajib: true },
  { nama: 'tgl_selesai', label: 'Tanggal Selesai', tipe: 'date', wajib: true },
  {
    nama: 'nama',
    label: 'Nama (otomatis)',
    dikunci: true,
    maxLength: 100,
    placeholder: 'Tahun Ajaran 2026/2027 (13 Juli 2026 - 19 Juni 2027)',
  },
];

const FIELD_SEMESTER: FieldDef[] = [
  { nama: 'semester_ke', label: 'Semester', tipe: 'select', wajib: true, pilihan: [{ nilai: '1', label: 'Semester Ganjil' }, { nilai: '2', label: 'Semester Genap' }] },
  { nama: 'tgl_mulai', label: 'Tanggal Mulai', tipe: 'date', wajib: true },
  { nama: 'tgl_selesai', label: 'Tanggal Selesai', tipe: 'date', wajib: true },
];

const urutan = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

function formatInputKodeTA(mentah: string, sebelumnya: string): string {
  const digit = mentah.replace(/\D/g, '').slice(0, 8);
  if (digit.length > 4) return `${digit.slice(0, 4)}/${digit.slice(4)}`;
  if (digit.length === 4) {
    if (mentah.endsWith('/')) return `${digit}/`;
    if (mentah.length > sebelumnya.length && !sebelumnya.endsWith('/')) return `${digit}/`;
  }
  return digit;
}

function rentangSalah(n: NilaiForm): ApiFieldError[] {
  const mulai = teks(n.tgl_mulai);
  const selesai = teks(n.tgl_selesai);
  return mulai && selesai && selesai < mulai ? [{ field: 'tgl_selesai', message: 'Tanggal selesai tidak boleh sebelum tanggal mulai' }] : [];
}

function periksaTA(n: NilaiForm): ApiFieldError[] {
  const galat = rentangSalah(n);
  const kode = teks(n.kode);
  if (kode) {
    const errKode = validasiKodeTahunAjaran(kode);
    if (errKode) galat.push({ field: 'kode', message: errKode });
  }
  return galat;
}

function efekTA(namaField: string, nilaiBaru: NilaiField, sekarang: NilaiForm): NilaiForm {
  const kodeLama = teks(sekarang.kode);
  const kode = namaField === 'kode' && typeof nilaiBaru === 'string' ? formatInputKodeTA(nilaiBaru, kodeLama) : kodeLama;
  const mulai = namaField === 'tgl_mulai' && typeof nilaiBaru === 'string' ? nilaiBaru : teks(sekarang.tgl_mulai);
  const selesai = namaField === 'tgl_selesai' && typeof nilaiBaru === 'string' ? nilaiBaru : teks(sekarang.tgl_selesai);
  const namaOtomatis = formatNamaTahunAjaran(kode, mulai, selesai);
  return namaField === 'kode' ? { kode, nama: namaOtomatis } : { nama: namaOtomatis };
}

type TargetAktivasi = { jenis: 'ta'; id: string; label: string } | { jenis: 'semester'; id: string; label: string };

/**
 * ADM-10 Tahun Ajaran & Semester (BUG-01, FITUR-01, UX-WF-A7).
 * Mendukung ganti TA/semester dua arah terkontrol (pratinjau blast radius + sandi + alasan),
 * edit TA/semester, import dari TA sebelumnya (dry_run + idempoten), dan panduan 7-tahap kesiapan TA baru.
 */
export function TahunAjaranPage() {
  const [formTA, setFormTA] = useState(false);
  const [editTA, setEditTA] = useState<TahunAjaran | null>(null);
  const [formSemester, setFormSemester] = useState<TahunAjaran | null>(null);
  const [editSem, setEditSem] = useState<{ sem: Semester; ta: TahunAjaran } | null>(null);
  const [importTarget, setImportTarget] = useState<TahunAjaran | null>(null);
  const [targetAktivasi, setTargetAktivasi] = useState<TargetAktivasi | null>(null);
  const [alasanGanti, setAlasanGanti] = useState('');
  const [sandiGanti, setSandiGanti] = useState('');
  const [galatGanti, setGalatGanti] = useState<string | null>(null);

  const [pengingat, setPengingat] = useState(false);
  const [dialogNaik, setDialogNaik] = useState(false);
  const [ketikanNama, setKetikanNama] = useState('');
  const [sandi, setSandi] = useState('');
  const [galatNaik, setGalatNaik] = useState<string | null>(null);
  const dialog = useDialog();
  const qc = useQueryClient();
  const kunci = host.jenjang ?? 'YAYASAN';

  const ta = useQuery({ queryKey: [kunci, 'tahun-ajaran'], queryFn: daftarTahunAjaran });
  const sem = useQuery({ queryKey: [kunci, 'semester'], queryFn: daftarSemester });
  const siapQ = useQuery({ queryKey: [kunci, 'semester', 'kesiapan-naik'], queryFn: kesiapanNaikSemester });

  const pratinjauQ = useQuery({
    queryKey: [kunci, 'aktivasi-pratinjau', targetAktivasi?.jenis, targetAktivasi?.id],
    queryFn: () => (targetAktivasi?.jenis === 'ta'
      ? pratinjauAktifkanTahunAjaran(targetAktivasi.id)
      : pratinjauAktifkanSemester(targetAktivasi!.id)),
    enabled: targetAktivasi !== null,
  });

  const muatUlangSemua = () => qc.invalidateQueries({ queryKey: [kunci] });

  const aktifkan = useMutation({
    mutationFn: async () => {
      if (!targetAktivasi) throw new Error('Target aktivasi tidak dipilih');
      const body = pratinjauQ.data?.data.butuh_konfirmasi
        ? { alasan: alasanGanti.trim(), kata_sandi: sandiGanti }
        : {};
      if (targetAktivasi.jenis === 'ta') return aktifkanTahunAjaran(targetAktivasi.id, body);
      return aktifkanSemester(targetAktivasi.id, body);
    },
    onSuccess: async (res) => {
      setTargetAktivasi(null);
      setAlasanGanti('');
      setSandiGanti('');
      setGalatGanti(null);
      await muatUlangSemua();
      setPengingat(true);
      dialog.sukses(res.message || 'Periode aktif berhasil diubah');
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const detail = err.errors?.map((e) => e.message).join('; ');
        setGalatGanti(detail || err.message);
      } else {
        setGalatGanti('Terjadi kesalahan pada server');
      }
    },
  });

  const naik = useMutation({
    mutationFn: () => {
      const target = siapQ.data?.data.semester_berikutnya;
      if (!target) throw new Error('Semester berikutnya belum tersedia');
      return naikSemester({ id_semester_tujuan: target.id, konfirmasi_nama: ketikanNama, kata_sandi: sandi });
    },
    onSuccess: async (res) => {
      setDialogNaik(false);
      setKetikanNama('');
      setSandi('');
      setGalatNaik(null);
      await muatUlangSemua();
      setPengingat(true);
      dialog.sukses(`${res.message}. ${ringkasanKenaikan(res.data.kenaikan)}.`);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const detail = err.errors?.map((e) => e.message).join('; ');
        setGalatNaik(detail || err.message);
      } else {
        setGalatNaik('Terjadi kesalahan pada server');
      }
    },
  });

  function bukaModalAktivasi(t: TargetAktivasi) {
    setAlasanGanti('');
    setSandiGanti('');
    setGalatGanti(null);
    setTargetAktivasi(t);
  }

  const daftarTA = [...(ta.data?.data ?? [])].sort((a, b) => urutan(a.tgl_mulai, b.tgl_mulai));
  const semuaSemester = sem.data?.data ?? [];
  const semAktif = semuaSemester.find((s) => s.is_active) ?? null;
  const siap = siapQ.data?.data ?? null;
  const labelTujuan = siap?.semester_berikutnya ? labelKonfirmasiSemester(siap.semester_berikutnya) : '';
  const galatMuat = ta.error ?? sem.error;
  const pratinjau = pratinjauQ.data?.data ?? null;

  // Semester terbaru non-lampau untuk tautan panduan kesiapan 7-tahap (UX-WF-A7).
  const semPersiapan = siap?.semester_berikutnya ?? semAktif ?? semuaSemester[0] ?? null;
  const qSem = semPersiapan ? `?id_semester=${semPersiapan.id}` : '';

  function bukaDialogNaik() {
    setKetikanNama('');
    setSandi('');
    setGalatNaik(null);
    setDialogNaik(true);
  }

  function periksaSemester(induk: TahunAjaran) {
    return (n: NilaiForm): ApiFieldError[] => {
      const galat = rentangSalah(n);
      const mulai = teks(n.tgl_mulai);
      const selesai = teks(n.tgl_selesai);
      if (mulai && (mulai < induk.tgl_mulai || mulai > induk.tgl_selesai)) galat.push({ field: 'tgl_mulai', message: 'Tanggal harus di dalam rentang tahun ajaran' });
      if (selesai && (selesai < induk.tgl_mulai || selesai > induk.tgl_selesai)) galat.push({ field: 'tgl_selesai', message: 'Tanggal harus di dalam rentang tahun ajaran' });
      return galat;
    };
  }

  const bolehSubmitNaik = labelTujuan !== '' && konfirmasiCocok(ketikanNama, labelTujuan) && sandi.length > 0 && !naik.isPending;
  const butuhKonfGanti = Boolean(pratinjau?.butuh_konfirmasi);
  const alasanValid = alasanGanti.trim().length >= 10 && alasanGanti.trim().length <= 500;
  const bolehSubmitGanti = !pratinjauQ.isLoading && !aktifkan.isPending && Boolean(pratinjau)
    && (!butuhKonfGanti || (alasanValid && sandiGanti.length > 0))
    && Boolean(pratinjau?.sem_target);

  return (
    <>
      <h4 className="mb-3">Tahun Ajaran & Semester</h4>
      {pengingat && (
        <CAlert color="info" dismissible onClose={() => setPengingat(false)}>
          Periode aktif diperbarui. Periksa kurikulum, rombel, dan jadwal pada semester aktif. <Link to="/admin/rombel">Ke halaman Rombel →</Link>
        </CAlert>
      )}

      {siap?.semester_aktif && (
        <PanelCard
          judul="Naik Semester Resmi (Satu Arah + Kenaikan Siswa)"
          aksi={
            siap.semester_berikutnya && (
              <CButton
                size="sm"
                color="warning"
                disabled={!siap.siap}
                title={!siap.siap ? siap.alasan_belum_siap.join('; ') : 'Pindahkan seluruh siswa serentak ke semester berikutnya'}
                onClick={bukaDialogNaik}
              >
                Naik ke {labelTujuan}
              </CButton>
            )
          }
        >
          <p className="small text-body-secondary mb-2">
            Semester aktif saat ini: <strong>{labelSemester(siap.semester_aktif)}</strong>
            {siap.semester_berikutnya ? (
              <> → berikutnya: <strong>{labelTujuan}</strong></>
            ) : (
              <> · <em>semester berikutnya belum dibuat</em></>
            )}
          </p>
          <CListGroup flush className="small">
            <CListGroupItem className="d-flex justify-content-between align-items-center px-0">
              <span>Semester berikutnya sudah dibuat</span>
              <CBadge color={siap.semester_berikutnya ? 'success' : 'danger'}>
                {siap.semester_berikutnya ? labelTujuan : 'Belum ada'}
              </CBadge>
            </CListGroupItem>
            <CListGroupItem className="d-flex justify-content-between align-items-center px-0">
              <span>Seluruh rapor siswa aktif disetujui Kepala Sekolah</span>
              <div className="d-flex align-items-center gap-2">
                {siap.rapor_belum_selesai > 0 && <Link to="/admin/rapor">Cek Rapor →</Link>}
                <CBadge color={siap.rapor_belum_selesai === 0 ? 'success' : 'danger'}>
                  {siap.rapor_disetujui}/{siap.siswa_aktif_berrombel} disetujui
                </CBadge>
              </div>
            </CListGroupItem>
            <CListGroupItem className="d-flex justify-content-between align-items-center px-0">
              <span>Kurikulum berlaku & interval predikat semester tujuan</span>
              <div className="d-flex gap-1">
                <Link to="/admin/kurikulum" className="text-decoration-none">
                  <CBadge color={siap.kurikulum_siap ? 'success' : 'warning'}>
                    Kurikulum {siap.kurikulum_siap ? 'siap' : 'belum diatur'}
                  </CBadge>
                </Link>
                <Link to={`/admin/predikat${qSem}`} className="text-decoration-none">
                  <CBadge color={siap.interval_predikat_siap ? 'success' : 'warning'}>
                    Interval {siap.interval_predikat_siap ? 'siap' : 'belum diatur'}
                  </CBadge>
                </Link>
              </div>
            </CListGroupItem>
            <CListGroupItem className="d-flex justify-content-between align-items-center px-0">
              <span>Rombel & jadwal semester tujuan (disalin otomatis untuk Ganjil → Genap)</span>
              <span className="text-body-secondary">{siap.rombel_tujuan} rombel · {siap.jadwal_tujuan} jadwal</span>
            </CListGroupItem>
          </CListGroup>
          {siap.alasan_belum_siap.length > 0 && (
            <CAlert color="warning" className="mt-2 mb-0 py-2 small">
              Belum dapat naik semester otomatis: {siap.alasan_belum_siap.join('; ')}. Bila perlu berpindah periode secara manual (tanpa memindahkan siswa), gunakan tombol <strong>Aktifkan</strong> pada tabel di bawah.
            </CAlert>
          )}
        </PanelCard>
      )}

      {semPersiapan && (
        <PanelCard judul={`Panduan Penyiapan 7-Tahap · ${labelSemester(semPersiapan)}`}>
          <div className="d-flex flex-wrap gap-2 small">
            <Link className="btn btn-sm btn-outline-primary" to="/admin/kurikulum">1. Kurikulum Berlaku</Link>
            <Link className="btn btn-sm btn-outline-primary" to={`/admin/predikat${qSem}`}>2. Rentang Predikat</Link>
            <Link className="btn btn-sm btn-outline-primary" to={`/admin/bobot-nilai${qSem}`}>3. Bobot Nilai & KKM</Link>
            <Link className="btn btn-sm btn-outline-primary" to={`/admin/jadwal/jam${qSem}`}>4. Jam Pelajaran</Link>
            <Link className="btn btn-sm btn-outline-primary" to={`/admin/rombel${qSem}`}>5. Rombel & Wali</Link>
            <Link className="btn btn-sm btn-outline-primary" to={`/admin/pengampu${qSem}`}>6. Pengampu Mapel</Link>
            <Link className="btn btn-sm btn-outline-primary" to={`/admin/jadwal${qSem}`}>7. Jadwal Pelajaran</Link>
          </div>
        </PanelCard>
      )}

      <PanelCard judul="Tahun Ajaran" aksi={<CButton size="sm" color="primary" onClick={() => setFormTA(true)}>+ Tambah Tahun Ajaran</CButton>}>
        {galatMuat ? (
          <div className="text-center py-4">
            <p>{galatMuat instanceof ApiError ? galatMuat.message : 'Terjadi kesalahan pada server'}</p>
            <CButton size="sm" color="primary" onClick={() => { void ta.refetch(); void sem.refetch(); }}>Coba Lagi</CButton>
          </div>
        ) : ta.isLoading || sem.isLoading ? (
          <CSpinner size="sm" />
        ) : daftarTA.length === 0 ? (
          <p className="text-center text-body-secondary py-4 mb-0">Tidak ada data yang ditampilkan</p>
        ) : (
          daftarTA.map((t) => {
            const semester = semuaSemester.filter((s) => s.id_tahun_ajaran === t.id).sort((a, b) => a.semester_ke - b.semester_ke);
            const taLampau = semAktif !== null && !t.is_active && t.tgl_selesai < semAktif.tgl_mulai;
            const rentang = `(${tanggalIndonesia(t.tgl_mulai)} - ${tanggalIndonesia(t.tgl_selesai)})`;
            const sudahAdaTanggal = t.nama.includes(rentang);
            return (
              <div key={t.id} className="mb-4">
                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                  <div>
                    <strong>{t.kode}</strong> · {t.nama}{' '}
                    {!sudahAdaTanggal && <span className="text-body-secondary">{rentang}</span>}{' '}
                    {t.is_active && <CBadge color="success">Aktif</CBadge>}
                    {taLampau && <CBadge color="secondary">Selesai · Terkunci</CBadge>}
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    {!t.is_active && (
                      <CButton
                        size="sm"
                        color="success"
                        variant="outline"
                        disabled={semester.length === 0 || aktifkan.isPending}
                        title={semester.length === 0 ? 'Buat minimal 1 semester terlebih dahulu sebelum mengaktifkan TA ini' : 'Aktifkan tahun ajaran ini'}
                        onClick={() => bukaModalAktivasi({ jenis: 'ta', id: t.id, label: t.kode })}
                      >
                        Aktifkan
                      </CButton>
                    )}
                    {!taLampau && daftarTA.length > 1 && (
                      <CButton size="sm" color="info" variant="outline" onClick={() => setImportTarget(t)}>
                        Import dari TA Lalu
                      </CButton>
                    )}
                    <CButton size="sm" color="secondary" variant="outline" onClick={() => setEditTA(t)}>Edit</CButton>
                    {semester.length < 2 && !taLampau && (
                      <CButton size="sm" color="primary" variant="outline" onClick={() => setFormSemester(t)}>+ Semester</CButton>
                    )}
                  </div>
                </div>
                <CTable small bordered className="table-aksen mb-0">
                  <thead>
                    <tr><th>Semester</th><th>Mulai</th><th>Selesai</th><th className="text-center">Status</th><th className="text-center">Aksi</th></tr>
                  </thead>
                  <tbody>
                    {semester.length === 0 ? (
                      <tr><td colSpan={5} className="text-center text-body-secondary">Belum ada semester. Klik <strong>+ Semester</strong> atau <strong>Import dari TA Lalu</strong>.</td></tr>
                    ) : (
                      semester.map((s: Semester) => {
                        const st = statusPeriodeSemester(s, semAktif);
                        return (
                          <tr key={s.id}>
                            <td>{s.nama || namaSemester(s.semester_ke)}</td>
                            <td>{tanggalIndonesia(s.tgl_mulai)}</td>
                            <td>{tanggalIndonesia(s.tgl_selesai)}</td>
                            <td className="text-center">
                              {st === 'AKTIF' && <CBadge color="success">Aktif</CBadge>}
                              {st === 'LAMPAU' && <CBadge color="secondary">Selesai · Terkunci</CBadge>}
                              {st === 'MENDATANG' && <CBadge color="info">Mendatang</CBadge>}
                              {st === 'NONAKTIF' && <CBadge color="secondary">Nonaktif</CBadge>}
                            </td>
                            <td className="text-center">
                              <div className="d-inline-flex gap-1">
                                {!s.is_active && (
                                  <CButton
                                    size="sm"
                                    color="success"
                                    variant="outline"
                                    disabled={aktifkan.isPending}
                                    onClick={() => bukaModalAktivasi({ jenis: 'semester', id: s.id, label: labelSemester(s) })}
                                  >
                                    Aktifkan
                                  </CButton>
                                )}
                                <CButton size="sm" color="secondary" variant="outline" onClick={() => setEditSem({ sem: s, ta: t })}>
                                  Edit
                                </CButton>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </CTable>
              </div>
            );
          })
        )}
      </PanelCard>

      {/* Modal Konfirmasi Ganti TA / Semester Dua Arah Terkontrol (BUG-01 / AUD-02) */}
      <CModal visible={targetAktivasi !== null} onClose={() => !aktifkan.isPending && setTargetAktivasi(null)} alignment="center">
        <CModalHeader>
          <CModalTitle>Konfirmasi Aktivasi · {targetAktivasi?.label}</CModalTitle>
        </CModalHeader>
        <CModalBody>
          {pratinjauQ.isLoading ? (
            <div className="text-center py-3"><CSpinner size="sm" /> Memuat pratinjau dampak…</div>
          ) : pratinjauQ.isError ? (
            <CAlert color="danger" className="small">{pratinjauQ.error instanceof ApiError ? pratinjauQ.error.message : 'Gagal memuat pratinjau'}</CAlert>
          ) : pratinjau ? (
            <>
              <CAlert color={pratinjau.arah === 'MUNDUR' ? 'warning' : 'info'} className="small">
                <div className="fw-semibold mb-1">
                  Arah perpindahan: <CBadge color={pratinjau.arah === 'MUNDUR' ? 'warning' : 'primary'}>{pratinjau.arah}</CBadge>
                </div>
                <ul className="mb-0 ps-3">
                  {pratinjau.sem_aktif && (
                    <li>Periode aktif saat ini: <strong>{pratinjau.sem_aktif.kode_tahun_ajaran} · {pratinjau.sem_aktif.nama}</strong></li>
                  )}
                  <li>
                    Periode tujuan: <strong>{pratinjau.sem_target ? `${pratinjau.sem_target.kode_tahun_ajaran} · ${pratinjau.sem_target.nama}` : 'Belum ada semester'}</strong>
                  </li>
                  {pratinjau.rapor_belum_disetujui > 0 && (
                    <li><strong>{pratinjau.rapor_belum_disetujui}</strong> dari {pratinjau.siswa_aktif_di_sem_lama} siswa di semester lama rapornya belum disetujui.</li>
                  )}
                  <li>Siswa ditempatkan di semester tujuan: <strong>{pratinjau.siswa_di_sem_target}</strong> siswa.</li>
                  {pratinjau.periode_ujian_akan_nonaktif > 0 && (
                    <li><strong>{pratinjau.periode_ujian_akan_nonaktif}</strong> periode ujian aktif pada semester lama akan otomatis dinonaktifkan.</li>
                  )}
                  <li>Kurikulum berlaku TA tujuan: <strong>{pratinjau.kurikulum_target_siap ? 'Siap' : 'Belum diatur'}</strong>.</li>
                </ul>
              </CAlert>
              {galatGanti && <CAlert color="danger" className="small py-2">{galatGanti}</CAlert>}
              {butuhKonfGanti && (
                <>
                  <div className="mb-3">
                    <label className="form-label small" htmlFor="alasan-ganti-ta">
                      Alasan pergantian periode (wajib 10–500 karakter, dicatat di Audit Log)
                    </label>
                    <CFormTextarea
                      id="alasan-ganti-ta"
                      rows={2}
                      value={alasanGanti}
                      onChange={(e) => setAlasanGanti(e.target.value)}
                      placeholder="Contoh: Beralih ke TA 2027/2028 untuk memulai kegiatan belajar semester Ganjil"
                      disabled={aktifkan.isPending}
                      maxLength={500}
                    />
                    <div className="form-text small">{alasanGanti.trim().length}/500 karakter (min. 10)</div>
                  </div>
                  <div>
                    <label className="form-label small" htmlFor="sandi-ganti-ta">Kata sandi akun Anda</label>
                    <InputSandi
                      id="sandi-ganti-ta"
                      value={sandiGanti}
                      onChange={setSandiGanti}
                      placeholder="Masukkan kata sandi saat ini"
                      autoComplete="current-password"
                      disabled={aktifkan.isPending}
                    />
                  </div>
                </>
              )}
            </>
          ) : null}
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" disabled={aktifkan.isPending} onClick={() => setTargetAktivasi(null)}>Batal</CButton>
          <CButton color="success" disabled={!bolehSubmitGanti} onClick={() => aktifkan.mutate()}>
            {aktifkan.isPending ? 'Memproses…' : 'Ya, Aktifkan'}
          </CButton>
        </CModalFooter>
      </CModal>

      <CModal visible={dialogNaik} onClose={() => !naik.isPending && setDialogNaik(false)} alignment="center">
        <CModalHeader><CModalTitle>Konfirmasi Naik Semester · {labelTujuan}</CModalTitle></CModalHeader>
        <CModalBody>
          <CAlert color="warning" className="small">
            <strong>Tindakan satu arah dan tidak dapat dimundurkan oleh admin:</strong>
            <ul className="mb-0 mt-1 ps-3">
              <li>Seluruh <strong>{siap?.siswa_aktif_berrombel ?? 0}</strong> siswa aktif akan dipindahkan serentak ke semester berikutnya (atau diluluskan sesuai keputusan rapor).</li>
              <li>Seluruh data semester <strong>{siap?.semester_aktif ? labelSemester(siap.semester_aktif) : '-'}</strong> (nilai, absensi, jadwal, rombel, rapor) akan otomatis <strong>terkunci baca saja</strong>.</li>
            </ul>
          </CAlert>
          {galatNaik && <CAlert color="danger" className="small py-2">{galatNaik}</CAlert>}
          <div className="mb-3">
            <label className="form-label small" htmlFor="konfirmasi-nama-sem">
              Ketik persis <code>{labelTujuan}</code> untuk melanjutkan
            </label>
            <CFormInput
              id="konfirmasi-nama-sem"
              value={ketikanNama}
              onChange={(e) => setKetikanNama(e.target.value)}
              placeholder={labelTujuan}
              disabled={naik.isPending}
              autoComplete="off"
            />
          </div>
          <div>
            <label className="form-label small" htmlFor="konfirmasi-sandi-sem">Kata sandi akun Anda</label>
            <InputSandi
              id="konfirmasi-sandi-sem"
              value={sandi}
              onChange={setSandi}
              placeholder="Masukkan kata sandi saat ini"
              autoComplete="current-password"
              disabled={naik.isPending}
            />
          </div>
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" disabled={naik.isPending} onClick={() => setDialogNaik(false)}>Batal</CButton>
          <CButton color="warning" disabled={!bolehSubmitNaik} onClick={() => naik.mutate()}>
            {naik.isPending ? 'Memproses...' : `Ya, Naik ke ${labelTujuan}`}
          </CButton>
        </CModalFooter>
      </CModal>

      <ModalImportTahunAjaran
        visible={importTarget !== null}
        taTujuan={importTarget}
        semuaTA={daftarTA}
        semuaSemester={semuaSemester}
        onClose={() => setImportTarget(null)}
        onSelesai={() => { void muatUlangSemua(); }}
      />

      {formTA && (
        <FormModal
          judul="Tambah Tahun Ajaran"
          fields={FIELD_TA}
          awal={{ kode: '', tgl_mulai: '', tgl_selesai: '', nama: '' }}
          efek={efekTA}
          periksa={periksaTA}
          simpan={async (n) => {
            const kode = teks(n.kode);
            const tgl_mulai = teks(n.tgl_mulai);
            const tgl_selesai = teks(n.tgl_selesai);
            const res = await buatTahunAjaran({
              kode,
              nama: formatNamaTahunAjaran(kode, tgl_mulai, tgl_selesai),
              tgl_mulai,
              tgl_selesai,
            });
            // Tawarkan langsung wizard Import dari TA sebelumnya jika sudah ada TA lain (FITUR-01).
            if (daftarTA.length > 0 && res.data) {
              setTimeout(() => setImportTarget(res.data), 250);
            }
            return res;
          }}
          onSukses={muatUlangSemua}
          onTutup={() => setFormTA(false)}
          catatan='Kode harus berformat XXXX/XXXX (mis. 2026/2027). Setelah disimpan, Anda dapat langsung mengimpor struktur dari tahun ajaran sebelumnya.'
        />
      )}

      {editTA && (
        <FormModal
          key={`edit-ta-${editTA.id}`}
          judul={`Edit Tahun Ajaran · ${editTA.kode}`}
          fields={[
            { nama: 'nama', label: 'Nama Tahun Ajaran', wajib: true, maxLength: 100 },
            { nama: 'tgl_mulai', label: 'Tanggal Mulai', tipe: 'date', wajib: true, dikunci: editTA.is_active || (semAktif !== null && editTA.tgl_mulai <= semAktif.tgl_mulai) },
            { nama: 'tgl_selesai', label: 'Tanggal Selesai', tipe: 'date', wajib: true, dikunci: editTA.is_active || (semAktif !== null && editTA.tgl_mulai <= semAktif.tgl_mulai) },
          ]}
          awal={{ nama: editTA.nama, tgl_mulai: editTA.tgl_mulai, tgl_selesai: editTA.tgl_selesai }}
          periksa={rentangSalah}
          simpan={(n) => {
            const bolehTanggal = !editTA.is_active && !(semAktif !== null && editTA.tgl_mulai <= semAktif.tgl_mulai);
            return ubahTahunAjaran(editTA.id, {
              nama: teks(n.nama),
              ...(bolehTanggal ? { tgl_mulai: teks(n.tgl_mulai), tgl_selesai: teks(n.tgl_selesai) } : {}),
            });
          }}
          onSukses={muatUlangSemua}
          onTutup={() => setEditTA(null)}
          catatan="Nama selalu dapat diubah. Rentang tanggal hanya dapat diubah untuk tahun ajaran mendatang tanpa data transaksional."
        />
      )}

      {formSemester && (
        <FormModal
          key={formSemester.id}
          judul={`Tambah Semester · ${formSemester.kode}`}
          fields={FIELD_SEMESTER}
          awal={{ semester_ke: '', tgl_mulai: '', tgl_selesai: '' }}
          periksa={periksaSemester(formSemester)}
          simpan={(n) =>
            buatSemester({
              id_tahun_ajaran: formSemester.id,
              semester_ke: Number(n.semester_ke) === 2 ? 2 : 1,
              tgl_mulai: teks(n.tgl_mulai),
              tgl_selesai: teks(n.tgl_selesai),
            })
          }
          onSukses={muatUlangSemua}
          onTutup={() => setFormSemester(null)}
          catatan={`Tanggal harus di antara ${tanggalIndonesia(formSemester.tgl_mulai)} dan ${tanggalIndonesia(formSemester.tgl_selesai)}.`}
        />
      )}

      {editSem && (
        <FormModal
          key={`edit-sem-${editSem.sem.id}`}
          judul={`Edit Semester · ${labelSemester(editSem.sem)}`}
          fields={[
            { nama: 'nama', label: 'Nama Semester', wajib: true, maxLength: 50 },
            { nama: 'tgl_mulai', label: 'Tanggal Mulai', tipe: 'date', wajib: true, dikunci: editSem.sem.is_active || (semAktif !== null && editSem.sem.tgl_mulai <= semAktif.tgl_mulai) },
            { nama: 'tgl_selesai', label: 'Tanggal Selesai', tipe: 'date', wajib: true, dikunci: editSem.sem.is_active || (semAktif !== null && editSem.sem.tgl_mulai <= semAktif.tgl_mulai) },
          ]}
          awal={{ nama: editSem.sem.nama, tgl_mulai: editSem.sem.tgl_mulai, tgl_selesai: editSem.sem.tgl_selesai }}
          periksa={periksaSemester(editSem.ta)}
          simpan={(n) => {
            const bolehTanggal = !editSem.sem.is_active && !(semAktif !== null && editSem.sem.tgl_mulai <= semAktif.tgl_mulai);
            return ubahSemester(editSem.sem.id, {
              nama: teks(n.nama),
              ...(bolehTanggal ? { tgl_mulai: teks(n.tgl_mulai), tgl_selesai: teks(n.tgl_selesai) } : {}),
            });
          }}
          onSukses={muatUlangSemua}
          onTutup={() => setEditSem(null)}
          catatan="Nama semester selalu dapat diubah. Tanggal hanya dapat diubah untuk semester mendatang tanpa data ujian, absensi, atau rapor."
        />
      )}
    </>
  );
}
