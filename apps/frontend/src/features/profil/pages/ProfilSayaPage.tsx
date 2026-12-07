import { CAlert, CButton, CCard, CCardBody, CCardHeader, CCol, CFormFeedback, CFormLabel, CRow, CSpinner } from '@coreui/react';
import { SANDI_MIN_PANJANG, type Guru, type SiswaDetail } from '@siakad/shared-types';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { host } from '../../../app/host';
import { AvatarPengguna } from '../../../components/ui/AvatarPengguna';
import { InputSandi } from '../../../components/ui/InputSandi';
import { ApiError } from '../../../lib/api-client';
import { hasRole } from '../../../lib/access';
import { NAMA_ROLE, NAMA_UNIT } from '../../../lib/enums';
import { tanggalIndonesia } from '../../../lib/format';
import { periksaFormSandi, type FieldSandi } from '../../auth/sandi';
import { useSesi } from '../../auth/sesi';
import { jadwalSaya } from '../../jadwal/api';
import { useAnakOrtu } from '../../orang-tua/AnakOrtuContext';
import { guruSaya, siswaSaya, unggahFoto } from '../api';
import { lengkapiTipeFoto, periksaBerkasFoto, TIPE_FOTO } from '../foto';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const JENIS_KELAMIN = { L: 'Laki-laki', P: 'Perempuan' } as const;
const kosong = (v: string | null | undefined): string => (v && v.trim() ? v : '-');

function Baris({ label, nilai }: { label: string; nilai: ReactNode }) {
  return (
    <div className="row py-2 border-bottom mx-0">
      <div className="col-12 col-sm-4 text-body-secondary px-0">{label}</div>
      <div className="col-12 col-sm-8 px-0 text-break">{nilai}</div>
    </div>
  );
}

/** Foto, nama, dan peran. Ganti foto: pilih berkas, langsung diunggah (server menyimpan satu foto per akun). */
function KartuFoto({ nama, peran, keterangan }: { nama: string; peran: string; keterangan?: string }) {
  const me = useSesi((s) => s.me);
  const perbaruiAvatar = useSesi((s) => s.perbaruiAvatar);
  const input = useRef<HTMLInputElement>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [sukses, setSukses] = useState(false);
  const unggah = useMutation({
    mutationFn: (berkas: File) => unggahFoto(berkas),
    onSuccess: (r) => {
      perbaruiAvatar(r.data.avatar_url);
      setSukses(true);
    },
    onError: (e) => setGalat(pesanGalat(e)),
  });

  function pilih(berkas: File | undefined) {
    setGalat(null);
    setSukses(false);
    if (!berkas) return;
    const foto = lengkapiTipeFoto(berkas);
    const masalah = periksaBerkasFoto(foto);
    if (masalah) return setGalat(masalah);
    unggah.mutate(foto);
  }

  return (
    <CCard className="mb-4 text-center">
      <CCardBody className="py-4">
        <AvatarPengguna nama={nama} avatarUrl={me?.avatar_url} ukuran={128} className="border mb-3 mx-auto" />
        <h5 className="mb-1">{nama}</h5>
        <div className="text-body-secondary">{peran}</div>
        {keterangan && <div className="small text-body-secondary">{keterangan}</div>}
        <input
          ref={input}
          type="file"
          hidden
          accept={TIPE_FOTO.join(',')}
          data-testid="input-foto"
          onChange={(e) => {
            pilih(e.target.files?.[0]);
            e.target.value = ''; // pilihan berkas yang sama boleh dipilih lagi
          }}
        />
        <div className="mt-3">
          <CButton color="primary" variant="outline" size="sm" disabled={unggah.isPending} onClick={() => input.current?.click()}>
            {unggah.isPending && <CSpinner size="sm" className="me-2" />}
            {me?.avatar_url ? 'Ganti foto' : 'Unggah foto'}
          </CButton>
          <div className="small text-body-secondary mt-2">JPG atau PNG, maksimal 5 MB</div>
        </div>
        {galat && <CAlert color="danger" className="py-2 mt-3 mb-0 small">{galat}</CAlert>}
        {sukses && <CAlert color="success" className="py-2 mt-3 mb-0 small">Foto profil diperbarui</CAlert>}
      </CCardBody>
    </CCard>
  );
}

