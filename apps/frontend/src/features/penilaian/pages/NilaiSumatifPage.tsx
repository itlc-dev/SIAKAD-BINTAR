import { cilPencil } from '@coreui/icons';
import CIcon from '@coreui/icons-react';
import {
  CAlert, CBadge, CButton, CFormCheck, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner,
  CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { JENIS_RAPOR_LIST, type HitungRaporHasil, type JenisRapor, type JenisSumatif, type KolomSumatif, type SelNilai } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { daftarPeriodeInput, gridSumatif, hapusKolomSumatif, hitungRapor, simpanSumatif } from '../api';
import { BannerPeriodeInput } from '../BannerPeriodeInput';
import { GridNilai, type KolomGrid } from '../GridNilai';
import { GridNilaiK13Section } from '../GridNilaiK13Section';
import { useJagaPerubahan } from '../jaga-perubahan';
import { ModalAlasanOverride } from '../ModalAlasanOverride';
import { ModalCapaianMapel } from '../ModalCapaianMapel';
import {
  adaGalat, buangDraf, keItem, kelengkapanLive, kelompokLm, kunciSel, kunciTersimpan, ringkasHitung, selBerubah, selKonflik, type PetaDraf,
} from '../nilai';
import { PemilihPengampu } from '../PemilihPengampu';
import { jenisPeriodeSumatif, NAMA_JENIS_PERIODE, periodeTertutup } from '../periode';
import { usePilihanPengampu } from '../pilihan-pengampu';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

type AksiOverride =
  | { jenis: 'simpan' }
  | { jenis: 'hitung' }
  | { jenis: 'simpan_hitung' }
  | { jenis: 'hapus_kolom'; kolom: KolomSumatif; hapusTpRombel: boolean };

/**
 * ADM-19 Input Nilai Sumatif & Hitung Rapor (F5-02, FITUR-03, FITUR-04, UX-WF-A5, UX-WF-A8).
 * Mendukung grid Pro (2D Excel paste, panah 4 arah, sticky header/nama, Ctrl+S), mode baca-saja proaktif,
 * hapus kolom penilaian sumatif, 1-klik "Simpan & Hitung Rapor", dan modal Edit Capaian Kompetensi langsung.
 */
export function NilaiSumatifPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const adalahAdmin = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const bolehTulis = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'GURU', 'WALI_KELAS'], host.jenjang);
  const bolehBukaRapor = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WALI_KELAS', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'], host.jenjang);
  const [params, setParams] = useSearchParams();
  const pilihan = usePilihanPengampu();
  const idPengampu = params.get('id_pengampu') || pilihan.daftar[0]?.id || '';
  const [draf, setDraf] = useState<PetaDraf>({});
  const [konflik, setKonflik] = useState<Set<string>>(new Set());
  const [jenisRapor, setJenisRapor] = useState<JenisRapor>('SAS');
  const [hasilHitung, setHasilHitung] = useState<HitungRaporHasil | null>(null);
  const [overrideAksi, setOverrideAksi] = useState<AksiOverride | null>(null);
  const [berubahK13, setBerubahK13] = useState(0);
  const [kolomHapusTarget, setKolomHapusTarget] = useState<KolomSumatif | null>(null);
  const [hapusTpRombel, setHapusTpRombel] = useState(false);
  const [bukaCapaian, setBukaCapaian] = useState(false);
  const [perluHitungUlang, setPerluHitungUlang] = useState(false);

  const q = useQuery({
    queryKey: [jenjang, 'penilaian', 'sumatif', idPengampu],
    queryFn: () => gridSumatif(idPengampu),
    enabled: idPengampu !== '',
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
  const server = useMemo(() => {
    const peta = new Map<string, SelNilai>();
    for (const b of grid?.baris ?? []) for (const [kol, s] of Object.entries(b.sel)) peta.set(kunciSel(b.id_siswa, kol), s);
    return peta;
  }, [grid]);
  const ambilServer = useCallback((k: string) => server.get(k), [server]);
  const kolomPer = useMemo(() => new Map((grid?.kolom ?? []).map((c) => [c.kunci, c])), [grid]);

  useEffect(() => {
    setDraf({});
    setKonflik(new Set());
    setHasilHitung(null);
    setPerluHitungUlang(false);
  }, [idPengampu]);

  const berubah = useMemo(() => selBerubah(draf, ambilServer), [draf, ambilServer]);
  const galat = useMemo(() => adaGalat(draf), [draf]);
  useJagaPerubahan(berubah.length > 0);

  const kolomTerkunci = useMemo(() => {
    const set = new Set<string>();
    if (!grid || adalahAdmin) return set;
    for (const c of grid.kolom) {
      if (periodeTertutup(daftarPeriode, jenisPeriodeSumatif(c.jenis_sumatif), grid.pengampu.id_semester, grid.pengampu.id_rombel)) {
        set.add(c.kunci);
      }
    }
    return set;
  }, [grid, adalahAdmin, daftarPeriode]);

  const bacaSaja = !bolehTulis || (Boolean(grid) && grid!.kolom.length > 0 && kolomTerkunci.size === grid!.kolom.length);
  const alasanKolomTerkunci = useCallback((kunciKol: string): string | undefined => {
    if (!bolehTulis) return 'Peran Anda hanya memiliki akses baca pada halaman ini';
    if (!kolomTerkunci.has(kunciKol)) return undefined;
    const c = kolomPer.get(kunciKol);
    const jenisP = c ? jenisPeriodeSumatif(c.jenis_sumatif) : 'HARIAN';
    return `Periode ${NAMA_JENIS_PERIODE[jenisP]} sedang ditutup`;
  }, [bolehTulis, kolomTerkunci, kolomPer]);

  const stsTertutup = Boolean(grid && periodeTertutup(daftarPeriode, 'STS', grid.pengampu.id_semester, grid.pengampu.id_rombel));
  const sasTertutup = Boolean(grid && periodeTertutup(daftarPeriode, 'SAS', grid.pengampu.id_semester, grid.pengampu.id_rombel));

  const simpan = useMutation({
    mutationFn: (alasan?: string) => simpanSumatif(idPengampu, keItem(draf, berubah).map((i) => {
      const c = kolomPer.get(i.kolom);
      return {
        id_siswa: i.id_siswa, jenis_sumatif: (c?.jenis_sumatif ?? i.kolom) as JenisSumatif,
        id_tujuan_pembelajaran: c?.id_tujuan_pembelajaran ?? null, nilai: i.nilai, versi: i.versi,
      };
    }), alasan),
    onSuccess: async (r) => {
      setDraf((d) => buangDraf(d, kunciTersimpan(r.data.sel)));
      setKonflik(new Set());
      await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'sumatif', idPengampu] });
      dialog.sukses(r.message);
    },
    onError: async (e) => {
      if (e instanceof ApiError && e.status === 409) {
        const sel = selKonflik(e.errors);
        setKonflik(sel);
        setDraf((d) => buangDraf(d, sel));
      }
      if (e instanceof ApiError && (e.status === 409 || e.status === 423)) {
        await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'sumatif', idPengampu] });
      }
      dialog.gagal(pesanGalat(e));
    },
  });

  const hitung = useMutation({
    mutationFn: (alasan?: string) => hitungRapor(idPengampu, jenisRapor, alasan),
    onSuccess: (r) => {
      setHasilHitung(r.data);
      setPerluHitungUlang(false);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const simpanDanHitung = useMutation({
    mutationFn: async (alasan?: string) => {
      if (berubah.length > 0) {
        const rSimpan = await simpanSumatif(idPengampu, keItem(draf, berubah).map((i) => {
          const c = kolomPer.get(i.kolom);
          return {
            id_siswa: i.id_siswa, jenis_sumatif: (c?.jenis_sumatif ?? i.kolom) as JenisSumatif,
            id_tujuan_pembelajaran: c?.id_tujuan_pembelajaran ?? null, nilai: i.nilai, versi: i.versi,
          };
        }), alasan);
        setDraf((d) => buangDraf(d, kunciTersimpan(rSimpan.data.sel)));
        setKonflik(new Set());
        await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'sumatif', idPengampu] });
      }
      return hitungRapor(idPengampu, jenisRapor, alasan);
    },
    onSuccess: (r) => {
      setHasilHitung(r.data);
      setPerluHitungUlang(false);
      dialog.sukses('Nilai disimpan dan rapor berhasil dihitung');
    },
    onError: async (e) => {
      if (e instanceof ApiError && e.status === 409) {
        const sel = selKonflik(e.errors);
        setKonflik(sel);
        setDraf((d) => buangDraf(d, sel));
        await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'sumatif', idPengampu] });
      }
      dialog.gagal(pesanGalat(e));
    },
  });

  const hapusKolomMut = useMutation({
    mutationFn: (opsi: { kolom: KolomSumatif; hapusTpRombel: boolean; alasan?: string }) => hapusKolomSumatif({
      id_pengampu: idPengampu,
      jenis_sumatif: opsi.kolom.jenis_sumatif,
      id_tujuan_pembelajaran: opsi.kolom.id_tujuan_pembelajaran,
      hapus_tp_rombel: opsi.hapusTpRombel,
      ...(opsi.alasan ? { alasan_override: opsi.alasan } : {}),
    }),
    onSuccess: async (r, vars) => {
      setKolomHapusTarget(null);
      setHapusTpRombel(false);
      setDraf((prev) => {
        const hapusKunci = Object.keys(prev).filter((k) => k.endsWith(`|${vars.kolom.kunci}`));
        return buangDraf(prev, hapusKunci);
      });
      setPerluHitungUlang(true);
      await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'sumatif', idPengampu] });
      const info = `${r.data.terhapus} nilai dihapus${r.data.dilewati_terkunci > 0 ? ` · ${r.data.dilewati_terkunci} siswa terkunci dilewati` : ''}${r.data.tp_dihapus ? ' · TP khusus rombel ikut dihapus' : ''}`;
      dialog.sukses(`${info}. Jalankan "Hitung nilai rapor" agar nilai rapor diperbarui.`);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const adaPerubahanPeriodeTutup = useCallback(() => {
    if (!grid || !adalahAdmin) return false;
    return berubah.some((k) => {
      const kol = k.slice(k.indexOf('|') + 1);
      const jenis = (kolomPer.get(kol)?.jenis_sumatif ?? kol) as JenisSumatif;
      return periodeTertutup(daftarPeriode, jenisPeriodeSumatif(jenis), grid.pengampu.id_semester, grid.pengampu.id_rombel);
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

  const bukaKonfirmasiHapusKolom = (c: KolomGrid) => {
    const penuh = kolomPer.get(c.kunci);
    if (!penuh) return;
    setHapusTpRombel(false);
    setKolomHapusTarget(penuh);
  };

  const eksekusiHapusKolom = () => {
    if (!kolomHapusTarget || !grid) return;
    const kolom = kolomHapusTarget;
    const tpFlag = hapusTpRombel;
    const jenisP = jenisPeriodeSumatif(kolom.jenis_sumatif);
    const tutup = periodeTertutup(daftarPeriode, jenisP, grid.pengampu.id_semester, grid.pengampu.id_rombel)
      || (tpFlag && periodeTertutup(daftarPeriode, 'HARIAN', grid.pengampu.id_semester, grid.pengampu.id_rombel));
    if (adalahAdmin && tutup) {
      setKolomHapusTarget(null);
      setOverrideAksi({ jenis: 'hapus_kolom', kolom, hapusTpRombel: tpFlag });
      return;
    }
    hapusKolomMut.mutate({ kolom, hapusTpRombel: tpFlag });
  };

  // Pintasan Ctrl+S / Cmd+S untuk menyimpan perubahan grid (UX-WF-A8).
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

  const gantiPengampu = async (id: string): Promise<boolean> => {
    const jumlah = berubah.length || berubahK13;
    if (jumlah && !(await dialog.konfirmasi({ pesan: `${jumlah} nilai belum disimpan dan akan dibuang. Lanjutkan?`, tombol: 'Buang perubahan' }))) return false;
    setBerubahK13(0);
    const p = new URLSearchParams(params);
    p.set('id_pengampu', id);
    setParams(p, { replace: true });
    return true;
  };

  const lengkapMap = useMemo(() => {
    const m = new Map<string, ReturnType<typeof kelengkapanLive>>();
    for (const b of grid?.baris ?? []) m.set(b.id_siswa, kelengkapanLive(b.id_siswa, b.sel, draf));
    return m;
  }, [grid, draf]);
  const jumlahLengkap = [...lengkapMap.values()].filter((l) => l.lengkap).length;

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

  return (
    <>
      <h4 className="mb-3">Nilai Sumatif &amp; Hitung Rapor</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <PemilihPengampu
          daftar={pilihan.daftar}
          tingkatList={pilihan.tingkatList}
          idPengampu={idPengampu}
          onPilih={gantiPengampu}
        />
      </div>
      {pilihan.galat && <CAlert color="danger">{pesanGalat(pilihan.galat)}</CAlert>}
      {!pilihan.memuat && !pilihan.galat && pilihan.daftar.length === 0 && (
        <CAlert color="info">
          Anda belum tercatat sebagai pengampu mata pelajaran pada semester aktif.
          {adalahAdmin && <> <Link to="/admin/pengampu" className="alert-link">Atur Pengampu Mapel →</Link></>}
        </CAlert>
      )}

      {idPengampu && (q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : grid && (
        grid.pengampu.jenis_kurikulum === 'K13' ? (
          <GridNilaiK13Section idPengampu={idPengampu} onPerubahanChange={setBerubahK13} />
        ) : grid.pengampu.jenis_kurikulum === null ? (
          <CAlert color="warning">
            Kurikulum rombel {grid.pengampu.nama_rombel} belum diatur.
            {adalahAdmin ? <> <Link to="/admin/kurikulum-berlaku" className="alert-link">Atur Kurikulum Berlaku →</Link></> : ' Hubungi admin jenjang.'}
          </CAlert>
        ) : (
          <>
            <BannerPeriodeInput idSemester={grid.pengampu.id_semester} idRombel={grid.pengampu.id_rombel} jenis={['HARIAN', 'STS', 'SAS']} />
            {perluHitungUlang && (
              <CAlert color="warning" className="py-2 small d-flex justify-content-between align-items-center flex-wrap gap-2">
                <span>Kolom nilai baru saja dihapus. Jalankan <strong>Hitung nilai rapor</strong> agar nilai akhir di rapor ikut diperbarui.</span>
                <CButton size="sm" color="warning" variant="outline" disabled={hitung.isPending || berubah.length > 0} onClick={klikHitung}>
                  Hitung Rapor Sekarang
                </CButton>
              </CAlert>
            )}
            <PanelCard
              judul={`${grid.pengampu.nama_mapel} · ${grid.pengampu.nama_rombel}`}
              aksi={(
                <div className="d-flex flex-wrap align-items-center gap-2">
                  {bacaSaja && <CBadge color="secondary">Mode Baca Saja</CBadge>}
                  <CBadge color={jumlahLengkap === grid.baris.length ? 'success' : 'warning'}>Lengkap {jumlahLengkap}/{grid.baris.length}</CBadge>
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
              {grid.kolom.length <= 2 && (
                <CAlert color="warning">
                  Mapel ini belum punya tujuan pembelajaran untuk tingkat {grid.pengampu.tingkat}; hanya STS dan SAS yang bisa diisi.
                  {' '}<Link to="/admin/tp" className="alert-link">Kelola Lingkup Materi &amp; TP →</Link>
                </CAlert>
              )}
              <GridNilai
                kolom={grid.kolom.map((c) => ({ kunci: c.kunci, judul: c.kode, keterangan: c.label }))}
                baris={grid.baris}
                server={ambilServer}
                draf={draf}
                setDraf={setDraf}
                konflik={konflik}
                bacaSaja={bacaSaja}
                kolomTerkunci={kolomTerkunci}
                alasanKolomTerkunci={alasanKolomTerkunci}
                onHapusKolom={!bacaSaja ? bukaKonfirmasiHapusKolom : undefined}
                kepalaAtas={
                  <CTableRow>
                    <CTableHeaderCell colSpan={2} />
                    {kelompokLm(grid.kolom).map((g, i) => (
                      <CTableHeaderCell key={i} colSpan={g.jumlah} className="text-center small text-body-secondary">{g.nama}</CTableHeaderCell>
                    ))}
                    <CTableHeaderCell />
                  </CTableRow>
                }
                kolomEkstra={[{
                  judul: 'Kelengkapan',
                  isi: (b) => {
                    const l = lengkapMap.get(b.id_siswa);
                    if (!l) return null;
                    return l.lengkap
                      ? <CBadge color="success">Lengkap</CBadge>
                      : <span className="small text-danger">Belum: {[l.slm === 0 && 'SLM', !l.sas && 'SAS'].filter(Boolean).join(', ')}</span>;
                  },
                }]}
              />
              <div
                className="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top"
                style={{ position: 'sticky', bottom: 0, zIndex: 2, backgroundColor: 'var(--cui-card-bg, var(--cui-body-bg))' }}
              >
                <span className="small text-body-secondary">
                  Panah 4 arah / Enter pindah sel · tempel blok 2D dari Excel · Ctrl+S simpan · ikon tempat sampah di kepala kolom untuk hapus 1 kolom
                </span>
                {!bacaSaja && (
                  <div className="d-flex flex-wrap gap-2">
                    <CButton
                      color="secondary"
                      variant="outline"
                      disabled={berubah.length === 0 || simpan.isPending || simpanDanHitung.isPending}
                      title={berubah.length === 0 ? 'Belum ada perubahan nilai' : undefined}
                      onClick={() => setDraf({})}
                    >
                      Batalkan
                    </CButton>
                    <CButton
                      color="primary"
                      disabled={berubah.length === 0 || galat || simpan.isPending || simpanDanHitung.isPending}
                      title={galat ? 'Perbaiki nilai tidak valid terlebih dulu' : berubah.length === 0 ? 'Belum ada perubahan nilai' : 'Simpan (Ctrl+S)'}
                      onClick={klikSimpan}
                    >
                      Simpan{berubah.length ? ` (${berubah.length} berubah)` : ''}
                    </CButton>
                    <CButton
                      color="success"
                      disabled={galat || simpan.isPending || hitung.isPending || simpanDanHitung.isPending}
                      title={galat ? 'Perbaiki nilai tidak valid terlebih dulu' : `Simpan semua perubahan lalu hitung nilai rapor ${jenisRapor}`}
                      onClick={klikSimpanDanHitung}
                    >
                      {simpanDanHitung.isPending ? <CSpinner size="sm" /> : `Simpan & Hitung ${jenisRapor}`}
                    </CButton>
                  </div>
                )}
              </div>
            </PanelCard>

            <PanelCard judul="Hitung nilai rapor">
              <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                <CFormSelect size="sm" value={jenisRapor} onChange={(e) => setJenisRapor(e.target.value as JenisRapor)} style={{ width: 'auto' }} aria-label="Jenis rapor">
                  {JENIS_RAPOR_LIST.map((j) => <option key={j} value={j}>{j === 'SAS' ? 'Rapor akhir semester (SAS)' : 'Rapor tengah semester (STS)'}</option>)}
                </CFormSelect>
                <CButton
                  color="success"
                  disabled={!bolehTulis || hitung.isPending || berubah.length > 0}
                  title={!bolehTulis ? 'Mode baca saja' : berubah.length > 0 ? 'Simpan perubahan dulu atau gunakan tombol Simpan & Hitung di atas' : undefined}
                  onClick={klikHitung}
                >
                  {hitung.isPending ? <CSpinner size="sm" /> : 'Hitung nilai rapor'}
                </CButton>
                {berubah.length > 0 && <span className="small text-body-secondary">Simpan perubahan dulu sebelum menghitung, atau pakai &ldquo;Simpan &amp; Hitung {jenisRapor}&rdquo;.</span>}
              </div>
              {hasilHitung && (
                <CAlert color={hasilHitung.belum_lengkap ? 'warning' : 'success'} className="mb-0">
                  {ringkasHitung(hasilHitung)}
                  {hasilHitung.belum_lengkap > 0 && <div className="small mt-1">Siswa belum lengkap (tanpa SLM atau tanpa {jenisRapor}) nilai akhirnya kosong dan rapornya belum bisa disahkan. Lihat kolom Kelengkapan.</div>}
                </CAlert>
              )}
              <p className="small text-body-secondary mb-0 mt-2">Hitung ulang aman diulang sebelum rapor disahkan dan tidak menghapus deskripsi yang ditulis guru/wali kelas.</p>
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
          </>
        )
      ))}

      <CModal visible={kolomHapusTarget !== null} onClose={() => setKolomHapusTarget(null)} alignment="center">
        <CModalHeader><CModalTitle>Hapus Kolom Penilaian · {kolomHapusTarget?.kode}</CModalTitle></CModalHeader>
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
          {kolomHapusTarget?.jenis_sumatif === 'SLM' && kolomHapusTarget.id_rombel_tp && (
            <CFormCheck
              id="cek-hapus-tp-rombel"
              className="mt-2"
              label="Hapus juga TP khusus rombel ini bila tidak lagi dirujuk oleh penilaian formatif atau rapor"
              checked={hapusTpRombel}
              onChange={(e) => setHapusTpRombel(e.target.checked)}
            />
          )}
          <p className="small text-body-secondary mt-2 mb-0">
            Setelah penghapusan selesai, jalankan <strong>Hitung nilai rapor</strong> agar nilai akhir rapor diperbarui.
          </p>
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" disabled={hapusKolomMut.isPending} onClick={() => setKolomHapusTarget(null)}>Batal</CButton>
          <CButton color="danger" disabled={hapusKolomMut.isPending} onClick={eksekusiHapusKolom}>
            {hapusKolomMut.isPending ? <CSpinner size="sm" /> : 'Ya, Hapus Kolom'}
          </CButton>
        </CModalFooter>
      </CModal>

      <ModalAlasanOverride
        visible={overrideAksi !== null}
        judul={
          overrideAksi?.jenis === 'hitung' ? `Hitung rapor ${jenisRapor} di luar periode`
            : overrideAksi?.jenis === 'simpan_hitung' ? `Simpan & hitung rapor ${jenisRapor} di luar periode`
              : overrideAksi?.jenis === 'hapus_kolom' ? `Hapus kolom ${overrideAksi.kolom.kode} di luar periode`
                : 'Simpan nilai di luar periode'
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
          else hapusKolomMut.mutate({ kolom: aksi.kolom, hapusTpRombel: aksi.hapusTpRombel, alasan });
        }}
      />
    </>
  );
}
