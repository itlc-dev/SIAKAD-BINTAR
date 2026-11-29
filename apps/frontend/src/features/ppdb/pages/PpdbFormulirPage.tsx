import { CAlert, CBadge, CButton, CFormCheck, CFormInput, CSpinner } from '@coreui/react';
import type { ApiFieldError, PendaftaranDibuat, PersyaratanPpdb } from '@siakad/shared-types';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FormBuilder, saringDigit, type FieldDef, type NilaiForm } from '../../../components/ui/FormBuilder';
import { ApiError } from '../../../lib/api-client';
import { hariIni, tanggalIndonesia } from '../../../lib/format';
import { AGAMA, JENIS_KELAMIN, opsi } from '../../master/tipe';
import { daftarPpdb, periodePublik, unggahBerkasPpdb } from '../api';
import { PpdbShell } from '../components/PpdbShell';
import { captchaAktif, TurnstileWidget } from '../components/TurnstileWidget';
import {
  berkasWajibBelumAda,
  buatFormBerkas,
  FORM_DAFTAR_AWAL,
  keBodyDaftar,
  langkahDariGalat,
  periksaBerkas,
  periodeMasihBerlaku,
  validasiLangkah,
  type FormDaftarNilai,
} from '../ppdb';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

const FIELD_LANGKAH_1: FieldDef[] = [
  { nama: 'nama_lengkap', label: 'Nama lengkap', wajib: true, maxLength: 150 },
  { nama: 'nisn', label: 'NISN', maxLength: 10, placeholder: 'Opsional, 10 digit' },
  { nama: 'nik', label: 'NIK', wajib: true, maxLength: 16, placeholder: '16 digit sesuai kartu keluarga' },
  { nama: 'tempat_lahir', label: 'Tempat lahir', wajib: true, maxLength: 100 },
  { nama: 'tanggal_lahir', label: 'Tanggal lahir', tipe: 'date', wajib: true },
  { nama: 'jenis_kelamin', label: 'Jenis kelamin', tipe: 'select', wajib: true, pilihan: JENIS_KELAMIN.map((j) => ({ ...j })) },
  { nama: 'agama', label: 'Agama', tipe: 'select', wajib: true, pilihan: opsi(AGAMA) },
  { nama: 'alamat', label: 'Alamat', tipe: 'textarea', wajib: true, maxLength: 500 },
  { nama: 'asal_sekolah', label: 'Asal sekolah', maxLength: 150, placeholder: 'Kosongkan bila belum bersekolah' },
];

const FIELD_LANGKAH_2: FieldDef[] = [
  { nama: 'nama_ayah', label: 'Nama ayah', maxLength: 150 },
  { nama: 'pekerjaan_ayah', label: 'Pekerjaan ayah', maxLength: 100 },
  { nama: 'nama_ibu', label: 'Nama ibu', maxLength: 150 },
  { nama: 'pekerjaan_ibu', label: 'Pekerjaan ibu', maxLength: 100 },
  { nama: 'no_hp_ortu', label: 'No. HP orang tua', wajib: true, maxLength: 16, placeholder: '08… atau +628…' },
];

const NAMA_LANGKAH = ['Data calon siswa', 'Data orang tua', 'Tinjau & kirim', 'Unggah berkas'] as const;
/** NIK memuat data pribadi: hanya `sessionStorage` (hilang saat tab ditutup), tidak pernah `localStorage`. */
const kunciDraf = (id: string) => `ppdb.draf.${id}`;
const kunciHasil = (id: string) => `ppdb.hasil.${id}`;

interface HasilTersimpan {
  id: string;
  no_pendaftaran: string;
  persyaratan: PersyaratanPpdb[];
}

function bacaSesi<T>(kunci: string): T | null {
  try {
    const t = sessionStorage.getItem(kunci);
    return t ? (JSON.parse(t) as T) : null;
  } catch {
    return null;
  }
}
function tulisSesi(kunci: string, nilai: unknown | null) {
  try {
    if (nilai === null) sessionStorage.removeItem(kunci);
    else sessionStorage.setItem(kunci, JSON.stringify(nilai));
  } catch {
    // penyimpanan sesi dinonaktifkan: wizard tetap jalan tanpa pemulihan
  }
}

