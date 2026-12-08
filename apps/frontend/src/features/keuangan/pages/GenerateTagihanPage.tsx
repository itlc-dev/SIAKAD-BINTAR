import { CAlert, CButton, CCard, CCardBody, CCol, CFormFeedback, CFormInput, CFormLabel, CFormSelect, CRow, CSpinner } from '@coreui/react';
import { labelSemester, type ApiFieldError, type GenerateTagihanHasil, type PratinjauGenerateTagihan } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { hariIni, tanggalIndonesia } from '../../../lib/format';
import { daftarJenisAktif, daftarRombelSemester, daftarSemesterKeuangan, generateTagihan, pratinjauGenerate } from '../api';
import { namaBulan, rupiah } from '../keuangan';
import { bodyGenerate, bulanAwal, jenisBulanan, periksaGenerate, type FormGenerate } from '../tagihan-massal';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * KSR-05 Generate Tagihan (F4-02). Membuat tagihan massal untuk siswa aktif satu semester (atau satu rombel) lewat
 * `POST /keuangan/tagihan/generate` (`sp_generate_tagihan`, idempoten per siswa + jenis + bulan). Alur: isi form, Pratinjau (jumlah
 * sasaran, yang sudah ada, periode ujian terdampak), konfirmasi, Generate. Tombol dinonaktifkan selama request dan setelah berhasil
 * sampai form diubah, supaya klik ganda tidak mengirim dua kali (server tetap idempoten).
 */