/** Ganti kata sandi dari dalam sesi. Aturan isi sama dengan aktivasi akun; aturan NISN dan tanggal lahir diperiksa server (422 per field). */
function KartuKeamanan() {
  const gantiSandi = useSesi((s) => s.gantiSandi);
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [ulang, setUlang] = useState('');
  const [galat, setGalat] = useState<Partial<Record<FieldSandi, string>>>({});
  const [umum, setUmum] = useState<string | null>(null);
  const [sukses, setSukses] = useState(false);
  const [kirim, setKirim] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSukses(false);
    setUmum(null);
    const g = periksaFormSandi(lama, baru, ulang);
    setGalat(g);
    if (Object.keys(g).length) return;
    setKirim(true);
    try {
      await gantiSandi(lama, baru);
      setLama('');
      setBaru('');
      setUlang('');
      setSukses(true);
    } catch (err) {
      if (err instanceof ApiError && err.errors?.length) {
        const dariServer: Partial<Record<FieldSandi, string>> = {};
        for (const x of err.errors) if (x.field === 'sandi_lama' || x.field === 'sandi_baru') dariServer[x.field] ??= x.message;
        setGalat(dariServer);
      } else {
        setUmum(pesanGalat(err));
      }
    } finally {
      setKirim(false);
    }
  }

  const isian = (id: FieldSandi, label: string, nilai: string, ubah: (v: string) => void, auto: string) => (
    <div className="mb-3">
      <CFormLabel htmlFor={`profil-${id}`}>{label}</CFormLabel>
      <InputSandi id={`profil-${id}`} autoComplete={auto} value={nilai} invalid={!!galat[id]} onChange={ubah} />
      {galat[id] && <CFormFeedback invalid className="d-block">{galat[id]}</CFormFeedback>}
    </div>
  );

  return (
    <CCard className="mb-4">
      <CCardHeader><strong>Ganti Kata Sandi</strong></CCardHeader>
      <CCardBody>
        <form onSubmit={(e) => void submit(e)} noValidate style={{ maxWidth: 420 }}>
          <p className="small text-body-secondary">
            Minimal {SANDI_MIN_PANJANG} karakter, tidak sama dengan kata sandi lama, NISN, atau tanggal lahir.
          </p>
          {umum && <CAlert color="danger" className="py-2">{umum}</CAlert>}
          {sukses && <CAlert color="success" className="py-2">Kata sandi berhasil diganti.</CAlert>}
          {isian('sandi_lama', 'Kata sandi saat ini', lama, setLama, 'current-password')}
          {isian('sandi_baru', 'Kata sandi baru', baru, setBaru, 'new-password')}
          {isian('ulang', 'Ulangi kata sandi baru', ulang, setUlang, 'new-password')}
          <CButton type="submit" color="primary" disabled={kirim}>
            {kirim && <CSpinner size="sm" className="me-2" />}Simpan kata sandi
          </CButton>
        </form>
      </CCardBody>
    </CCard>
  );
}

function Memuat({ q, children }: { q: { isLoading: boolean; isError: boolean; error: unknown }; children: ReactNode }) {
  if (q.isLoading) return <CSpinner size="sm" />;
  if (q.isError) return <CAlert color="danger">{pesanGalat(q.error)}</CAlert>;
  return <>{children}</>;
}

