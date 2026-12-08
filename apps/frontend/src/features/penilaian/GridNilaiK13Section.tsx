import { cilPencil } from '@coreui/icons';
import CIcon from '@coreui/icons-react';
import {
  CAlert, CBadge, CButton, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CNav, CNavItem, CNavLink, CSpinner,
  CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import {
  JENIS_K13_KETERAMPILAN_LIST, JENIS_K13_PENGETAHUAN_LIST, JENIS_RAPOR_LIST,
  type AspekK13, type HitungRaporHasil, type JenisK13Keterampilan, type JenisRapor, type KolomK13, type SelNilai,
} from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { host } from '../../app/host';
import { useDialog } from '../../components/ui/Dialogs';
import { PanelCard } from '../../components/ui/PanelCard';
import { hasRole } from '../../lib/access';
import { ApiError } from '../../lib/api-client';
import { useSesi } from '../auth/sesi';
import { daftarPeriodeInput, gridK13, hapusKolomK13, hitungRapor, simpanK13 } from './api';
import { BannerPeriodeInput } from './BannerPeriodeInput';
import { GridNilai, type KolomGrid } from './GridNilai';
import { useJagaPerubahan } from './jaga-perubahan';
import { ModalAlasanOverride } from './ModalAlasanOverride';
import { ModalCapaianMapel } from './ModalCapaianMapel';
import {
  adaGalat, bacaNilai, buangDraf, hitungPratinjauK13, keItem, kunciSel, kunciTersimpan, ringkasHitung, selBerubah, selKonflik,
  tambahBanyakKolomK13, tambahKolomK13, type PetaDraf,
} from './nilai';
import { jenisPeriodeK13, NAMA_JENIS_PERIODE, periodeTertutup } from './periode';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

const INFO_KET: Record<JenisK13Keterampilan, { label: string; kode: string; deskripsi: string }> = {
  PRAKTIK: { label: 'Praktik', kode: 'PRK', deskripsi: 'Unjuk kerja, praktikum, atau demonstrasi keterampilan langsung' },
  PRODUK: { label: 'Produk', kode: 'PRD', deskripsi: 'Pembuatan hasil karya nyata, benda, atau produk buatan siswa' },
  PROYEK: { label: 'Proyek', kode: 'PRY', deskripsi: 'Tugas investigasi, perencanaan, dan pelaporan jangka waktu tertentu' },
  PORTOFOLIO: { label: 'Portofolio', kode: 'PRT', deskripsi: 'Kumpulan karya atau dokumen terbaik siswa selama satu semester' },
};

const RENCANA_KOSONG: Record<JenisK13Keterampilan, number> = {
  PRAKTIK: 0, PRODUK: 0, PROYEK: 0, PORTOFOLIO: 0,
};

type AksiOverrideK13 =
  | { jenis: 'simpan' }
  | { jenis: 'hitung' }
  | { jenis: 'simpan_hitung' }
  | { jenis: 'hapus_kolom'; kolom: KolomK13 };

/**
 * ADM-19 Varian Kurikulum 2013 (`GET/PUT /penilaian/k13/grid`, `POST /penilaian/k13/hapus-kolom`).
 * Mendukung Grid Pro (2D paste, panah 4 arah, sticky, Ctrl+S), mode baca-saja proaktif, hapus kolom server/sesi,
 * slot urutan terkecil `1..20` (`AUD-08`), 1-klik "Simpan & Hitung", dan modal Edit Capaian Kompetensi.
 */
export function GridNilaiK13Section(p: { idPengampu: string; onPerubahanChange?: (jumlah: number) => void }) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const adalahAdmin = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const bolehTulis = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'GURU', 'WALI_KELAS'], host.jenjang);
  const bolehAturBobot = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'], host.jenjang);
  const bolehBukaRapor = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WALI_KELAS', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'], host.jenjang);

  const [aspekAktif, setAspekAktif] = useState<AspekK13>('PENGETAHUAN');
  const [modalKolomKet, setModalKolomKet] = useState(false);
  const [rencanaKet, setRencanaKet] = useState<Record<JenisK13Keterampilan, number>>(RENCANA_KOSONG);
  const [kolomTambahan, setKolomTambahan] = useState<KolomK13[]>([]);
  const [draf, setDraf] = useState<PetaDraf>({});
  const [konflik, setKonflik] = useState<Set<string>>(new Set());
  const [jenisRapor, setJenisRapor] = useState<JenisRapor>('SAS');
  const [hasilHitung, setHasilHitung] = useState<HitungRaporHasil | null>(null);
  const [overrideAksi, setOverrideAksi] = useState<AksiOverrideK13 | null>(null);
  const [kolomHapusTarget, setKolomHapusTarget] = useState<KolomK13 | null>(null);
  const [bukaCapaian, setBukaCapaian] = useState(false);
  const [perluHitungUlang, setPerluHitungUlang] = useState(false);

  const q = useQuery({
    queryKey: [jenjang, 'penilaian', 'k13', p.idPengampu],
    queryFn: () => gridK13(p.idPengampu),
    enabled: p.idPengampu !== '',
    retry: false,
  });
  const grid = q.data?.data;

  const periodeQ = useQuery({
    queryKey: [jenjang, 'penilaian', 'periode-input', grid?.pengampu.id_semester ?? ''],
    queryFn: () => daftarPeriodeInput(grid!.pengampu.id_semester),
    enabled: Boolean(grid?.pengampu.id_semester),
    retry: false,
  });
  const daftarPeriode = useMemo(() => periodeQ.data?.data ?? [], [periodeQ.data]);

  useEffect(() => {
    setDraf({});
    setKonflik(new Set());
    setKolomTambahan([]);
    setHasilHitung(null);
    setPerluHitungUlang(false);
  }, [p.idPengampu]);

  const kolomServerSet = useMemo(() => new Set((grid?.kolom ?? []).map((c) => c.kunci)), [grid?.kolom]);

  const semuaKolom = useMemo(() => {
    const dasar = grid?.kolom ?? [];
    const ada = new Set(dasar.map((c) => c.kunci));
    const ekstra = kolomTambahan.filter((c) => !ada.has(c.kunci));
    const gabung = [...dasar, ...ekstra];
    const urutJenis: Record<string, number> = {
      HARIAN: 1, PTS: 2, PAS: 3, PRAKTIK: 1, PRODUK: 2, PROYEK: 3, PORTOFOLIO: 4,
    };
    return gabung.sort(
      (a, b) => (a.aspek === b.aspek ? 0 : a.aspek === 'PENGETAHUAN' ? -1 : 1)
        || (urutJenis[a.jenis] ?? 9) - (urutJenis[b.jenis] ?? 9)
        || a.urutan - b.urutan,
    );
  }, [grid?.kolom, kolomTambahan]);

  const kolomPer = useMemo(() => new Map(semuaKolom.map((c) => [c.kunci, c])), [semuaKolom]);
  const kolomPengetahuan = useMemo(() => semuaKolom.filter((c) => c.aspek === 'PENGETAHUAN'), [semuaKolom]);
  const kolomKeterampilan = useMemo(() => semuaKolom.filter((c) => c.aspek === 'KETERAMPILAN'), [semuaKolom]);

  const server = useMemo(() => {
    const peta = new Map<string, SelNilai>();
    for (const b of grid?.baris ?? []) for (const [kol, s] of Object.entries(b.sel)) peta.set(kunciSel(b.id_siswa, kol), s);
    return peta;
  }, [grid]);
  const ambilServer = useCallback((k: string) => server.get(k), [server]);

  const berubah = useMemo(() => selBerubah(draf, ambilServer), [draf, ambilServer]);
  const galat = useMemo(() => adaGalat(draf), [draf]);
  useJagaPerubahan(berubah.length > 0);
  useEffect(() => { p.onPerubahanChange?.(berubah.length); }, [berubah.length, p.onPerubahanChange]);

  const kolomTerkunci = useMemo(() => {
    const set = new Set<string>();
    if (!grid || adalahAdmin) return set;
    for (const c of semuaKolom) {
      if (periodeTertutup(daftarPeriode, jenisPeriodeK13(c.jenis), grid.pengampu.id_semester, grid.pengampu.id_rombel)) {
        set.add(c.kunci);
      }
    }
    return set;
  }, [grid, adalahAdmin, semuaKolom, daftarPeriode]);

  const bacaSaja = !bolehTulis || (semuaKolom.length > 0 && kolomTerkunci.size === semuaKolom.length);
  const alasanKolomTerkunci = useCallback((kunciKol: string): string | undefined => {
    if (!bolehTulis) return 'Peran Anda hanya memiliki akses baca pada halaman ini';
    if (!kolomTerkunci.has(kunciKol)) return undefined;
    const c = kolomPer.get(kunciKol);
    const jenisP = c ? jenisPeriodeK13(c.jenis) : 'HARIAN';
    return `Periode ${NAMA_JENIS_PERIODE[jenisP]} sedang ditutup`;
  }, [bolehTulis, kolomTerkunci, kolomPer]);

  const stsTertutup = Boolean(grid && periodeTertutup(daftarPeriode, 'STS', grid.pengampu.id_semester, grid.pengampu.id_rombel));
  const sasTertutup = Boolean(grid && periodeTertutup(daftarPeriode, 'SAS', grid.pengampu.id_semester, grid.pengampu.id_rombel));

  const bangunItems = useCallback(() => keItem(draf, berubah).flatMap((i) => {
    const kol = kolomPer.get(i.kolom);
    if (!kol) return [];
    return [{ id_siswa: i.id_siswa, aspek: kol.aspek, jenis: kol.jenis, urutan: kol.urutan, nilai: i.nilai, versi: i.versi }];
  }), [draf, berubah, kolomPer]);

  const simpan = useMutation({
    mutationFn: (alasan?: string) => simpanK13(p.idPengampu, bangunItems(), alasan),
    onSuccess: async (r) => {
      setDraf((d) => buangDraf(d, kunciTersimpan(r.data.sel)));
      setKonflik(new Set());
      await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'k13', p.idPengampu] });
      dialog.sukses(r.message);
    },
    onError: async (e) => {
      if (e instanceof ApiError && e.status === 409) {
        const sel = selKonflik(e.errors);
        setKonflik(sel);
        setDraf((d) => buangDraf(d, sel));
      }
      if (e instanceof ApiError && (e.status === 409 || e.status === 423)) {
        await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'k13', p.idPengampu] });
      }
      dialog.gagal(pesanGalat(e));
    },
  });

  const hitung = useMutation({
    mutationFn: (alasan?: string) => hitungRapor(p.idPengampu, jenisRapor, alasan),
    onSuccess: (r) => {
      setHasilHitung(r.data);
      setPerluHitungUlang(false);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const simpanDanHitung = useMutation({
    mutationFn: async (alasan?: string) => {
      if (berubah.length > 0) {
        const rSimpan = await simpanK13(p.idPengampu, bangunItems(), alasan);
        setDraf((d) => buangDraf(d, kunciTersimpan(rSimpan.data.sel)));
        setKonflik(new Set());
        await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'k13', p.idPengampu] });
      }
      return hitungRapor(p.idPengampu, jenisRapor, alasan);
    },
    onSuccess: (r) => {
      setHasilHitung(r.data);
      setPerluHitungUlang(false);
      dialog.sukses('Nilai K13 disimpan dan rapor berhasil dihitung');
    },
    onError: async (e) => {
      if (e instanceof ApiError && e.status === 409) {
        const sel = selKonflik(e.errors);
        setKonflik(sel);
        setDraf((d) => buangDraf(d, sel));
        await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'k13', p.idPengampu] });
      }
      dialog.gagal(pesanGalat(e));
    },
  });

  const hapusKolomMut = useMutation({
    mutationFn: (opsi: { kolom: KolomK13; alasan?: string }) => hapusKolomK13({
      id_pengampu: p.idPengampu,
      aspek: opsi.kolom.aspek,
      jenis: opsi.kolom.jenis,
      urutan: opsi.kolom.urutan,
      ...(opsi.alasan ? { alasan_override: opsi.alasan } : {}),
    }),
    onSuccess: async (r, vars) => {
      setKolomHapusTarget(null);
      setDraf((prev) => {
        const hapusKunci = Object.keys(prev).filter((k) => k.endsWith(`|${vars.kolom.kunci}`));
        return buangDraf(prev, hapusKunci);
      });
      setKolomTambahan((prev) => prev.filter((c) => c.kunci !== vars.kolom.kunci));
      setPerluHitungUlang(true);
      await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'k13', p.idPengampu] });
      const info = `${r.data.terhapus} nilai pada ${vars.kolom.kode} dihapus${r.data.dilewati_terkunci > 0 ? ` · ${r.data.dilewati_terkunci} siswa terkunci dilewati` : ''}`;
      dialog.sukses(`${info}. Jalankan "Hitung nilai rapor" agar nilai rapor diperbarui.`);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const adaPerubahanPeriodeTutup = useCallback(() => {
    if (!grid || !adalahAdmin) return false;
    return berubah.some((k) => {
      const kol = kolomPer.get(k.slice(k.indexOf('|') + 1));
      if (!kol) return false;
      return periodeTertutup(daftarPeriode, jenisPeriodeK13(kol.jenis), grid.pengampu.id_semester, grid.pengampu.id_rombel);
    });
  }, [grid, adalahAdmin, berubah, kolomPer, daftarPeriode]);

  const klikSimpan = useCallback(() => {
    if (berubah.length === 0 || galat || simpan.isPending || bacaSaja) return;
    if (adaPerubahanPeriodeTutup()) { setOverrideAksi({ jenis: 'simpan' }); return; }
    simpan.mutate(undefined);
  }, [berubah.length, galat, simpan, bacaSaja, adaPerubahanPeriodeTutup]);

  const klikHitung = () => {
    if (grid && adalahAdmin && periodeTertutup(daftarPeriode, jenisRapor, grid.pengampu.id_semester, grid.pengampu.id_rombel)) {
      setOverrideAksi({ jenis: 'hitung' });
      return;
    }
    hitung.mutate(undefined);
  };

  const klikSimpanDanHitung = () => {
    if (galat || simpanDanHitung.isPending || bacaSaja) return;
    const hitungTutup = Boolean(grid && adalahAdmin && periodeTertutup(daftarPeriode, jenisRapor, grid.pengampu.id_semester, grid.pengampu.id_rombel));
    if (adaPerubahanPeriodeTutup() || hitungTutup) {
      setOverrideAksi({ jenis: 'simpan_hitung' });
      return;
    }
    simpanDanHitung.mutate(undefined);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (berubah.length > 0 && !galat && !simpan.isPending && !bacaSaja) {
          e.preventDefault();
          klikSimpan();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [berubah.length, galat, simpan.isPending, bacaSaja, klikSimpan]);

  const tambahPh = () => {
    const baru = tambahKolomK13(semuaKolom, 'PENGETAHUAN', 'HARIAN');
    if (!baru) { dialog.gagal('Maksimal 20 kolom Penilaian Harian'); return; }
    setKolomTambahan((prev) => [...prev, baru]);
  };

  const bukaModalKolomKet = () => {
    setRencanaKet({ ...RENCANA_KOSONG });
    setModalKolomKet(true);
  };

  const ubahJumlahKet = (jenis: JenisK13Keterampilan, delta: number) => {
    const saatIni = semuaKolom.filter((c) => c.aspek === 'KETERAMPILAN' && c.jenis === jenis);
    const sisa = Math.max(0, 20 - saatIni.length);
    setRencanaKet((prev) => ({
      ...prev,
      [jenis]: Math.max(0, Math.min(sisa, (prev[jenis] ?? 0) + delta)),
    }));
  };

  const pratinjauKolomKetBaru = useMemo(() => tambahBanyakKolomK13(semuaKolom, rencanaKet), [semuaKolom, rencanaKet]);

  const terapkanTambahKet = () => {
    if (pratinjauKolomKetBaru.length === 0) return;
    setKolomTambahan((prev) => [...prev, ...pratinjauKolomKetBaru]);
    setModalKolomKet(false);
    setRencanaKet({ ...RENCANA_KOSONG });
  };

  const kolomKetSesiIni = useMemo(
    () => kolomTambahan.filter((c) => c.aspek === 'KETERAMPILAN' && !kolomServerSet.has(c.kunci)),
    [kolomServerSet, kolomTambahan],
  );

  const kolomPunyaDraf = (kunciKolom: string) =>
    Object.entries(draf).some(([k, v]) => k.endsWith(`|${kunciKolom}`) && v.teks.trim() !== '');

  const hapusKolomSesiIni = (kunciKolom: string) => {
    setDraf((prev) => buangDraf(prev, Object.keys(prev).filter((k) => k.endsWith(`|${kunciKolom}`))));
    setKolomTambahan((prev) => prev.filter((c) => c.kunci !== kunciKolom));
  };

  const klikHapusKolomGrid = async (c: KolomGrid) => {
    const kol = kolomPer.get(c.kunci);
    if (!kol) return;
    if (!kolomServerSet.has(kol.kunci)) {
      if (kolomPunyaDraf(kol.kunci)) {
        const ya = await dialog.konfirmasi({
          pesan: `Hapus kolom sementara ${kol.kode} beserta isian draf yang belum disimpan?`,
          tombol: 'Ya, Hapus Kolom',
        });
        if (!ya) return;
      }
      hapusKolomSesiIni(kol.kunci);
      return;
    }
    setKolomHapusTarget(kol);
  };

  const eksekusiHapusKolomServer = () => {
    if (!kolomHapusTarget || !grid) return;
    const kolom = kolomHapusTarget;
    const tutup = periodeTertutup(daftarPeriode, jenisPeriodeK13(kolom.jenis), grid.pengampu.id_semester, grid.pengampu.id_rombel);
    if (adalahAdmin && tutup) {
      setKolomHapusTarget(null);
      setOverrideAksi({ jenis: 'hapus_kolom', kolom });
      return;
    }
    hapusKolomMut.mutate({ kolom });
  };

  const bobotTambahan = grid?.bobot?.bobot_tambahan ?? { HARIAN: 2, PTS: 1, PAS: 1 };
  const kkm = grid?.bobot?.kkm ?? null;

  const pratinjauPerSiswa = useMemo(() => {
    const peta = new Map<string, ReturnType<typeof hitungPratinjauK13>>();
    for (const b of grid?.baris ?? []) {
      const nilaiEfektif = (kolKunci: string): number | null => {
        const k = kunciSel(b.id_siswa, kolKunci);
        const d = draf[k];
        if (d) {
          const parsed = bacaNilai(d.teks);
          return parsed.galat ? null : parsed.nilai;
        }
        return b.sel[kolKunci]?.nilai ?? null;
      };
      peta.set(b.id_siswa, hitungPratinjauK13(semuaKolom, nilaiEfektif, bobotTambahan, jenisRapor));
    }
    return peta;
  }, [grid?.baris, semuaKolom, draf, bobotTambahan, jenisRapor]);

  const infoHapusKolom = useMemo(() => {
    if (!kolomHapusTarget || !grid) return { terisi: 0, terkunci: 0 };
    let terisi = 0;
    let terkunci = 0;
    for (const b of grid.baris) {
      if (b.sel[kolomHapusTarget.kunci]?.nilai != null) {
        if (b.terkunci) terkunci += 1;
        else terisi += 1;
      }
    }
    return { terisi, terkunci };
  }, [kolomHapusTarget, grid]);

  if (q.isLoading) return <CSpinner size="sm" />;
  if (q.isError) return <CAlert color="danger">{pesanGalat(q.error)}</CAlert>;
  if (!grid) return null;

  const jumlahLengkap = [...pratinjauPerSiswa.values()].filter((x) => x.lengkap).length;
  const kolomTampil = aspekAktif === 'PENGETAHUAN' ? kolomPengetahuan : kolomKeterampilan;

  const kepalaPengetahuan = (() => {
    const nPh = kolomPengetahuan.filter((c) => c.jenis === 'HARIAN').length;
    const nUjian = kolomPengetahuan.length - nPh;
    return (
      <CTableRow>
        <CTableHeaderCell colSpan={2} />
        {nPh > 0 && <CTableHeaderCell colSpan={nPh} className="text-center small text-body-secondary">Penilaian Harian</CTableHeaderCell>}
        {nUjian > 0 && <CTableHeaderCell colSpan={nUjian} className="text-center small text-body-secondary">Ujian</CTableHeaderCell>}
        <CTableHeaderCell colSpan={2} />
      </CTableRow>
    );
  })();

  const kepalaKeterampilan = (() => {
    const grup: { nama: string; jumlah: number }[] = [];
    for (const c of kolomKeterampilan) {
      const nama = INFO_KET[c.jenis as JenisK13Keterampilan]?.label ?? c.jenis;
      const akhir = grup[grup.length - 1];
      if (akhir?.nama === nama) akhir.jumlah += 1;
      else grup.push({ nama, jumlah: 1 });
    }
    return (
      <CTableRow>
        <CTableHeaderCell colSpan={2} />
        {grup.map((g) => (
          <CTableHeaderCell key={g.nama} colSpan={g.jumlah} className="text-center small text-body-secondary">{g.nama}</CTableHeaderCell>
        ))}
        <CTableHeaderCell colSpan={3} />
      </CTableRow>
    );
  })();

  const ringkasBobot = JENIS_K13_PENGETAHUAN_LIST.map((j) => `${j === 'HARIAN' ? 'PH' : j} ${bobotTambahan[j] ?? 1}`).join(' : ');
  const ringkasKet = JENIS_K13_KETERAMPILAN_LIST.map((j) => {
    const n = kolomKeterampilan.filter((c) => c.jenis === j).length;
    return `${INFO_KET[j].kode}: ${n}`;
  }).join(' · ');
  const berikutnyaPh = tambahKolomK13(semuaKolom, 'PENGETAHUAN', 'HARIAN');

  return (
    <>
      <BannerPeriodeInput idSemester={grid.pengampu.id_semester} idRombel={grid.pengampu.id_rombel} jenis={['HARIAN', 'STS', 'SAS']} />
      {grid.bobot === null && (
        <CAlert color="warning" className="py-2 small">
          Konfigurasi bobot nilai belum diatur untuk jenjang/mapel ini, sehingga perhitungan rapor akan ditolak.
          {bolehAturBobot && <> <Link to="/admin/bobot-nilai" className="alert-link">Atur Bobot Nilai &amp; KKM</Link>.</>}
        </CAlert>
      )}
      {perluHitungUlang && (
        <CAlert color="warning" className="py-2 small d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span>Kolom nilai K13 baru saja dihapus. Jalankan <strong>Hitung nilai rapor</strong> agar nilai P, K, dan NA diperbarui.</span>
          <CButton size="sm" color="warning" variant="outline" disabled={hitung.isPending || berubah.length > 0} onClick={klikHitung}>
            Hitung Rapor Sekarang
          </CButton>
        </CAlert>
      )}
      <PanelCard
        judul={`${grid.pengampu.nama_mapel} · ${grid.pengampu.nama_rombel}`}
        aksi={(
          <div className="d-flex align-items-center gap-2 flex-wrap">
            {bacaSaja && <CBadge color="secondary">Mode Baca Saja</CBadge>}
            <CBadge color="info">Kurikulum 2013</CBadge>
            {kkm !== null && <CBadge color="secondary">KKM {kkm}</CBadge>}
            <CBadge color={jumlahLengkap === grid.baris.length ? 'success' : 'warning'}>
              Lengkap {jumlahLengkap}/{grid.baris.length}
            </CBadge>
            <CButton size="sm" color="info" variant="outline" onClick={() => setBukaCapaian(true)}>
              <CIcon icon={cilPencil} size="sm" className="me-1" />
              Edit Capaian Rapor
            </CButton>
            {bolehBukaRapor && (
              <Link
                className="btn btn-sm btn-outline-secondary"
                to={`/admin/rapor?id_rombel=${encodeURIComponent(grid.pengampu.id_rombel)}&id_semester=${encodeURIComponent(grid.pengampu.id_semester)}`}
              >
                Rapor Kelas →
              </Link>
            )}
          </div>
        )}
      >
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <CNav variant="tabs" role="tablist">
            <CNavItem>
              <CNavLink active={aspekAktif === 'PENGETAHUAN'} style={{ cursor: 'pointer' }} onClick={() => setAspekAktif('PENGETAHUAN')}>
                Pengetahuan ({kolomPengetahuan.length})
              </CNavLink>
            </CNavItem>
            <CNavItem>
              <CNavLink active={aspekAktif === 'KETERAMPILAN'} style={{ cursor: 'pointer' }} onClick={() => setAspekAktif('KETERAMPILAN')}>
                Keterampilan ({kolomKeterampilan.length})
              </CNavLink>
            </CNavItem>
          </CNav>

          {!bacaSaja && (
            <div className="d-flex flex-wrap align-items-center gap-2">
              {aspekAktif === 'PENGETAHUAN' ? (
                <CButton size="sm" color="primary" variant="outline" disabled={!berikutnyaPh} onClick={tambahPh}>
                  {berikutnyaPh ? `+ Tambah ${berikutnyaPh.kode}` : 'PH penuh (20)'}
                </CButton>
              ) : (
                <>
                  <span className="small text-body-secondary">{ringkasKet}</span>
                  <CButton size="sm" color="primary" variant="outline" onClick={bukaModalKolomKet}>
                    + Tambah / Atur Kolom Keterampilan
                  </CButton>
                </>
              )}
            </div>
          )}
        </div>

        <div className="small text-body-secondary mb-2">
          Bobot aktif: Pengetahuan ({ringkasBobot}) · Keterampilan (rata-rata berbobot) · Nilai Akhir = (P + K) / 2.
          {bolehAturBobot && <> <Link to="/admin/bobot-nilai">Ubah bobot &amp; KKM</Link></>}
        </div>

        <GridNilai
          kolom={kolomTampil.map((c) => ({ kunci: c.kunci, judul: c.kode, keterangan: c.label }))}
          baris={grid.baris}
          server={ambilServer}
          draf={draf}
          setDraf={setDraf}
          konflik={konflik}
          bacaSaja={bacaSaja}
          kolomTerkunci={kolomTerkunci}
          alasanKolomTerkunci={alasanKolomTerkunci}
          onHapusKolom={!bacaSaja ? (c) => void klikHapusKolomGrid(c) : undefined}
          kepalaAtas={aspekAktif === 'PENGETAHUAN' ? kepalaPengetahuan : kepalaKeterampilan}
          kolomEkstra={aspekAktif === 'PENGETAHUAN' ? [
            {
              judul: 'Nilai P',
              isi: (b) => {
                const pr = pratinjauPerSiswa.get(b.id_siswa);
                if (!pr || pr.pengetahuan === null) return <span className="text-body-secondary">-</span>;
                const kurang = kkm !== null && pr.pengetahuan < kkm;
                return <span className={`fw-semibold ${kurang ? 'text-danger' : ''}`}>{pr.pengetahuan.toFixed(1)}</span>;
              },
            },
            {
              judul: 'Kelengkapan',
              isi: (b) => {
                const pr = pratinjauPerSiswa.get(b.id_siswa);
                if (!pr) return null;
                return pr.lengkap
                  ? <CBadge color="success">Lengkap</CBadge>
                  : <span className="small text-danger">Belum: {[pr.pengetahuan === null && 'P', pr.keterampilan === null && 'K'].filter(Boolean).join(', ')}</span>;
              },
            },
          ] : [
            {
              judul: 'Nilai K',
              isi: (b) => {
                const pr = pratinjauPerSiswa.get(b.id_siswa);
                if (!pr || pr.keterampilan === null) return <span className="text-body-secondary">-</span>;
                const kurang = kkm !== null && pr.keterampilan < kkm;
                return <span className={`fw-semibold ${kurang ? 'text-danger' : ''}`}>{pr.keterampilan.toFixed(1)}</span>;
              },
            },
            {
              judul: 'Pratinjau NA',
              isi: (b) => {
                const pr = pratinjauPerSiswa.get(b.id_siswa);
                if (!pr || pr.akhir === null) return <span className="text-body-secondary">-</span>;
                const kurang = kkm !== null && pr.akhir < kkm;
                return <span className={`fw-bold ${kurang ? 'text-danger' : 'text-primary'}`}>{pr.akhir.toFixed(1)}</span>;
              },
            },
            {
              judul: 'Kelengkapan',
              isi: (b) => {
                const pr = pratinjauPerSiswa.get(b.id_siswa);
                if (!pr) return null;
                return pr.lengkap
                  ? <CBadge color="success">Lengkap</CBadge>
                  : <span className="small text-danger">Belum: {[pr.pengetahuan === null && 'P', pr.keterampilan === null && 'K'].filter(Boolean).join(', ')}</span>;
              },
            },
          ]}
        />

        <div
          className="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top"
          style={{ position: 'sticky', bottom: 0, zIndex: 2, backgroundColor: 'var(--cui-card-bg, var(--cui-body-bg))' }}
        >
          <span className="small text-body-secondary">
            Panah 4 arah / Enter pindah sel · tempel blok 2D Excel · Ctrl+S simpan · ikon tempat sampah di kepala kolom untuk hapus 1 kolom
          </span>
          {!bacaSaja && (
            <div className="d-flex flex-wrap gap-2">
              <CButton color="secondary" variant="outline" disabled={berubah.length === 0 || simpan.isPending || simpanDanHitung.isPending} onClick={() => setDraf({})}>Batalkan</CButton>
              <CButton color="primary" disabled={berubah.length === 0 || galat || simpan.isPending || simpanDanHitung.isPending} onClick={klikSimpan}>
                Simpan{berubah.length ? ` (${berubah.length} berubah)` : ''}
              </CButton>
              <CButton color="success" disabled={galat || simpan.isPending || hitung.isPending || simpanDanHitung.isPending} onClick={klikSimpanDanHitung}>
                {simpanDanHitung.isPending ? <CSpinner size="sm" /> : `Simpan & Hitung ${jenisRapor}`}
              </CButton>
            </div>
          )}
        </div>
      </PanelCard>

      <PanelCard judul="Hitung nilai rapor (K13)">
        <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
          <CFormSelect size="sm" value={jenisRapor} onChange={(e) => setJenisRapor(e.target.value as JenisRapor)} style={{ width: 'auto' }} aria-label="Jenis rapor">
            {JENIS_RAPOR_LIST.map((j) => <option key={j} value={j}>{j === 'SAS' ? 'Rapor akhir semester (PAS/SAS)' : 'Rapor tengah semester (PTS/STS)'}</option>)}
          </CFormSelect>
          <CButton color="success" disabled={!bolehTulis || hitung.isPending || berubah.length > 0} onClick={klikHitung}>
            {hitung.isPending ? <CSpinner size="sm" /> : 'Hitung nilai rapor'}
          </CButton>
          {berubah.length > 0 && <span className="small text-body-secondary">Simpan perubahan dulu sebelum menghitung, atau gunakan &ldquo;Simpan &amp; Hitung {jenisRapor}&rdquo;.</span>}
        </div>
        {hasilHitung && (
          <CAlert color={hasilHitung.belum_lengkap ? 'warning' : 'success'} className="mb-0">
            {ringkasHitung(hasilHitung)}
            {hasilHitung.belum_lengkap > 0 && (
              <div className="small mt-1">
                Siswa belum lengkap (nilai Pengetahuan atau Keterampilan masih kosong) nilai akhirnya kosong dan rapornya belum bisa disahkan.
              </div>
            )}
          </CAlert>
        )}
        <p className="small text-body-secondary mb-0 mt-2">
          Hitung ulang aman dilakukan sebelum rapor disahkan dan tidak menghapus deskripsi Pengetahuan maupun Keterampilan yang sudah disunting.
        </p>
      </PanelCard>

      <ModalCapaianMapel
        visible={bukaCapaian}
        onClose={() => setBukaCapaian(false)}
        idRombel={grid.pengampu.id_rombel}
        idSemester={grid.pengampu.id_semester}
        idMataPelajaran={grid.pengampu.id_mata_pelajaran}
        namaMapel={grid.pengampu.nama_mapel}
        namaRombel={grid.pengampu.nama_rombel}
        jenisRapor={jenisRapor}
        bolehTulis={bolehTulis}
        adalahAdmin={adalahAdmin}
        periodeTutup={jenisRapor === 'STS' ? stsTertutup : sasTertutup}
      />

      <CModal visible={kolomHapusTarget !== null} onClose={() => setKolomHapusTarget(null)} alignment="center">
        <CModalHeader><CModalTitle>Hapus Kolom K13 · {kolomHapusTarget?.kode}</CModalTitle></CModalHeader>
        <CModalBody>
          <p className="mb-2">
            Semua nilai siswa pada kolom <strong>{kolomHapusTarget?.kode}</strong> ({kolomHapusTarget?.label}) akan dihapus dari database.
          </p>
          <ul className="small mb-2">
            <li>Nilai siswa aktif (Draft) yang akan dihapus: <strong>{infoHapusKolom.terisi} siswa</strong></li>
            {infoHapusKolom.terkunci > 0 && (
              <li className="text-warning-emphasis">
                Siswa dengan rapor terkunci/diajukan yang dilewati otomatis: <strong>{infoHapusKolom.terkunci} siswa</strong>
              </li>
            )}
          </ul>
          <p className="small text-body-secondary mb-0">
            Kolom wajib (PH1–3, PTS, PAS, dan slot 1 keterampilan) tetap muncul dalam keadaan kosong; kolom tambahan (mis. PH4, PRK2) menghilang otomatis bila tidak ada nilai tersisa.
          </p>
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" disabled={hapusKolomMut.isPending} onClick={() => setKolomHapusTarget(null)}>Batal</CButton>
          <CButton color="danger" disabled={hapusKolomMut.isPending} onClick={eksekusiHapusKolomServer}>
            {hapusKolomMut.isPending ? <CSpinner size="sm" /> : 'Ya, Hapus Kolom'}
          </CButton>
        </CModalFooter>
      </CModal>

      <CModal visible={modalKolomKet} size="lg" backdrop="static" onClose={() => setModalKolomKet(false)}>
        <CModalHeader>
          <CModalTitle>Tambah &amp; Atur Kolom Keterampilan (K13)</CModalTitle>
        </CModalHeader>
        <CModalBody>
          <p className="small text-body-secondary mb-3">
            Pilih jenis penilaian keterampilan dan jumlah kolom yang ingin ditambahkan ke tabel. Setiap jenis mendukung hingga 20 kolom dan dihitung menggunakan rata-rata berbobot sesuai konfigurasi bobot nilai.
          </p>
          <CTable bordered responsive small className="align-middle mb-3">
            <CTableHead>
              <CTableRow>
                <CTableHeaderCell>Jenis Keterampilan</CTableHeaderCell>
                <CTableHeaderCell className="text-center">Kolom Aktif</CTableHeaderCell>
                <CTableHeaderCell className="text-center">Bobot</CTableHeaderCell>
                <CTableHeaderCell className="text-center" style={{ width: 170 }}>Tambah Kolom</CTableHeaderCell>
              </CTableRow>
            </CTableHead>
            <CTableBody>
              {JENIS_K13_KETERAMPILAN_LIST.map((j) => {
                const info = INFO_KET[j];
                const saatIni = kolomKeterampilan.filter((c) => c.jenis === j);
                const sisa = Math.max(0, 20 - saatIni.length);
                const tambah = rencanaKet[j] ?? 0;
                const kodeBaru = pratinjauKolomKetBaru.filter((c) => c.jenis === j).map((c) => c.kode);
                return (
                  <CTableRow key={j}>
                    <CTableDataCell>
                      <div className="fw-semibold">
                        {info.label} <CBadge color="light" textColor="dark" className="ms-1">{info.kode}</CBadge>
                      </div>
                      <div className="small text-body-secondary">{info.deskripsi}</div>
                      {kodeBaru.length > 0 && (
                        <div className="small text-primary mt-1">Akan ditambah: <strong>{kodeBaru.join(', ')}</strong></div>
                      )}
                    </CTableDataCell>
                    <CTableDataCell className="text-center">
                      <CBadge color="secondary">{saatIni.length}</CBadge>
                      <div className="small text-body-secondary mt-1">Sisa {sisa}</div>
                    </CTableDataCell>
                    <CTableDataCell className="text-center fw-semibold">{bobotTambahan[j] ?? 1}</CTableDataCell>
                    <CTableDataCell className="text-center">
                      <div className="d-inline-flex align-items-center gap-2">
                        <CButton
                          size="sm" color="secondary" variant="outline"
                          disabled={tambah <= 0}
                          aria-label={`Kurangi kolom ${info.label}`}
                          onClick={() => ubahJumlahKet(j, -1)}
                        >
                          −
                        </CButton>
                        <span className="fw-semibold" style={{ minWidth: 28 }}>+{tambah}</span>
                        <CButton
                          size="sm" color="primary" variant="outline"
                          disabled={tambah >= sisa}
                          aria-label={`Tambah kolom ${info.label}`}
                          onClick={() => ubahJumlahKet(j, 1)}
                        >
                          +
                        </CButton>
                      </div>
                    </CTableDataCell>
                  </CTableRow>
                );
              })}
            </CTableBody>
          </CTable>

          {pratinjauKolomKetBaru.length > 0 && (
            <CAlert color="info" className="py-2 small mb-3">
              Total <strong>{pratinjauKolomKetBaru.length} kolom</strong> baru akan ditambahkan:{' '}
              <strong>{pratinjauKolomKetBaru.map((c) => c.kode).join(', ')}</strong>.
            </CAlert>
          )}

          {kolomKetSesiIni.length > 0 && (
            <div className="border rounded p-2 bg-body-tertiary">
              <div className="small fw-semibold mb-2">Kolom tambahan sesi ini (belum tersimpan ke server):</div>
              <div className="d-flex flex-wrap gap-2">
                {kolomKetSesiIni.map((c) => {
                  const terisi = kolomPunyaDraf(c.kunci);
                  return (
                    <CBadge key={c.kunci} color={terisi ? 'warning' : 'secondary'} className="d-inline-flex align-items-center gap-1 py-1 px-2">
                      <span>{c.kode} ({c.label})</span>
                      {!terisi && (
                        <button
                          type="button"
                          className="btn-close btn-close-white ms-1"
                          style={{ fontSize: '0.6rem' }}
                          aria-label={`Hapus kolom ${c.kode}`}
                          onClick={() => hapusKolomSesiIni(c.kunci)}
                        />
                      )}
                    </CBadge>
                  );
                })}
              </div>
            </div>
          )}
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setModalKolomKet(false)}>Tutup</CButton>
          <CButton color="primary" disabled={pratinjauKolomKetBaru.length === 0} onClick={terapkanTambahKet}>
            Tambahkan{pratinjauKolomKetBaru.length ? ` ${pratinjauKolomKetBaru.length} Kolom` : ''}
          </CButton>
        </CModalFooter>
      </CModal>

      <ModalAlasanOverride
        visible={overrideAksi !== null}
        judul={
          overrideAksi?.jenis === 'hitung' ? `Hitung rapor ${jenisRapor} di luar periode`
            : overrideAksi?.jenis === 'simpan_hitung' ? `Simpan & hitung rapor ${jenisRapor} di luar periode`
              : overrideAksi?.jenis === 'hapus_kolom' ? `Hapus kolom ${overrideAksi.kolom.kode} di luar periode`
                : 'Simpan nilai K13 di luar periode'
        }
        memproses={simpan.isPending || hitung.isPending || simpanDanHitung.isPending || hapusKolomMut.isPending}
        onTutup={() => setOverrideAksi(null)}
        onKonfirmasi={(alasan) => {
          const aksi = overrideAksi;
          setOverrideAksi(null);
          if (!aksi) return;
          if (aksi.jenis === 'simpan') simpan.mutate(alasan);
          else if (aksi.jenis === 'hitung') hitung.mutate(alasan);
          else if (aksi.jenis === 'simpan_hitung') simpanDanHitung.mutate(alasan);
          else hapusKolomMut.mutate({ kolom: aksi.kolom, alasan });
        }}
      />
    </>
  );
}