/** PUB-03 · Formulir pendaftaran (wizard 4 langkah): biodata, orang tua, tinjau & kirim, lalu unggah berkas. */
export function PpdbFormulirPage() {
  const { idPeriode = '' } = useParams();
  const hari = hariIni();
  const periodeQ = useQuery({ queryKey: ['ppdb', 'periode-publik'], queryFn: periodePublik });
  const periode = periodeQ.data?.data.find((p) => p.id === idPeriode);

  const [hasil, setHasil] = useState<HasilTersimpan | null>(() => bacaSesi<HasilTersimpan>(kunciHasil(idPeriode)));
  const [langkah, setLangkah] = useState<1 | 2 | 3 | 4>(() => (bacaSesi<HasilTersimpan>(kunciHasil(idPeriode)) ? 4 : 1));
  const [nilai, setNilai] = useState<FormDaftarNilai>(() => ({ ...FORM_DAFTAR_AWAL, ...(bacaSesi<Partial<FormDaftarNilai>>(kunciDraf(idPeriode)) ?? {}) }));
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const [setuju, setSetuju] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [ulangCaptcha, setUlangCaptcha] = useState(0);
  const [galatKirim, setGalatKirim] = useState<string | null>(null);

  useEffect(() => {
    if (!hasil) tulisSesi(kunciDraf(idPeriode), nilai);
  }, [nilai, hasil, idPeriode]);

  const kirim = useMutation({
    mutationFn: () => daftarPpdb(keBodyDaftar(idPeriode, nilai, token ?? undefined)),
    onSuccess: (res) => {
      const dibuat: PendaftaranDibuat = res.data;
      const simpan: HasilTersimpan = { id: dibuat.id, no_pendaftaran: dibuat.no_pendaftaran, persyaratan: dibuat.persyaratan };
      tulisSesi(kunciDraf(idPeriode), null);
      tulisSesi(kunciHasil(idPeriode), simpan);
      setHasil(simpan);
      setLangkah(4);
    },
    onError: (err) => {
      // Token Turnstile hanya berlaku sekali: muat ulang widget setelah gagal.
      setToken(null);
      setUlangCaptcha((n) => n + 1);
      if (err instanceof ApiError && err.errors?.length) {
        setGalat(err.errors);
        const ke = langkahDariGalat(err.errors);
        if (ke !== 3) setLangkah(ke);
        setGalatKirim(ke === 3 ? err.message : null);
      } else {
        setGalatKirim(pesanGalat(err));
      }
    },
  });

  const ubah = (nama: string, v: string | boolean) => {
    const teks = typeof v === 'string' ? v : '';
    const bersih = nama === 'nisn' || nama === 'nik' ? saringDigit(teks) : teks;
    setNilai((s) => ({ ...s, [nama]: bersih }) as FormDaftarNilai);
  };

  function lanjut() {
    if (langkah === 1 || langkah === 2) {
      const g = validasiLangkah(langkah, nilai, hari);
      setGalat(g.length ? g : null);
      if (g.length === 0) setLangkah((langkah + 1) as 2 | 3);
    }
  }

  function kirimPendaftaran() {
    const g = [...validasiLangkah(1, nilai, hari), ...validasiLangkah(2, nilai, hari)];
    setGalatKirim(null);
    if (g.length) {
      setGalat(g);
      setLangkah(langkahDariGalat(g) === 2 ? 2 : 1);
      return;
    }
    setGalat(null);
    kirim.mutate();
  }

  if (periodeQ.isPending && !hasil) {
    return (
      <PpdbShell judul="Formulir pendaftaran">
        <div className="text-center py-5">
          <CSpinner />
        </div>
      </PpdbShell>
    );
  }
  // Sesudah mendaftar, halaman unggah tetap tersedia selama periode masih dibuka; selain itu formulir tidak ditampilkan.
  if (!hasil && (!periode || !periodeMasihBerlaku(periode, hari))) {
    return (
      <PpdbShell judul="Formulir pendaftaran">
        <CAlert color="warning">
          {periodeQ.isError ? pesanGalat(periodeQ.error) : 'Pendaftaran sudah ditutup atau periode tidak ditemukan.'}{' '}
          <Link to="/">Kembali ke daftar pendaftaran</Link>
        </CAlert>
      </PpdbShell>
    );
  }

  const perluCaptcha = captchaAktif();

  return (
    <PpdbShell judul={periode ? `${periode.nama_periode} · ${periode.jenjang}` : 'Formulir pendaftaran'}>
      <ol className="list-unstyled d-flex flex-wrap gap-2 mb-4" aria-label="Langkah pendaftaran">
        {NAMA_LANGKAH.map((nama, i) => (
          <li key={nama}>
            <CBadge color={langkah === i + 1 ? 'primary' : langkah > i + 1 ? 'success' : 'secondary'} aria-current={langkah === i + 1 ? 'step' : undefined}>
              {i + 1}. {nama}
            </CBadge>
          </li>
        ))}
      </ol>

      {langkah === 1 && (
        <>
          <FormBuilder fields={FIELD_LANGKAH_1} nilai={nilai as unknown as NilaiForm} onUbah={ubah} errors={galat} />
          <CButton color="primary" onClick={lanjut}>
            Lanjut
          </CButton>
        </>
      )}

      {langkah === 2 && (
        <>
          <FormBuilder fields={FIELD_LANGKAH_2} nilai={nilai as unknown as NilaiForm} onUbah={ubah} errors={galat} />
          <div className="d-flex gap-2">
            <CButton color="secondary" variant="outline" onClick={() => setLangkah(1)}>
              Kembali
            </CButton>
            <CButton color="primary" onClick={lanjut}>
              Lanjut
            </CButton>
          </div>
        </>
      )}

      {langkah === 3 && (
        <>
          <p className="text-body-secondary">Periksa kembali data berikut sebelum dikirim.</p>
          <dl className="row small">
            {[...FIELD_LANGKAH_1, ...FIELD_LANGKAH_2].map((f) => {
              const v = nilai[f.nama as keyof FormDaftarNilai];
              const tampil = f.nama === 'jenis_kelamin' ? (v === 'L' ? 'Laki-laki' : v === 'P' ? 'Perempuan' : '') : f.tipe === 'date' && v ? tanggalIndonesia(v) : v;
              return (
                <div key={f.nama} className="col-12 col-sm-6 mb-2">
                  <dt className="text-body-secondary fw-normal">{f.label}</dt>
                  <dd className="mb-0">{tampil || '-'}</dd>
                </div>
              );
            })}
          </dl>
          <CFormCheck
            id="ppdb-setuju"
            className="mb-3"
            label="Saya menyatakan data di atas benar dan menyetujui pengolahan data pribadi (termasuk NIK) untuk keperluan seleksi penerimaan siswa."
            checked={setuju}
            onChange={(e) => setSetuju(e.target.checked)}
          />
          <TurnstileWidget onToken={setToken} ulang={ulangCaptcha} />
          {galat && galat.length > 0 && (
            <CAlert color="danger" className="py-2">
              {galat.map((e) => (
                <div key={`${e.field}-${e.message}`}>{e.message}</div>
              ))}
            </CAlert>
          )}
          {galatKirim && <CAlert color="danger">{galatKirim}</CAlert>}
          <div className="d-flex gap-2">
            <CButton color="secondary" variant="outline" onClick={() => setLangkah(2)} disabled={kirim.isPending}>
              Kembali
            </CButton>
            <CButton color="primary" onClick={kirimPendaftaran} disabled={!setuju || (perluCaptcha && !token) || kirim.isPending}>
              {kirim.isPending ? <CSpinner size="sm" /> : 'Kirim Pendaftaran'}
            </CButton>
          </div>
        </>
      )}

      {langkah === 4 && hasil && <LangkahBerkas hasil={hasil} />}
    </PpdbShell>
  );
}

