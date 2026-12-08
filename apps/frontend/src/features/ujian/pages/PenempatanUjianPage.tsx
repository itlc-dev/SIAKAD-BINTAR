import {
  CAlert, CBadge, CButton, CCard, CCardBody, CFormInput, CFormLabel, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle,
  CNav, CNavItem, CNavLink, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import {
  adalahSmk, STRATEGI_PENEMPATAN_LIST, TINGKAT_JENJANG, type DaftarHadirRuang, type JadwalUjianBaris, type MataPelajaran, type PesertaUjianBaris,
  type RuangUjianBaris, type SesiUjianBaris, type StrategiPenempatan,
} from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { bolehBuka } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { ambilSemua } from '../../master/semua';
import type { Guru, Rombel, Ruangan } from '../../master/tipe';
import {
  buatJadwalUjian, buatPengawasUjian, buatRuangUjian, buatSesiUjian, daftarHadirRuang, daftarJadwalUjian, daftarPenempatanUjian,
  daftarPengawasUjian, daftarPeriodeUjian, daftarRuangUjian, daftarSesiUjian, generatePenempatanUjian, hapusJadwalUjian, hapusPengawasUjian,
  hapusRuangUjian, hapusSesiUjian, pindahPesertaUjian, ubahJadwalUjian, ubahRuangUjian, ubahSesiUjian, umumkanPenempatanUjian,
} from '../api';
import { AlurKesiapanUjian } from '../components/AlurKesiapanUjian';
import { labelStatusPenempatan, parseTabPenempatan, type TabPenempatanUjian } from '../ujian';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const WARNA_PENEMPATAN = { BELUM: 'secondary', DRAFT: 'warning', DIUMUMKAN: 'success' } as const;

/**
 * ADM-42/43 Jadwal & Penempatan Ujian (AJ, WK; F4-07, BUG-065). Menghubungkan periode ujian sampai cetak kartu:
 * 1) Sesi Ujian, 2) Ruang Ujian (+ Daftar Hadir), 3) Jadwal Ujian, 4) Generate/Pindah/Umumkan Penempatan Peserta, 5) Pengawas Ujian.
 */
export function PenempatanUjianPage() {
  const jenjang = host.jenjang ?? 'SD';
  const smk = adalahSmk(jenjang);
  const daftarTingkat = TINGKAT_JENJANG[jenjang];
  const me = useSesi((s) => s.me);
  const bolehPeriode = me !== null && bolehBuka(me, ['ADMIN_JENJANG'], host.jenjang);
  const bolehCetakKartu = me !== null && bolehBuka(me, ['STAF_TU', 'ADMIN_JENJANG'], host.jenjang);
  const dialog = useDialog();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = parseTabPenempatan(params.get('tab'));

  const gantiTab = (t: TabPenempatanUjian) => {
    const p = new URLSearchParams(params);
    p.set('tab', t);
    setParams(p, { replace: true });
  };

  const periodeQ = useQuery({ queryKey: [jenjang, 'ujian', 'periode'], queryFn: daftarPeriodeUjian });
  const daftarPeriode = useMemo(() => periodeQ.data?.data ?? [], [periodeQ.data]);
  const paramPeriode = params.get('id_periode') ?? '';
  const periodeDariUrl = daftarPeriode.some((p) => p.id === paramPeriode) ? paramPeriode : '';
  const idPeriode = periodeDariUrl || daftarPeriode.find((p) => p.is_active)?.id || daftarPeriode[0]?.id || '';
  const periodeAktif = daftarPeriode.find((p) => p.id === idPeriode);

  const sesiQ = useQuery({ queryKey: [jenjang, 'ujian', 'sesi', idPeriode], queryFn: () => daftarSesiUjian(idPeriode), enabled: !!idPeriode });
  const ruangQ = useQuery({ queryKey: [jenjang, 'ujian', 'ruang', idPeriode], queryFn: () => daftarRuangUjian(idPeriode), enabled: !!idPeriode });
  const jadwalQ = useQuery({ queryKey: [jenjang, 'ujian', 'jadwal', idPeriode], queryFn: () => daftarJadwalUjian({ id_periode_ujian: idPeriode }), enabled: !!idPeriode && tab === 'jadwal' });
  const pengawasQ = useQuery({ queryKey: [jenjang, 'ujian', 'pengawas', idPeriode], queryFn: () => daftarPengawasUjian({ id_periode_ujian: idPeriode }), enabled: !!idPeriode && tab === 'pengawas' });

  // Filter penempatan peserta
  const [filterRuang, setFilterRuang] = useState('');
  const [filterRombel, setFilterRombel] = useState('');
  const [cariPeserta, setCariPeserta] = useState('');
  const [cariPesertaTunda, setCariPesertaTunda] = useState('');
  const [pagePeserta, setPagePeserta] = useState(1);
  const [strategi, setStrategi] = useState<StrategiPenempatan>('CAMPUR');

  useEffect(() => {
    const t = setTimeout(() => setCariPesertaTunda(cariPeserta.trim()), 300);
    return () => clearTimeout(t);
  }, [cariPeserta]);

  const penempatanQ = useQuery({
    queryKey: [jenjang, 'ujian', 'penempatan', idPeriode, filterRuang, filterRombel, cariPesertaTunda, pagePeserta],
    queryFn: () => daftarPenempatanUjian({
      id_periode_ujian: idPeriode,
      ...(filterRuang ? { id_ruang_ujian: filterRuang } : {}),
      ...(filterRombel ? { id_rombel: filterRombel } : {}),
      ...(cariPesertaTunda ? { search: cariPesertaTunda } : {}),
      page: pagePeserta,
      limit: 20,
    }),
    enabled: !!idPeriode && tab === 'penempatan',
  });

  // Data referensi (dropdown, dimuat malas sesuai tab aktif)
  const ruanganMasterQ = useQuery({ queryKey: [jenjang, 'ruangan', 'semua'], queryFn: () => ambilSemua<Ruangan>('/inventaris/ruangan'), enabled: tab === 'ruang', retry: false });
  const mapelQ = useQuery({ queryKey: [jenjang, 'mapel', 'semua'], queryFn: () => ambilSemua<MataPelajaran>('/mapel'), enabled: tab === 'jadwal', retry: false });
  const guruQ = useQuery({ queryKey: [jenjang, 'guru', 'semua'], queryFn: () => ambilSemua<Guru>('/guru'), enabled: tab === 'pengawas', retry: false });
  const rombelQ = useQuery({
    queryKey: [jenjang, 'rombel', 'semua', periodeAktif?.id_semester],
    queryFn: () => ambilSemua<Rombel>('/rombel', { id_semester: periodeAktif!.id_semester }),
    enabled: !!periodeAktif?.id_semester && tab === 'penempatan',
    retry: false,
  });

  const daftarSesi = sesiQ.data?.data ?? [];
  const daftarRuang = ruangQ.data?.data ?? [];
  const daftarJadwal = jadwalQ.data?.data ?? [];
  const daftarPengawas = pengawasQ.data?.data ?? [];
  const ruanganMaster = ruanganMasterQ.data?.data ?? [];
  const daftarMapel = mapelQ.data?.data ?? [];
  const daftarGuru = (guruQ.data?.data ?? []).filter((g) => g.is_active);
  const daftarRombel = rombelQ.data?.data ?? [];

  const totalKapasitas = daftarRuang.reduce((sum, r) => sum + r.kapasitas_ujian, 0);
  const totalPesertaRuang = daftarRuang.reduce((sum, r) => sum + r.jumlah_peserta, 0);
  const jumlahJadwalAkurat = jadwalQ.isSuccess ? daftarJadwal.length : (periodeAktif?.jumlah_jadwal ?? 0);
  const ruangTerdaftarSet = useMemo(() => new Set(daftarRuang.map((r) => r.id_ruangan)), [daftarRuang]);

  const segarkan = () => qc.invalidateQueries({ queryKey: [jenjang, 'ujian'] });

  // ── Modal Sesi ──
  const [formSesi, setFormSesi] = useState<{ id: string | null; no_sesi: string; jam_mulai: string; jam_selesai: string } | null>(null);
  const simpanSesi = useMutation({
    mutationFn: () => {
      const f = formSesi!;
      return f.id
        ? ubahSesiUjian(f.id, { no_sesi: Number(f.no_sesi), jam_mulai: f.jam_mulai, jam_selesai: f.jam_selesai })
        : buatSesiUjian({ id_periode_ujian: idPeriode, no_sesi: Number(f.no_sesi), jam_mulai: f.jam_mulai, jam_selesai: f.jam_selesai });
    },
    onSuccess: async (r) => { setFormSesi(null); await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const delSesi = useMutation({
    mutationFn: (id: string) => hapusSesiUjian(id),
    onSuccess: async (r) => { await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  // ── Modal Ruang ──
  const [formRuang, setFormRuang] = useState<{ id: string | null; id_ruangan: string; kapasitas_ujian: string; urutan: string } | null>(null);
  const simpanRuang = useMutation({
    mutationFn: () => {
      const f = formRuang!;
      return f.id
        ? ubahRuangUjian(f.id, { kapasitas_ujian: Number(f.kapasitas_ujian), urutan: Number(f.urutan) })
        : buatRuangUjian({
            id_periode_ujian: idPeriode,
            id_ruangan: f.id_ruangan,
            kapasitas_ujian: Number(f.kapasitas_ujian),
            ...(f.urutan ? { urutan: Number(f.urutan) } : {}),
          });
    },
    onSuccess: async (r) => { setFormRuang(null); await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const delRuang = useMutation({
    mutationFn: (id: string) => hapusRuangUjian(id),
    onSuccess: async (r) => { await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  // ── Daftar Hadir Modal ──
  const [hadir, setHadir] = useState<DaftarHadirRuang | null>(null);
  const bukaDaftarHadir = async (idRuang: string) => {
    try {
      setHadir((await daftarHadirRuang(idRuang)).data);
    } catch (e) {
      dialog.gagal(pesanGalat(e));
    }
  };

  // ── Modal Jadwal ──
  const [formJadwal, setFormJadwal] = useState<{
    id: string | null; tanggal: string; id_sesi_ujian: string; id_mata_pelajaran: string; tingkat: string; program_keahlian: string;
  } | null>(null);
  const simpanJadwal = useMutation({
    mutationFn: () => {
      const f = formJadwal!;
      const body = {
        id_sesi_ujian: f.id_sesi_ujian,
        tanggal: f.tanggal,
        id_mata_pelajaran: f.id_mata_pelajaran,
        tingkat: f.tingkat,
        ...(smk ? { program_keahlian: f.program_keahlian.trim().toUpperCase() || null } : {}),
      };
      return f.id ? ubahJadwalUjian(f.id, body) : buatJadwalUjian({ id_periode_ujian: idPeriode, ...body });
    },
    onSuccess: async (r) => { setFormJadwal(null); await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const delJadwal = useMutation({
    mutationFn: (id: string) => hapusJadwalUjian(id),
    onSuccess: async (r) => { await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  // ── Generate, Umumkan, Pindah Peserta ──
  const gen = useMutation({
    mutationFn: () => generatePenempatanUjian({ id_periode_ujian: idPeriode, strategi }),
    onSuccess: async (r) => { setPagePeserta(1); await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const umumkan = useMutation({
    mutationFn: () => umumkanPenempatanUjian(idPeriode),
    onSuccess: async (r) => { await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const [formPindah, setFormPindah] = useState<{ peserta: PesertaUjianBaris; id_ruang_ujian: string; no_kursi: string } | null>(null);
  const pindah = useMutation({
    mutationFn: () => pindahPesertaUjian({
      id_periode_ujian: idPeriode,
      id_siswa: formPindah!.peserta.id_siswa,
      id_ruang_ujian: formPindah!.id_ruang_ujian,
      no_kursi: Number(formPindah!.no_kursi),
    }),
    onSuccess: async (r) => { setFormPindah(null); await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  // ── Modal Pengawas ──
  const [formPengawas, setFormPengawas] = useState<{ tanggal: string; id_sesi_ujian: string; id_ruang_ujian: string; id_guru: string } | null>(null);
  const simpanPengawas = useMutation({
    mutationFn: () => buatPengawasUjian({ id_periode_ujian: idPeriode, ...formPengawas! }),
    onSuccess: async (r) => { setFormPengawas(null); await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });
  const delPengawas = useMutation({
    mutationFn: (id: string) => hapusPengawasUjian(id),
    onSuccess: async (r) => { await segarkan(); dialog.sukses(r.message); },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const pilihPeriode = (id: string) => {
    const p = new URLSearchParams(params);
    if (id) p.set('id_periode', id); else p.delete('id_periode');
    setParams(p, { replace: true });
    setFilterRuang('');
    setFilterRombel('');
    setPagePeserta(1);
  };

  const klikGenerate = async () => {
    if (!periodeAktif) return;
    if (periodeAktif.status_penempatan === 'DRAFT') {
      const ya = await dialog.konfirmasi({
        pesan: `Generate ulang dengan strategi ${strategi}? Penempatan DRAFT yang ada akan ditimpa.`,
        tombol: 'Ya, Generate Ulang',
      });
      if (!ya) return;
    }
    gen.mutate();
  };

  const klikUmumkan = async () => {
    if (!periodeAktif) return;
    const ya = await dialog.konfirmasi({
      pesan: `Umumkan penempatan peserta ${periodeAktif.jenis_ujian}? Setelah diumumkan, generate massal dikunci (perubahan selanjutnya melalui Pindah manual) dan kartu ujian siap dicetak.`,
      tombol: 'Ya, Umumkan!',
    });
    if (ya) umumkan.mutate();
  };

  const bukaEditSesi = (s?: SesiUjianBaris) => setFormSesi(
    s
      ? { id: s.id, no_sesi: String(s.no_sesi), jam_mulai: s.jam_mulai, jam_selesai: s.jam_selesai }
      : { id: null, no_sesi: String(daftarSesi.length + 1), jam_mulai: '07:30', jam_selesai: '09:30' },
  );

  const bukaEditRuang = (r?: RuangUjianBaris) => setFormRuang(
    r
      ? { id: r.id, id_ruangan: r.id_ruangan, kapasitas_ujian: String(r.kapasitas_ujian), urutan: String(r.urutan) }
      : { id: null, id_ruangan: '', kapasitas_ujian: '20', urutan: String(daftarRuang.length + 1) },
  );

  const bukaEditJadwal = (j?: JadwalUjianBaris) => setFormJadwal(
    j
      ? {
          id: j.id, tanggal: j.tanggal, id_sesi_ujian: j.id_sesi_ujian, id_mata_pelajaran: j.id_mata_pelajaran,
          tingkat: j.tingkat, program_keahlian: j.program_keahlian ?? '',
        }
      : {
          id: null, tanggal: periodeAktif?.tgl_mulai ?? '', id_sesi_ujian: daftarSesi[0]?.id ?? '',
          id_mata_pelajaran: '', tingkat: daftarTingkat[0] ?? '', program_keahlian: '',
        },
  );

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 d-print-none">
        <h4 className="mb-0">Jadwal &amp; Penempatan Ujian</h4>
        {bolehPeriode && (
          <Link
            to={idPeriode ? `/admin/ujian/periode?id_periode=${encodeURIComponent(idPeriode)}` : '/admin/ujian/periode'}
            className="btn btn-sm btn-outline-secondary"
          >
            Kelola Periode
          </Link>
        )}
      </div>

      {periodeQ.isLoading ? <CSpinner size="sm" /> : periodeQ.isError ? (
        <CAlert color="danger">{pesanGalat(periodeQ.error)}</CAlert>
      ) : daftarPeriode.length === 0 ? (
        <CAlert color="info">
          Belum ada periode ujian.{' '}
          {bolehPeriode
            ? <Link to="/admin/ujian/periode" className="alert-link">Buat periode terlebih dahulu di menu Periode Ujian →</Link>
            : 'Hubungi Admin Jenjang untuk membuat periode ujian.'}
        </CAlert>
      ) : (
        <div className="d-print-none">
          <AlurKesiapanUjian
            periode={periodeAktif ?? null}
            jumlahSesi={daftarSesi.length}
            jumlahRuang={daftarRuang.length}
            tahapAktif={tab === 'penempatan' ? 'penempatan' : 'persiapan'}
          />

          {periodeAktif?.status_penempatan === 'DIUMUMKAN' && (
            <CAlert color="success" className="py-2 small d-flex justify-content-between align-items-center flex-wrap gap-2">
              <span>Penempatan peserta <strong>{periodeAktif.jenis_ujian}</strong> telah diumumkan dan siap dicetak.</span>
              {bolehCetakKartu && (
                <Link className="btn btn-sm btn-success" to={`/admin/ujian/kartu?id_periode=${encodeURIComponent(idPeriode)}`}>
                  Lanjut ke Cetak Kartu Ujian →
                </Link>
              )}
            </CAlert>
          )}

          <CCard className="mb-3">
            <CCardBody className="d-flex flex-wrap align-items-center gap-3">
              <label className="d-flex align-items-center gap-2 mb-0">
                Periode:
                <CFormSelect size="sm" value={idPeriode} onChange={(e) => pilihPeriode(e.target.value)} style={{ width: 'auto' }}>
                  {daftarPeriode.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nama_semester} · {p.jenis_ujian} ({tanggalIndonesia(p.tgl_mulai)} - {tanggalIndonesia(p.tgl_selesai)}){p.is_active ? ' · Aktif' : ''}
                    </option>
                  ))}
                </CFormSelect>
              </label>
              {periodeAktif && (
                <div className="d-flex flex-wrap gap-2 align-items-center small">
                  <CBadge color={periodeAktif.is_active ? 'success' : 'secondary'}>{periodeAktif.is_active ? 'Aktif' : 'Tidak aktif'}</CBadge>
                  <CBadge color={WARNA_PENEMPATAN[periodeAktif.status_penempatan]}>
                    Penempatan: {labelStatusPenempatan(periodeAktif.status_penempatan)}
                  </CBadge>
                  <span className="text-body-secondary">
                    {daftarSesi.length} sesi · {daftarRuang.length} ruang ({totalKapasitas} kursi) · {jumlahJadwalAkurat} jadwal
                  </span>
                </div>
              )}
            </CCardBody>
          </CCard>

          <CNav variant="tabs" className="mb-3">
            {([
              ['sesi', `1. Sesi (${daftarSesi.length})`],
              ['ruang', `2. Ruang (${daftarRuang.length})`],
              ['jadwal', `3. Jadwal (${jumlahJadwalAkurat})`],
              ['penempatan', `4. Penempatan Peserta (${totalPesertaRuang})`],
              ['pengawas', `5. Pengawas${pengawasQ.isSuccess ? ` (${daftarPengawas.length})` : ''}`],
            ] as const).map(([k, label]) => (
              <CNavItem key={k}>
                <CNavLink active={tab === k} role="button" onClick={() => gantiTab(k)}>{label}</CNavLink>
              </CNavItem>
            ))}
          </CNav>

          {tab === 'sesi' && (
            <PanelCard judul="Sesi Ujian" aksi={<CButton size="sm" color="primary" onClick={() => bukaEditSesi()}>Tambah Sesi</CButton>}>
              {sesiQ.isLoading ? <CSpinner size="sm" /> : daftarSesi.length === 0 ? (
                <p className="text-body-secondary mb-0">Belum ada sesi ujian. Tambahkan sesi (mis. Sesi 1: 07:30-09:30).</p>
              ) : (
                <CTable small hover responsive className="mb-0 align-middle">
                  <CTableHead><CTableRow><CTableHeaderCell>Sesi</CTableHeaderCell><CTableHeaderCell>Jam</CTableHeaderCell><CTableHeaderCell>Dipakai jadwal</CTableHeaderCell><CTableHeaderCell /></CTableRow></CTableHead>
                  <CTableBody>
                    {daftarSesi.map((s) => (
                      <CTableRow key={s.id}>
                        <CTableDataCell className="fw-semibold">Sesi {s.no_sesi}</CTableDataCell>
                        <CTableDataCell>{s.jam_mulai} - {s.jam_selesai}</CTableDataCell>
                        <CTableDataCell>{s.jumlah_jadwal} jadwal</CTableDataCell>
                        <CTableDataCell className="text-end text-nowrap">
                          <CButton size="sm" color="secondary" variant="outline" className="me-1" onClick={() => bukaEditSesi(s)}>Ubah</CButton>
                          <CButton size="sm" color="danger" variant="outline" disabled={s.jumlah_jadwal > 0 || delSesi.isPending}
                            onClick={() => void dialog.konfirmasi({ pesan: `Hapus Sesi ${s.no_sesi}?` }).then((ya) => ya && delSesi.mutate(s.id))}>Hapus</CButton>
                        </CTableDataCell>
                      </CTableRow>
                    ))}
                  </CTableBody>
                </CTable>
              )}
            </PanelCard>
          )}

          {tab === 'ruang' && (
            <PanelCard judul={`Ruang Ujian · Total kapasitas ${totalKapasitas} kursi`} aksi={<CButton size="sm" color="primary" onClick={() => bukaEditRuang()}>Tambah Ruang</CButton>}>
              {ruangQ.isLoading ? <CSpinner size="sm" /> : daftarRuang.length === 0 ? (
                <p className="text-body-secondary mb-0">Belum ada ruang ujian. Daftarkan ruangan yang dipakai untuk periode ini.</p>
              ) : (
                <CTable small hover responsive className="mb-0 align-middle">
                  <CTableHead>
                    <CTableRow>
                      <CTableHeaderCell>Urutan</CTableHeaderCell><CTableHeaderCell>Ruangan</CTableHeaderCell>
                      <CTableHeaderCell>Kapasitas Ujian</CTableHeaderCell><CTableHeaderCell>Peserta</CTableHeaderCell><CTableHeaderCell />
                    </CTableRow>
                  </CTableHead>
                  <CTableBody>
                    {daftarRuang.map((r) => (
                      <CTableRow key={r.id}>
                        <CTableDataCell>{r.urutan}</CTableDataCell>
                        <CTableDataCell><span className="fw-semibold">{r.kode_ruangan}</span> · {r.nama_ruangan}{r.lantai ? ` (Lt. ${r.lantai})` : ''}</CTableDataCell>
                        <CTableDataCell>{r.kapasitas_ujian}{r.kapasitas_ruangan !== null ? ` / ${r.kapasitas_ruangan}` : ''}</CTableDataCell>
                        <CTableDataCell>{r.jumlah_peserta}</CTableDataCell>
                        <CTableDataCell className="text-end text-nowrap">
                          <CButton size="sm" color="info" variant="outline" className="me-1" onClick={() => void bukaDaftarHadir(r.id)}>Daftar Hadir</CButton>
                          <CButton size="sm" color="secondary" variant="outline" className="me-1" onClick={() => bukaEditRuang(r)}>Ubah</CButton>
                          <CButton size="sm" color="danger" variant="outline" disabled={r.jumlah_peserta > 0 || delRuang.isPending}
                            onClick={() => void dialog.konfirmasi({ pesan: `Hapus ${r.nama_ruangan} dari ruang ujian?` }).then((ya) => ya && delRuang.mutate(r.id))}>Hapus</CButton>
                        </CTableDataCell>
                      </CTableRow>
                    ))}
                  </CTableBody>
                </CTable>
              )}
            </PanelCard>
          )}

          {tab === 'jadwal' && (
            <PanelCard
              judul="Jadwal Ujian"
              aksi={<CButton size="sm" color="primary" disabled={daftarSesi.length === 0} onClick={() => bukaEditJadwal()}>Tambah Jadwal</CButton>}
            >
              {daftarSesi.length === 0 && <CAlert color="warning">Tambahkan minimal satu Sesi Ujian dulu sebelum menyusun jadwal.</CAlert>}
              {jadwalQ.isLoading ? <CSpinner size="sm" /> : daftarJadwal.length === 0 ? (
                <p className="text-body-secondary mb-0">Belum ada jadwal ujian pada periode ini.</p>
              ) : (
                <CTable small hover responsive className="mb-0 align-middle">
                  <CTableHead>
                    <CTableRow>
                      <CTableHeaderCell>Tanggal</CTableHeaderCell><CTableHeaderCell>Sesi</CTableHeaderCell>
                      <CTableHeaderCell>Tingkat{smk ? ' / Peminatan' : ''}</CTableHeaderCell><CTableHeaderCell>Mata Pelajaran</CTableHeaderCell><CTableHeaderCell />
                    </CTableRow>
                  </CTableHead>
                  <CTableBody>
                    {daftarJadwal.map((j) => (
                      <CTableRow key={j.id}>
                        <CTableDataCell>{tanggalIndonesia(j.tanggal)}</CTableDataCell>
                        <CTableDataCell>Sesi {j.no_sesi} ({j.jam_mulai}-{j.jam_selesai})</CTableDataCell>
                        <CTableDataCell>Kelas {j.tingkat}{j.program_keahlian ? ` · ${j.program_keahlian}` : ''}</CTableDataCell>
                        <CTableDataCell><span className="fw-semibold">{j.nama_mapel}</span> <span className="small text-body-secondary">({j.kode_mapel})</span></CTableDataCell>
                        <CTableDataCell className="text-end text-nowrap">
                          <CButton size="sm" color="secondary" variant="outline" className="me-1" onClick={() => bukaEditJadwal(j)}>Ubah</CButton>
                          <CButton size="sm" color="danger" variant="outline" disabled={delJadwal.isPending}
                            onClick={() => void dialog.konfirmasi({ pesan: `Hapus jadwal ${j.nama_mapel} (${tanggalIndonesia(j.tanggal)})?` }).then((ya) => ya && delJadwal.mutate(j.id))}>Hapus</CButton>
                        </CTableDataCell>
                      </CTableRow>
                    ))}
                  </CTableBody>
                </CTable>
              )}
            </PanelCard>
          )}

          {tab === 'penempatan' && (
            <PanelCard
              judul="Penempatan Peserta Ujian"
              aksi={periodeAktif && (
                <div className="d-flex flex-wrap gap-2 align-items-center">
                  <CFormSelect size="sm" value={strategi} onChange={(e) => setStrategi(e.target.value as StrategiPenempatan)}
                    disabled={periodeAktif.status_penempatan === 'DIUMUMKAN'} style={{ width: 'auto' }} aria-label="Strategi penempatan">
                    {STRATEGI_PENEMPATAN_LIST.map((s) => <option key={s} value={s}>{s === 'CAMPUR' ? 'Campur antar rombel' : 'Berurutan per rombel'}</option>)}
                  </CFormSelect>
                  <CButton size="sm" color="primary" disabled={periodeAktif.status_penempatan === 'DIUMUMKAN' || daftarRuang.length === 0 || gen.isPending}
                    onClick={() => void klikGenerate()}>
                    {gen.isPending ? 'Memproses…' : 'Generate Penempatan'}
                  </CButton>
                  <CButton size="sm" color="success" disabled={periodeAktif.status_penempatan !== 'DRAFT' || umumkan.isPending}
                    onClick={() => void klikUmumkan()}>
                    {umumkan.isPending ? 'Mengumumkan…' : 'Umumkan'}
                  </CButton>
                </div>
              )}
            >
              {daftarRuang.length === 0 && <CAlert color="warning">Tambahkan Ruang Ujian terlebih dahulu sebelum generate penempatan.</CAlert>}
              <div className="d-flex flex-wrap gap-2 mb-3">
                <CFormSelect size="sm" value={filterRuang} onChange={(e) => { setFilterRuang(e.target.value); setPagePeserta(1); }} style={{ width: 'auto' }}>
                  <option value="">Semua ruang</option>
                  {daftarRuang.map((r) => <option key={r.id} value={r.id}>{r.kode_ruangan} · {r.nama_ruangan}</option>)}
                </CFormSelect>
                <CFormSelect size="sm" value={filterRombel} onChange={(e) => { setFilterRombel(e.target.value); setPagePeserta(1); }} style={{ width: 'auto' }}>
                  <option value="">Semua rombel</option>
                  {daftarRombel.map((r) => <option key={r.id} value={r.id}>{r.nama_rombel}</option>)}
                </CFormSelect>
                <CFormInput size="sm" placeholder="Cari nama, NIS, atau no. peserta" value={cariPeserta}
                  onChange={(e) => { setCariPeserta(e.target.value); setPagePeserta(1); }} style={{ width: 240 }} />
              </div>
              {penempatanQ.isLoading ? <CSpinner size="sm" /> : penempatanQ.isError ? (
                <CAlert color="danger">{pesanGalat(penempatanQ.error)}</CAlert>
              ) : (penempatanQ.data?.data.length ?? 0) === 0 ? (
                <p className="text-body-secondary mb-0">Belum ada peserta ujian ditempatkan. Klik Generate Penempatan.</p>
              ) : (
                <>
                  <CTable small hover responsive className="mb-2 align-middle">
                    <CTableHead>
                      <CTableRow>
                        <CTableHeaderCell>No. Peserta</CTableHeaderCell><CTableHeaderCell>Nama Siswa</CTableHeaderCell>
                        <CTableHeaderCell>Rombel</CTableHeaderCell><CTableHeaderCell>Ruang</CTableHeaderCell>
                        <CTableHeaderCell>Kursi</CTableHeaderCell><CTableHeaderCell />
                      </CTableRow>
                    </CTableHead>
                    <CTableBody>
                      {(penempatanQ.data?.data ?? []).map((p) => (
                        <CTableRow key={p.id}>
                          <CTableDataCell className="fw-semibold text-nowrap">{p.no_peserta}</CTableDataCell>
                          <CTableDataCell>{p.nama_lengkap} <span className="small text-body-secondary">({p.nis ?? '-'})</span></CTableDataCell>
                          <CTableDataCell>{p.nama_rombel ?? '-'}</CTableDataCell>
                          <CTableDataCell>{p.kode_ruangan} · {p.nama_ruangan}</CTableDataCell>
                          <CTableDataCell>{p.no_kursi}</CTableDataCell>
                          <CTableDataCell className="text-end">
                            <CButton size="sm" color="secondary" variant="outline"
                              onClick={() => setFormPindah({ peserta: p, id_ruang_ujian: p.id_ruang_ujian, no_kursi: String(p.no_kursi) })}>
                              Pindah
                            </CButton>
                          </CTableDataCell>
                        </CTableRow>
                      ))}
                    </CTableBody>
                  </CTable>
                  {penempatanQ.data?.meta && penempatanQ.data.meta.total_pages > 1 && (
                    <div className="d-flex justify-content-between align-items-center small">
                      <span className="text-body-secondary">Halaman {penempatanQ.data.meta.page} dari {penempatanQ.data.meta.total_pages} ({penempatanQ.data.meta.total} peserta)</span>
                      <div className="d-flex gap-1">
                        <CButton size="sm" color="secondary" variant="outline" disabled={pagePeserta <= 1} onClick={() => setPagePeserta((x) => x - 1)}>Sebelumnya</CButton>
                        <CButton size="sm" color="secondary" variant="outline" disabled={pagePeserta >= penempatanQ.data.meta.total_pages} onClick={() => setPagePeserta((x) => x + 1)}>Berikutnya</CButton>
                      </div>
                    </div>
                  )}
                </>
              )}
            </PanelCard>
          )}

          {tab === 'pengawas' && (
            <PanelCard
              judul="Pengawas Ujian"
              aksi={
                <CButton size="sm" color="primary" disabled={daftarSesi.length === 0 || daftarRuang.length === 0}
                  onClick={() => setFormPengawas({ tanggal: periodeAktif?.tgl_mulai ?? '', id_sesi_ujian: daftarSesi[0]?.id ?? '', id_ruang_ujian: daftarRuang[0]?.id ?? '', id_guru: '' })}>
                  Tambah Pengawas
                </CButton>
              }
            >
              {pengawasQ.isLoading ? <CSpinner size="sm" /> : daftarPengawas.length === 0 ? (
                <p className="text-body-secondary mb-0">Belum ada jadwal pengawas pada periode ini.</p>
              ) : (
                <CTable small hover responsive className="mb-0 align-middle">
                  <CTableHead>
                    <CTableRow>
                      <CTableHeaderCell>Tanggal</CTableHeaderCell><CTableHeaderCell>Sesi</CTableHeaderCell>
                      <CTableHeaderCell>Ruang</CTableHeaderCell><CTableHeaderCell>Guru Pengawas</CTableHeaderCell><CTableHeaderCell />
                    </CTableRow>
                  </CTableHead>
                  <CTableBody>
                    {daftarPengawas.map((p) => (
                      <CTableRow key={p.id}>
                        <CTableDataCell>{tanggalIndonesia(p.tanggal)}</CTableDataCell>
                        <CTableDataCell>Sesi {p.no_sesi} ({p.jam_mulai}-{p.jam_selesai})</CTableDataCell>
                        <CTableDataCell>{p.kode_ruangan} · {p.nama_ruangan}</CTableDataCell>
                        <CTableDataCell>{p.nama_guru}</CTableDataCell>
                        <CTableDataCell className="text-end">
                          <CButton size="sm" color="danger" variant="outline" disabled={delPengawas.isPending}
                            onClick={() => void dialog.konfirmasi({ pesan: `Hapus pengawas ${p.nama_guru}?` }).then((ya) => ya && delPengawas.mutate(p.id))}>Hapus</CButton>
                        </CTableDataCell>
                      </CTableRow>
                    ))}
                  </CTableBody>
                </CTable>
              )}
            </PanelCard>
          )}
        </div>
      )}

      {/* Modal Sesi */}
      <CModal visible={formSesi !== null} onClose={() => setFormSesi(null)} alignment="center">
        <CModalHeader><CModalTitle>{formSesi?.id ? 'Ubah' : 'Tambah'} Sesi Ujian</CModalTitle></CModalHeader>
        {formSesi && (
          <CModalBody>
            <CFormLabel htmlFor="sesi-no">Nomor Sesi</CFormLabel>
            <CFormInput id="sesi-no" type="number" min={1} max={20} value={formSesi.no_sesi} onChange={(e) => setFormSesi({ ...formSesi, no_sesi: e.target.value })} className="mb-2" />
            <div className="d-flex gap-2">
              <div className="flex-fill">
                <CFormLabel htmlFor="sesi-mulai">Jam Mulai</CFormLabel>
                <CFormInput id="sesi-mulai" type="time" value={formSesi.jam_mulai} onChange={(e) => setFormSesi({ ...formSesi, jam_mulai: e.target.value })} />
              </div>
              <div className="flex-fill">
                <CFormLabel htmlFor="sesi-selesai">Jam Selesai</CFormLabel>
                <CFormInput id="sesi-selesai" type="time" value={formSesi.jam_selesai} onChange={(e) => setFormSesi({ ...formSesi, jam_selesai: e.target.value })} />
              </div>
            </div>
          </CModalBody>
        )}
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setFormSesi(null)}>Batal</CButton>
          <CButton color="primary" disabled={simpanSesi.isPending || !formSesi?.jam_mulai || !formSesi?.jam_selesai} onClick={() => simpanSesi.mutate()}>Simpan</CButton>
        </CModalFooter>
      </CModal>

      {/* Modal Ruang */}
      <CModal visible={formRuang !== null} onClose={() => setFormRuang(null)} alignment="center">
        <CModalHeader><CModalTitle>{formRuang?.id ? 'Ubah' : 'Tambah'} Ruang Ujian</CModalTitle></CModalHeader>
        {formRuang && (
          <CModalBody>
            <CFormLabel htmlFor="ruang-master">Ruangan</CFormLabel>
            <CFormSelect id="ruang-master" value={formRuang.id_ruangan} disabled={formRuang.id !== null} className="mb-2"
              onChange={(e) => {
                const dipilih = ruanganMaster.find((x) => x.id === e.target.value);
                setFormRuang({ ...formRuang, id_ruangan: e.target.value, kapasitas_ujian: dipilih?.kapasitas ? String(dipilih.kapasitas) : formRuang.kapasitas_ujian });
              }}>
              <option value="">Pilih ruangan…</option>
              {ruanganMaster.map((r) => {
                const sudahAda = formRuang.id === null && ruangTerdaftarSet.has(r.id);
                return (
                  <option key={r.id} value={r.id} disabled={sudahAda}>
                    {r.kode_ruangan} · {r.nama_ruangan}{r.kapasitas ? ` (kapasitas ${r.kapasitas})` : ''}{sudahAda ? ' - sudah terdaftar' : ''}
                  </option>
                );
              })}
            </CFormSelect>
            <div className="d-flex gap-2">
              <div className="flex-fill">
                <CFormLabel htmlFor="ruang-kapasitas">Kapasitas Ujian</CFormLabel>
                <CFormInput id="ruang-kapasitas" type="number" min={1} max={500} value={formRuang.kapasitas_ujian} onChange={(e) => setFormRuang({ ...formRuang, kapasitas_ujian: e.target.value })} />
              </div>
              <div className="flex-fill">
                <CFormLabel htmlFor="ruang-urutan">Urutan</CFormLabel>
                <CFormInput id="ruang-urutan" type="number" min={1} max={999} value={formRuang.urutan} onChange={(e) => setFormRuang({ ...formRuang, urutan: e.target.value })} />
              </div>
            </div>
          </CModalBody>
        )}
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setFormRuang(null)}>Batal</CButton>
          <CButton color="primary" disabled={simpanRuang.isPending || !formRuang?.id_ruangan} onClick={() => simpanRuang.mutate()}>Simpan</CButton>
        </CModalFooter>
      </CModal>

      {/* Modal Jadwal */}
      <CModal visible={formJadwal !== null} onClose={() => setFormJadwal(null)} alignment="center">
        <CModalHeader><CModalTitle>{formJadwal?.id ? 'Ubah' : 'Tambah'} Jadwal Ujian</CModalTitle></CModalHeader>
        {formJadwal && (
          <CModalBody>
            <div className="d-flex gap-2 mb-2">
              <div className="flex-fill">
                <CFormLabel htmlFor="ju-tanggal">Tanggal</CFormLabel>
                <CFormInput id="ju-tanggal" type="date" min={periodeAktif?.tgl_mulai} max={periodeAktif?.tgl_selesai}
                  value={formJadwal.tanggal} onChange={(e) => setFormJadwal({ ...formJadwal, tanggal: e.target.value })} />
              </div>
              <div className="flex-fill">
                <CFormLabel htmlFor="ju-sesi">Sesi</CFormLabel>
                <CFormSelect id="ju-sesi" value={formJadwal.id_sesi_ujian} onChange={(e) => setFormJadwal({ ...formJadwal, id_sesi_ujian: e.target.value })}>
                  {daftarSesi.map((s) => <option key={s.id} value={s.id}>Sesi {s.no_sesi} ({s.jam_mulai}-{s.jam_selesai})</option>)}
                </CFormSelect>
              </div>
            </div>
            <div className="d-flex gap-2 mb-2">
              <div className="flex-fill">
                <CFormLabel htmlFor="ju-tingkat">Tingkat</CFormLabel>
                <CFormSelect id="ju-tingkat" value={formJadwal.tingkat} onChange={(e) => setFormJadwal({ ...formJadwal, tingkat: e.target.value })}>
                  {daftarTingkat.map((t) => <option key={t} value={t}>Kelas {t}</option>)}
                </CFormSelect>
              </div>
              {smk && (
                <div className="flex-fill">
                  <CFormLabel htmlFor="ju-peminatan">Program Keahlian</CFormLabel>
                  <CFormInput id="ju-peminatan" placeholder="Mis. TKR, AKL" value={formJadwal.program_keahlian}
                    onChange={(e) => setFormJadwal({ ...formJadwal, program_keahlian: e.target.value })} />
                </div>
              )}
            </div>
            <CFormLabel htmlFor="ju-mapel">Mata Pelajaran</CFormLabel>
            <CFormSelect id="ju-mapel" value={formJadwal.id_mata_pelajaran} onChange={(e) => setFormJadwal({ ...formJadwal, id_mata_pelajaran: e.target.value })}>
              <option value="">Pilih mata pelajaran…</option>
              {daftarMapel.map((m) => <option key={m.id} value={m.id}>{m.kode_mapel} · {m.nama_mapel}</option>)}
            </CFormSelect>
          </CModalBody>
        )}
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setFormJadwal(null)}>Batal</CButton>
          <CButton color="primary" disabled={simpanJadwal.isPending || !formJadwal?.id_mata_pelajaran || !formJadwal?.tanggal} onClick={() => simpanJadwal.mutate()}>Simpan</CButton>
        </CModalFooter>
      </CModal>

      {/* Modal Pindah Peserta */}
      <CModal visible={formPindah !== null} onClose={() => setFormPindah(null)} alignment="center">
        <CModalHeader><CModalTitle>Pindah Peserta · {formPindah?.peserta.nama_lengkap}</CModalTitle></CModalHeader>
        {formPindah && (
          <CModalBody>
            <p className="small text-body-secondary mb-2">No. Peserta: <strong>{formPindah.peserta.no_peserta}</strong></p>
            <CFormLabel htmlFor="pindah-ruang">Ruang Tujuan</CFormLabel>
            <CFormSelect id="pindah-ruang" value={formPindah.id_ruang_ujian} className="mb-2"
              onChange={(e) => setFormPindah({ ...formPindah, id_ruang_ujian: e.target.value })}>
              {daftarRuang.map((r) => <option key={r.id} value={r.id}>{r.kode_ruangan} · {r.nama_ruangan} (kapasitas {r.kapasitas_ujian})</option>)}
            </CFormSelect>
            <CFormLabel htmlFor="pindah-kursi">Nomor Kursi</CFormLabel>
            <CFormInput id="pindah-kursi" type="number" min={1} max={500} value={formPindah.no_kursi}
              onChange={(e) => setFormPindah({ ...formPindah, no_kursi: e.target.value })} />
          </CModalBody>
        )}
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setFormPindah(null)}>Batal</CButton>
          <CButton color="primary" disabled={pindah.isPending || !formPindah?.no_kursi} onClick={() => pindah.mutate()}>Simpan</CButton>
        </CModalFooter>
      </CModal>

      {/* Modal Pengawas */}
      <CModal visible={formPengawas !== null} onClose={() => setFormPengawas(null)} alignment="center">
        <CModalHeader><CModalTitle>Tambah Pengawas Ujian</CModalTitle></CModalHeader>
        {formPengawas && (
          <CModalBody>
            <div className="d-flex gap-2 mb-2">
              <div className="flex-fill">
                <CFormLabel htmlFor="pw-tanggal">Tanggal</CFormLabel>
                <CFormInput id="pw-tanggal" type="date" min={periodeAktif?.tgl_mulai} max={periodeAktif?.tgl_selesai}
                  value={formPengawas.tanggal} onChange={(e) => setFormPengawas({ ...formPengawas, tanggal: e.target.value })} />
              </div>
              <div className="flex-fill">
                <CFormLabel htmlFor="pw-sesi">Sesi</CFormLabel>
                <CFormSelect id="pw-sesi" value={formPengawas.id_sesi_ujian} onChange={(e) => setFormPengawas({ ...formPengawas, id_sesi_ujian: e.target.value })}>
                  {daftarSesi.map((s) => <option key={s.id} value={s.id}>Sesi {s.no_sesi} ({s.jam_mulai}-{s.jam_selesai})</option>)}
                </CFormSelect>
              </div>
            </div>
            <CFormLabel htmlFor="pw-ruang">Ruang Ujian</CFormLabel>
            <CFormSelect id="pw-ruang" value={formPengawas.id_ruang_ujian} className="mb-2"
              onChange={(e) => setFormPengawas({ ...formPengawas, id_ruang_ujian: e.target.value })}>
              {daftarRuang.map((r) => <option key={r.id} value={r.id}>{r.kode_ruangan} · {r.nama_ruangan}</option>)}
            </CFormSelect>
            <CFormLabel htmlFor="pw-guru">Guru Pengawas</CFormLabel>
            <CFormSelect id="pw-guru" value={formPengawas.id_guru} onChange={(e) => setFormPengawas({ ...formPengawas, id_guru: e.target.value })}>
              <option value="">Pilih guru…</option>
              {daftarGuru.map((g) => <option key={g.id} value={g.id}>{g.nama_lengkap}</option>)}
            </CFormSelect>
          </CModalBody>
        )}
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setFormPengawas(null)}>Batal</CButton>
          <CButton color="primary" disabled={simpanPengawas.isPending || !formPengawas?.id_guru || !formPengawas?.tanggal} onClick={() => simpanPengawas.mutate()}>Simpan</CButton>
        </CModalFooter>
      </CModal>

      {/* Modal Daftar Hadir Ruang */}
      <CModal visible={hadir !== null} onClose={() => setHadir(null)} size="lg" alignment="center" className="d-print-none">
        <CModalHeader><CModalTitle>Daftar Hadir · {hadir?.ruang.kode_ruangan} {hadir?.ruang.nama_ruangan}</CModalTitle></CModalHeader>
        <CModalBody>
          {hadir && (
            <>
              <p className="small text-body-secondary mb-2">
                {hadir.periode.jenis_ujian} ({tanggalIndonesia(hadir.periode.tgl_mulai)} - {tanggalIndonesia(hadir.periode.tgl_selesai)}) · {hadir.peserta.length} peserta
              </p>
              {hadir.peserta.length === 0 ? <p className="text-body-secondary mb-0">Belum ada peserta di ruang ini.</p> : (
                <CTable small bordered className="mb-0 align-middle">
                  <CTableHead>
                    <CTableRow>
                      <CTableHeaderCell style={{ width: 60 }}>Kursi</CTableHeaderCell>
                      <CTableHeaderCell>No. Peserta</CTableHeaderCell>
                      <CTableHeaderCell>Nama Siswa</CTableHeaderCell>
                      <CTableHeaderCell>Rombel</CTableHeaderCell>
                      <CTableHeaderCell style={{ width: 120 }}>Paraf</CTableHeaderCell>
                    </CTableRow>
                  </CTableHead>
                  <CTableBody>
                    {hadir.peserta.map((p) => (
                      <CTableRow key={p.id}>
                        <CTableDataCell className="text-center">{p.no_kursi}</CTableDataCell>
                        <CTableDataCell className="text-nowrap">{p.no_peserta}</CTableDataCell>
                        <CTableDataCell>{p.nama_lengkap}</CTableDataCell>
                        <CTableDataCell>{p.nama_rombel ?? '-'}</CTableDataCell>
                        <CTableDataCell />
                      </CTableRow>
                    ))}
                  </CTableBody>
                </CTable>
              )}
            </>
          )}
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setHadir(null)}>Tutup</CButton>
          <CButton color="primary" disabled={!hadir || hadir.peserta.length === 0} onClick={() => window.print()}>
            Cetak Daftar Hadir
          </CButton>
        </CModalFooter>
      </CModal>

      {hadir && hadir.peserta.length > 0 && (
        <div className="d-none d-print-block">
          <h5 className="mb-1">DAFTAR HADIR PESERTA UJIAN · {hadir.ruang.kode_ruangan} {hadir.ruang.nama_ruangan}</h5>
          <p className="small mb-2">
            {hadir.periode.jenis_ujian} ({tanggalIndonesia(hadir.periode.tgl_mulai)} - {tanggalIndonesia(hadir.periode.tgl_selesai)}) · {hadir.peserta.length} peserta
          </p>
          <CTable small bordered className="mb-0 align-middle">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell style={{ width: 56 }}>Kursi</CTableHeaderCell>
                <CTableHeaderCell>No. Peserta</CTableHeaderCell>
                <CTableHeaderCell>Nama Siswa</CTableHeaderCell>
                <CTableHeaderCell>Rombel</CTableHeaderCell>
                <CTableHeaderCell style={{ width: 120 }}>Paraf</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {hadir.peserta.map((p) => (
                <CTableRow key={p.id}>
                  <CTableDataCell className="text-center">{p.no_kursi}</CTableDataCell>
                  <CTableDataCell className="text-nowrap">{p.no_peserta}</CTableDataCell>
                  <CTableDataCell>{p.nama_lengkap}</CTableDataCell>
                  <CTableDataCell>{p.nama_rombel ?? '-'}</CTableDataCell>
                  <CTableDataCell />
                </CTableRow>
              ))}
            </CTableBody>
          </CTable>
        </div>
      )}
    </>
  );
}