/** Profil Saya, portal siswa & orang tua. Siswa memuat `/siswa/me`; orang tua murni menampilkan ringkasan akun, anak, dan keamanan sandi. */
export function ProfilSiswaPage() {
  const me = useSesi((s) => s.me);
  const jenjang = host.jenjang ?? 'YAYASAN';
  const isSiswa = Boolean(me && hasRole(me, ['SISWA'], host.jenjang));
  const { anakList } = useAnakOrtu();
  const q = useQuery({ queryKey: [jenjang, 'profil', 'siswa'], queryFn: () => siswaSaya(), enabled: isSiswa });
  const kelas = useQuery({ queryKey: [jenjang, 'jadwal', 'saya'], queryFn: () => jadwalSaya(), enabled: isSiswa, retry: false });
  const s: SiswaDetail | undefined = q.data?.data;
  const rombel = kelas.data?.data.rombel?.nama_rombel;
  const nama = s?.nama_lengkap ?? me?.nama_lengkap ?? '';

  if (!isSiswa) {
    return (
      <>
        <h4 className="mb-3">Profil Saya</h4>
        <CRow>
          <CCol lg={4}>
            <KartuFoto nama={me?.nama_lengkap ?? ''} peran="Orang Tua / Wali" keterangan={NAMA_UNIT[jenjang]} />
          </CCol>
          <CCol lg={8}>
            <CCard className="mb-4">
              <CCardHeader><strong>Data Akun Orang Tua / Wali</strong></CCardHeader>
              <CCardBody>
                <Baris label="Nama lengkap" nilai={kosong(me?.nama_lengkap)} />
                <Baris label="Username" nilai={me?.username ?? '-'} />
                <Baris label="Email" nilai={kosong(me?.email)} />
                <Baris label="Unit" nilai={NAMA_UNIT[jenjang]} />
                <Baris
                  label="Daftar Anak"
                  nilai={
                    anakList.length > 0
                      ? anakList.map((a) => `${a.nama_lengkap} (${a.nama_rombel ?? 'Belum ada rombel'} · NIS ${a.nis})`).join(', ')
                      : '-'
                  }
                />
              </CCardBody>
            </CCard>
            <KartuKeamanan />
          </CCol>
        </CRow>
      </>
    );
  }

  return (
    <>
      <h4 className="mb-3">Profil Saya</h4>
      <CRow>
        <CCol lg={4}>
          <KartuFoto nama={nama} peran="Siswa" keterangan={[NAMA_UNIT[jenjang], rombel && `Kelas ${rombel}`].filter(Boolean).join(' · ')} />
        </CCol>
        <CCol lg={8}>
          <CCard className="mb-4">
            <CCardHeader><strong>Data Umum</strong></CCardHeader>
            <CCardBody>
              <Memuat q={q}>
                {s && (
                  <>
                    <Baris label="Nama lengkap" nilai={s.nama_lengkap} />
                    <Baris label="NISN" nilai={kosong(s.nisn)} />
                    <Baris label="NIS" nilai={kosong(s.nis)} />
                    <Baris label="Kelas" nilai={kosong(rombel)} />
                    <Baris label="Jenis kelamin" nilai={JENIS_KELAMIN[s.jenis_kelamin]} />
                    <Baris label="Tempat, tanggal lahir" nilai={[s.tempat_lahir, s.tanggal_lahir && tanggalIndonesia(s.tanggal_lahir)].filter(Boolean).join(', ') || '-'} />
                    <Baris label="Agama" nilai={kosong(s.agama)} />
                    <Baris label="Alamat" nilai={kosong(s.alamat)} />
                    <Baris label="No. HP" nilai={kosong(s.no_hp)} />
                    <Baris label="Email" nilai={kosong(s.email)} />
                    <Baris label="Tahun masuk" nilai={kosong(s.tahun_masuk)} />
                    <Baris label="Orang tua / wali" nilai={s.orang_tua.length ? s.orang_tua.map((o) => `${o.nama_lengkap}${o.hubungan ? ` (${o.hubungan.toLowerCase()})` : ''}`).join(', ') : '-'} />
                    <Baris label="Username" nilai={me?.username ?? '-'} />
                  </>
                )}
              </Memuat>
            </CCardBody>
          </CCard>
          <KartuKeamanan />
        </CCol>
      </CRow>
    </>
  );
}

/** Profil Saya, portal guru (`GET /guru/me`). Peran diambil dari role akun di jenjang host ini. */
export function ProfilGuruPage() {
  const me = useSesi((s) => s.me);
  const jenjang = host.jenjang ?? 'YAYASAN';
  const q = useQuery({ queryKey: [jenjang, 'profil', 'guru'], queryFn: () => guruSaya() });
  const g: Guru | undefined = q.data?.data;
  const peran = me?.roles.filter((r) => r.jenjang === null || r.jenjang === host.jenjang).map((r) => NAMA_ROLE[r.role]).join(', ');
  const nama = g?.nama_lengkap ?? me?.nama_lengkap ?? '';

  return (
    <>
      <h4 className="mb-3">Profil Saya</h4>
      <CRow>
        <CCol lg={4}>
          <KartuFoto nama={nama} peran={peran || 'Guru'} keterangan={g?.jabatan && !peran?.includes(g.jabatan) ? g.jabatan : undefined} />
        </CCol>
        <CCol lg={8}>
          <CCard className="mb-4">
            <CCardHeader><strong>Data Umum</strong></CCardHeader>
            <CCardBody>
              <Memuat q={q}>
                {g && (
                  <>
                    <Baris label="Nama lengkap" nilai={g.nama_lengkap} />
                    <Baris label="NIP" nilai={kosong(g.nip)} />
                    <Baris label="NUPTK" nilai={kosong(g.nuptk)} />
                    <Baris label="Jenis kelamin" nilai={g.jenis_kelamin ? JENIS_KELAMIN[g.jenis_kelamin] : '-'} />
                    <Baris label="Tempat, tanggal lahir" nilai={[g.tempat_lahir, g.tanggal_lahir && tanggalIndonesia(g.tanggal_lahir)].filter(Boolean).join(', ') || '-'} />
                    <Baris label="Agama" nilai={kosong(g.agama)} />
                    <Baris label="Pendidikan terakhir" nilai={kosong(g.pendidikan_terakhir)} />
                    <Baris label="Jabatan" nilai={kosong(g.jabatan)} />
                    <Baris label="Status kepegawaian" nilai={kosong(g.status_kepegawaian)} />
                    <Baris label="No. HP" nilai={kosong(g.no_hp)} />
                    <Baris label="Email" nilai={kosong(g.email)} />
                    <Baris label="Username" nilai={me?.username ?? '-'} />
                  </>
                )}
              </Memuat>
            </CCardBody>
          </CCard>
          <KartuKeamanan />
        </CCol>
      </CRow>
    </>
  );
}