function LangkahBerkas({ hasil }: { hasil: HasilTersimpan }) {
  const [terunggah, setTerunggah] = useState<ReadonlySet<string>>(new Set());
  const [tersalin, setTersalin] = useState(false);
  const kurang = berkasWajibBelumAda(hasil.persyaratan, terunggah);

  async function salin() {
    try {
      await navigator.clipboard.writeText(hasil.no_pendaftaran);
      setTersalin(true);
      setTimeout(() => setTersalin(false), 2000);
    } catch {
      // clipboard tidak tersedia: nomor tetap terlihat untuk disalin manual
    }
  }

  return (
    <>
      <CAlert color="success">
        <div className="small">Pendaftaran diterima. Nomor pendaftaran Anda:</div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <strong className="fs-3 user-select-all">{hasil.no_pendaftaran}</strong>
          <CButton size="sm" color="success" variant="outline" onClick={() => void salin()}>
            {tersalin ? 'Tersalin' : 'Salin'}
          </CButton>
        </div>
        <div className="small mt-2">Simpan nomor ini dan tanggal lahir calon siswa untuk melacak status di menu Lacak Pendaftaran.</div>
      </CAlert>

      <h3 className="h6">Unggah berkas persyaratan</h3>
      {hasil.persyaratan.length === 0 ? (
        <p className="text-body-secondary">Periode ini tidak meminta berkas. Pendaftaran Anda sudah lengkap.</p>
      ) : (
        <div className="d-flex flex-column gap-2 mb-3">
          {hasil.persyaratan.map((s) => (
            <BarisBerkas key={s.jenis_berkas} idPendaftar={hasil.id} syarat={s} sudah={terunggah.has(s.jenis_berkas)} onSelesai={() => setTerunggah((t) => new Set([...t, s.jenis_berkas]))} />
          ))}
        </div>
      )}
      {kurang.length > 0 && (
        <CAlert color="warning" className="py-2 small">
          Berkas wajib yang belum diunggah: {kurang.map((s) => s.nama).join(', ')}. Anda dapat mengunggahnya sekarang selama periode masih dibuka.
        </CAlert>
      )}
      <Link to="/lacak" className="btn btn-outline-primary btn-sm">
        Lacak pendaftaran
      </Link>
    </>
  );
}

