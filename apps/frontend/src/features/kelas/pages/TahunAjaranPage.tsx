import {
  CAlert, CBadge, CButton, CFormInput, CListGroup, CListGroupItem, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner, CTable,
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
  aktifkanSemester, aktifkanTahunAjaran, buatSemester, buatTahunAjaran, daftarSemester, daftarTahunAjaran, kesiapanNaikSemester, naikSemester,
} from '../api';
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

/** Menyaring input kode tahun ajaran ke pola `XXXX/XXXX` (hanya digit & garis miring, tidak mengganggu Backspace). */
function formatInputKodeTA(mentah: string, sebelumnya: string): string {
  const digit = mentah.replace(/\D/g, '').slice(0, 8);
  if (digit.length > 4) return `${digit.slice(0, 4)}/${digit.slice(4)}`;
  if (digit.length === 4) {
    if (mentah.endsWith('/')) return `${digit}/`;
    // Saat mengetik digit ke-4 secara maju, tambahkan `/` otomatis; saat menghapus dari `2026/`, biarkan `2026`.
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

/**
 * ADM-10. Kontrak: GET, POST, aktivasi awal (ketika belum ada semester aktif), dan Naik Semester satu arah (`POST /semester/naik`,
 * K-14 / BUG-053 / BUG-112 / BUG-114 / PRM-16). Semester lampau otomatis terkunci baca saja.
 */
export function TahunAjaranPage() {
  const [formTA, setFormTA] = useState(false);
  const [formSemester, setFormSemester] = useState<TahunAjaran | null>(null);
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

  // Hampir semua layar memakai semester aktif sebagai default: setelah aktivasi/naik semester, semua query jenjang ini dimuat ulang.
  const muatUlangSemua = () => qc.invalidateQueries({ queryKey: [kunci] });

  const aktifkan = useMutation({
    mutationFn: async (p: { jenis: 'ta' | 'semester'; id: string }) => {
      await (p.jenis === 'ta' ? aktifkanTahunAjaran(p.id) : aktifkanSemester(p.id));
    },
    onSuccess: async () => {
      await muatUlangSemua();
      setPengingat(true);
      dialog.sukses('Berhasil diaktifkan');
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server'),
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

  async function konfirmasiAktifkan(jenis: 'ta' | 'semester', id: string) {
    const pesan =
      jenis === 'semester'
        ? 'Semester ini akan dijadikan semester aktif awal. Setelah aktif, perpindahan semester selanjutnya hanya bisa naik satu arah.'
        : 'Tahun ajaran ini beserta semester Ganjilnya akan diaktifkan sebagai periode awal.';
    if (await dialog.konfirmasi({ pesan, tombol: 'Ya, Aktifkan!' })) aktifkan.mutate({ jenis, id });
  }

  const daftarTA = [...(ta.data?.data ?? [])].sort((a, b) => urutan(a.tgl_mulai, b.tgl_mulai));
  const semuaSemester = sem.data?.data ?? [];
  const semAktif = semuaSemester.find((s) => s.is_active) ?? null;
  const siap = siapQ.data?.data ?? null;
  const labelTujuan = siap?.semester_berikutnya ? labelKonfirmasiSemester(siap.semester_berikutnya) : '';
  const galatMuat = ta.error ?? sem.error;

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

  return (
    <>
      <h4 className="mb-3">Tahun Ajaran & Semester</h4>
      {pengingat && (
        <CAlert color="info" dismissible onClose={() => setPengingat(false)}>
          Periksa rombel dan jadwal pada semester aktif. <Link to="/admin/rombel">Ke halaman Rombel</Link>
        </CAlert>
      )}

      {siap?.semester_aktif && (
        <PanelCard
          judul="Naik Semester (Satu Arah)"
          aksi={
            siap.semester_berikutnya && (
              <CButton size="sm" color="warning" disabled={!siap.siap} onClick={bukaDialogNaik}>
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
              <CBadge color={siap.rapor_belum_selesai === 0 ? 'success' : 'danger'}>
                {siap.rapor_disetujui}/{siap.siswa_aktif_berrombel} disetujui
              </CBadge>
            </CListGroupItem>
            <CListGroupItem className="d-flex justify-content-between align-items-center px-0">
              <span>Kurikulum berlaku & interval predikat semester tujuan</span>
              <div className="d-flex gap-1">
                <CBadge color={siap.kurikulum_siap ? 'success' : 'warning'}>
                  Kurikulum {siap.kurikulum_siap ? 'siap' : 'belum diatur'}
                </CBadge>
                <CBadge color={siap.interval_predikat_siap ? 'success' : 'warning'}>
                  Interval {siap.interval_predikat_siap ? 'siap' : 'belum diatur'}
                </CBadge>
              </div>
            </CListGroupItem>
            <CListGroupItem className="d-flex justify-content-between align-items-center px-0">
              <span>Rombel & jadwal semester tujuan (disalin otomatis untuk Ganjil → Genap)</span>
              <span className="text-body-secondary">{siap.rombel_tujuan} rombel · {siap.jadwal_tujuan} jadwal</span>
            </CListGroupItem>
          </CListGroup>
          {siap.alasan_belum_siap.length > 0 && (
            <CAlert color="warning" className="mt-2 mb-0 py-2 small">
              Belum dapat naik semester: {siap.alasan_belum_siap.join('; ')}.
            </CAlert>
          )}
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
                  <div className="d-flex gap-2">
                    {!t.is_active && !semAktif && (
                      <CButton size="sm" color="success" variant="outline" disabled={aktifkan.isPending} onClick={() => void konfirmasiAktifkan('ta', t.id)}>Aktifkan</CButton>
                    )}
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
                      <tr><td colSpan={5} className="text-center text-body-secondary">Belum ada semester</td></tr>
                    ) : (
                      semester.map((s: Semester) => {
                        const st = statusPeriodeSemester(s, semAktif);
                        return (
                          <tr key={s.id}>
                            <td>{namaSemester(s.semester_ke)}</td>
                            <td>{tanggalIndonesia(s.tgl_mulai)}</td>
                            <td>{tanggalIndonesia(s.tgl_selesai)}</td>
                            <td className="text-center">
                              {st === 'AKTIF' && <CBadge color="success">Aktif</CBadge>}
                              {st === 'LAMPAU' && <CBadge color="secondary">Selesai · Terkunci</CBadge>}
                              {st === 'MENDATANG' && <CBadge color="info">Mendatang</CBadge>}
                              {st === 'NONAKTIF' && <CBadge color="secondary">Nonaktif</CBadge>}
                            </td>
                            <td className="text-center">
                              {st === 'NONAKTIF' ? (
                                <CButton size="sm" color="success" variant="outline" disabled={aktifkan.isPending} onClick={() => void konfirmasiAktifkan('semester', s.id)}>Aktifkan</CButton>
                              ) : (
                                <span className="text-body-secondary small">—</span>
                              )}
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

      {formTA && (
        <FormModal
          judul="Tambah Tahun Ajaran"
          fields={FIELD_TA}
          awal={{ kode: '', tgl_mulai: '', tgl_selesai: '', nama: '' }}
          efek={efekTA}
          periksa={periksaTA}
          simpan={(n) => {
            const kode = teks(n.kode);
            const tgl_mulai = teks(n.tgl_mulai);
            const tgl_selesai = teks(n.tgl_selesai);
            return buatTahunAjaran({
              kode,
              nama: formatNamaTahunAjaran(kode, tgl_mulai, tgl_selesai),
              tgl_mulai,
              tgl_selesai,
            });
          }}
          onSukses={muatUlangSemua}
          onTutup={() => setFormTA(false)}
          catatan='Kode harus berformat XXXX/XXXX (mis. 2026/2027). Nama tahun ajaran otomatis mengikuti kode dan rentang tanggal.'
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
    </>
  );
}