export function GenerateTagihanPage() {
  const dialog = useDialog();
  const qc = useQueryClient();
  const location = useLocation();
  const prefixKeuangan = location.pathname.startsWith('/kasir') ? '/kasir' : '/admin/keuangan';
  const jenisQ = useQuery({ queryKey: [host.jenjang, 'keuangan', 'jenis-aktif'], queryFn: daftarJenisAktif });
  const semesterQ = useQuery({ queryKey: [host.jenjang, 'keuangan', 'semester'], queryFn: daftarSemesterKeuangan });
  const [f, setF] = useState<FormGenerate>({ id_jenis_tagihan: '', id_semester: '', bulan: '', tgl_jatuh_tempo: '', id_rombel: '' });
  const [galat, setGalat] = useState<ApiFieldError[]>([]);
  const [pratinjau, setPratinjau] = useState<PratinjauGenerateTagihan | null>(null);
  const [hasil, setHasil] = useState<GenerateTagihanHasil | null>(null);
  const [pesanHasil, setPesanHasil] = useState('');

  const daftarJenis = jenisQ.data?.data ?? [];
  const daftarSemester = semesterQ.data?.data ?? [];
  const jenis = daftarJenis.find((j) => j.id === f.id_jenis_tagihan);
  const semester = daftarSemester.find((s) => s.id === f.id_semester);
  const rombelQ = useQuery({
    queryKey: [host.jenjang, 'keuangan', 'rombel', f.id_semester],
    queryFn: () => daftarRombelSemester(f.id_semester),
    enabled: !!f.id_semester,
  });

  // Bawaan: jenis pertama, semester aktif, bulan ikut semester, dan jatuh tempo otomatis tgl 10 bulan terpilih (UX-WF-B6).
  useEffect(() => {
    if (!f.id_jenis_tagihan && daftarJenis[0]) setF((x) => ({ ...x, id_jenis_tagihan: daftarJenis[0]!.id }));
  }, [daftarJenis, f.id_jenis_tagihan]);
  useEffect(() => {
    const aktif = daftarSemester.find((s) => s.is_active) ?? daftarSemester[0];
    if (!f.id_semester && aktif) {
      const bln = bulanAwal(aktif, hariIni());
      setF((x) => ({ ...x, id_semester: aktif.id, bulan: bln, tgl_jatuh_tempo: x.tgl_jatuh_tempo || `${bln}-10` }));
    }
  }, [daftarSemester, f.id_semester]);

  const ubah = (p: Partial<FormGenerate>) => {
    setF((x) => ({ ...x, ...p }));
    setPratinjau(null);
    setHasil(null);
    setGalat([]);
  };
  const body = useMemo(() => bodyGenerate(f, jenis), [f, jenis]);
  const pesan = (field: string) => galat.find((g) => g.field === field)?.message;

  const lihat = useMutation({
    mutationFn: () => pratinjauGenerate(body),
    onSuccess: (r) => setPratinjau(r.data),
    onError: (e) => (e instanceof ApiError && e.errors ? setGalat(e.errors) : dialog.gagal(pesanGalat(e))),
  });
  const kirim = useMutation({
    mutationFn: () => generateTagihan(body),
    onSuccess: async (r) => {
      setHasil(r.data);
      setPesanHasil(r.message);
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'keuangan'] });
    },
    onError: (e) => (e instanceof ApiError && e.errors ? setGalat(e.errors) : dialog.gagal(pesanGalat(e))),
  });

  function klikPratinjau() {
    const g = periksaGenerate(f, jenis, semester);
    setGalat(g);
    // Hasil generate sebelumnya disembunyikan supaya pratinjau baru (mis. "semua sudah punya tagihan ini") terlihat.
    setHasil(null);
    if (!g.length) lihat.mutate();
  }

  async function klikGenerate() {
    if (!pratinjau || !jenis) return;
    const sasaranTeks = f.id_rombel ? `rombel ${rombelQ.data?.data.find((r) => r.id === f.id_rombel)?.nama_rombel ?? ''}` : `semua siswa aktif ${host.jenjang ?? ''}`;
    const ya = await dialog.konfirmasi({
      pesan: `${jenis.nama}${jenisBulanan(jenis) ? ` · ${namaBulan(f.bulan)}` : ''} · ${rupiah(pratinjau.nominal)} · ${sasaranTeks} · jatuh tempo ${tanggalIndonesia(f.tgl_jatuh_tempo)}. `
        + `${pratinjau.akan_dibuat} tagihan akan dibuat.`,
      tombol: 'Ya, Generate!',
    });
    if (ya) kirim.mutate();
  }

  if (jenisQ.isLoading || semesterQ.isLoading) return <CSpinner size="sm" />;
  if (jenisQ.isError || semesterQ.isError) return <CAlert color="danger">{pesanGalat(jenisQ.error ?? semesterQ.error)}</CAlert>;
  if (!daftarJenis.length) {
    return (
      <CAlert color="warning">
        Belum ada jenis tagihan aktif. <Link to={`${prefixKeuangan}/jenis-tagihan`} className="alert-link">Tambahkan dulu di menu Jenis Tagihan →</Link>
      </CAlert>
    );
  }

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h4 className="mb-0">Generate Tagihan</h4>
        <div className="d-flex gap-2">
          <Link to={`${prefixKeuangan}/jenis-tagihan`} className="btn btn-sm btn-outline-secondary">← Jenis Tagihan</Link>
          <Link to={`${prefixKeuangan}/tagihan`} className="btn btn-sm btn-outline-secondary">Daftar Tagihan →</Link>
        </div>
      </div>
      <CCard className="mb-3" style={{ maxWidth: 760 }}>
        <CCardBody>
          <CRow className="g-3">
            <CCol md={6}>
              <CFormLabel htmlFor="jenis">Jenis tagihan <span className="text-danger">*</span></CFormLabel>
              <CFormSelect id="jenis" value={f.id_jenis_tagihan} invalid={!!pesan('id_jenis_tagihan')} onChange={(e) => ubah({ id_jenis_tagihan: e.target.value })}>
                {daftarJenis.map((j) => <option key={j.id} value={j.id}>{j.nama} · {rupiah(j.nominal_default)}</option>)}
              </CFormSelect>
              <CFormFeedback invalid>{pesan('id_jenis_tagihan')}</CFormFeedback>
            </CCol>
            <CCol md={6}>
              <CFormLabel htmlFor="semester">Semester <span className="text-danger">*</span></CFormLabel>
              <CFormSelect id="semester" value={f.id_semester} invalid={!!pesan('id_semester')}
                onChange={(e) => {
                  const s = daftarSemester.find((x) => x.id === e.target.value);
                  const bln = bulanAwal(s, hariIni());
                  ubah({ id_semester: e.target.value, id_rombel: '', bulan: bln, tgl_jatuh_tempo: `${bln}-10` });
                }}>
                {daftarSemester.map((s) => <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' (aktif)' : ''}</option>)}
              </CFormSelect>
              <CFormFeedback invalid>{pesan('id_semester')}</CFormFeedback>
            </CCol>
            {jenisBulanan(jenis) && (
              <CCol md={6}>
                <CFormLabel htmlFor="bulan">Bulan <span className="text-danger">*</span></CFormLabel>
                <CFormInput id="bulan" type="month" value={f.bulan} invalid={!!pesan('bulan')}
                  min={semester?.tgl_mulai.slice(0, 7)} max={semester?.tgl_selesai.slice(0, 7)}
                  onChange={(e) => ubah({ bulan: e.target.value, ...(e.target.value ? { tgl_jatuh_tempo: `${e.target.value}-10` } : {}) })} />
                <CFormFeedback invalid>{pesan('bulan')}</CFormFeedback>
              </CCol>
            )}
            <CCol md={6}>
              <CFormLabel htmlFor="jatuh-tempo">Jatuh tempo <span className="text-danger">*</span></CFormLabel>
              <CFormInput id="jatuh-tempo" type="date" value={f.tgl_jatuh_tempo} invalid={!!pesan('tgl_jatuh_tempo')} onChange={(e) => ubah({ tgl_jatuh_tempo: e.target.value })} />
              <CFormFeedback invalid>{pesan('tgl_jatuh_tempo')}</CFormFeedback>
            </CCol>
            <CCol md={6}>
              <CFormLabel htmlFor="rombel">Rombel</CFormLabel>
              <CFormSelect id="rombel" value={f.id_rombel} onChange={(e) => ubah({ id_rombel: e.target.value })} disabled={rombelQ.isLoading}>
                <option value="">Semua siswa aktif</option>
                {(rombelQ.data?.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nama_rombel}</option>)}
              </CFormSelect>
            </CCol>
          </CRow>
          <div className="small text-body-secondary mt-3">
            Nominal diambil dari nominal default jenis tagihan; diskon per siswa 0. Siswa yang sudah punya tagihan yang sama dilewati,
            jadi generate ulang tidak membuat tagihan ganda.
          </div>
          <div className="d-flex flex-wrap align-items-center gap-2 mt-3">
            <CButton color="secondary" variant="outline" disabled={lihat.isPending || kirim.isPending} onClick={klikPratinjau}>
              {lihat.isPending ? <CSpinner size="sm" /> : 'Pratinjau'}
            </CButton>
            <CButton
              color="primary"
              disabled={!pratinjau || pratinjau.akan_dibuat === 0 || kirim.isPending || !!hasil}
              title={!pratinjau ? 'Klik Pratinjau dulu untuk melihat jumlah tagihan yang akan dibuat' : undefined}
              onClick={() => void klikGenerate()}
            >
              {kirim.isPending ? <CSpinner size="sm" /> : 'Generate'}
            </CButton>
            {!pratinjau && !hasil && (
              <span className="small text-body-secondary">Klik <strong>Pratinjau</strong> dulu sebelum menekan Generate.</span>
            )}
          </div>
        </CCardBody>
      </CCard>

      {pratinjau && !hasil && (
        <CCard className="mb-3" style={{ maxWidth: 760 }}>
          <CCardBody>
            <div className="fw-semibold mb-2">Pratinjau</div>
            <div>{pratinjau.jenis_tagihan}{jenisBulanan(jenis) ? ` · ${namaBulan(f.bulan)}` : ''} · {rupiah(pratinjau.nominal)} per siswa</div>
            <div>Sasaran {pratinjau.sasaran} siswa aktif · sudah punya tagihan ini {pratinjau.sudah_ada} · <b>akan dibuat {pratinjau.akan_dibuat}</b></div>
            <div>Total nominal baru: <b>{rupiah(pratinjau.akan_dibuat * pratinjau.nominal)}</b></div>
            {pratinjau.akan_dibuat === 0 && <CAlert color="info" className="mt-2 mb-0">Semua sasaran sudah punya tagihan ini. Tidak ada yang perlu dibuat.</CAlert>}
            {pratinjau.periode_ujian_terdampak && (
              <CAlert color="warning" className="mt-2 mb-0">
                Jatuh tempo sebelum {pratinjau.periode_ujian_terdampak.jenis_ujian} ({tanggalIndonesia(pratinjau.periode_ujian_terdampak.tgl_mulai)}):
                siswa yang belum melunasi tagihan SPP ini akan terblokir kartu ujiannya.
              </CAlert>
            )}
          </CCardBody>
        </CCard>
      )}

      {hasil && (
        <CAlert color={hasil.dibuat > 0 ? 'success' : 'info'} style={{ maxWidth: 760 }}>
          <div className="fw-semibold">{pesanHasil}</div>
          {hasil.periode_ujian_terdampak && (
            <div className="small mt-1">
              Kartu ujian {hasil.periode_ujian_terdampak.jenis_ujian} dievaluasi ulang otomatis: siswa yang belum lunas sekarang terblokir.
            </div>
          )}
          <div className="mt-2">
            <Link to={`${prefixKeuangan}/tagihan`} className="btn btn-sm btn-outline-primary">Lihat Daftar Tagihan →</Link>
          </div>
        </CAlert>
      )}
    </>
  );
}