function BarisBerkas(p: { idPendaftar: string; syarat: PersyaratanPpdb; sudah: boolean; onSelesai: () => void }) {
  const [galat, setGalat] = useState<string | null>(null);
  const unggah = useMutation({
    mutationFn: (file: File) => unggahBerkasPpdb(p.idPendaftar, buatFormBerkas(p.syarat.jenis_berkas, file, file.name)),
    onSuccess: () => {
      setGalat(null);
      p.onSelesai();
    },
    onError: (err) => setGalat(pesanGalat(err)),
  });

  function pilih(file: File | undefined) {
    if (!file) return;
    const salah = periksaBerkas(file);
    if (salah) {
      setGalat(salah);
      return;
    }
    setGalat(null);
    unggah.mutate(file);
  }

  const id = `berkas-${p.syarat.jenis_berkas}`;
  return (
    <div className="border rounded p-3">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <label htmlFor={id} className="fw-medium mb-0">
          {p.syarat.nama} {p.syarat.wajib ? <span className="text-danger">*</span> : <small className="text-body-secondary">(opsional)</small>}
        </label>
        {p.sudah ? <CBadge color="success">Terunggah</CBadge> : <CBadge color="secondary">Belum diunggah</CBadge>}
      </div>
      <CFormInput
        id={id}
        type="file"
        size="sm"
        className="mt-2"
        accept="application/pdf,image/jpeg,image/png"
        disabled={unggah.isPending}
        onChange={(e) => {
          pilih(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {unggah.isPending && <small className="text-body-secondary">Mengunggah...</small>}
      {galat && <div className="text-danger small mt-1">{galat}</div>}
    </div>
  );
}
