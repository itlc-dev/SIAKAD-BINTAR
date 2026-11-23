import { CAlert, CBadge, CButton, CFormSelect, CSpinner, CTableHeaderCell, CTableRow } from '@coreui/react';
import { JENIS_RAPOR_LIST, type HitungRaporHasil, type JenisRapor, type JenisSumatif, type SelNilai } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { gridSumatif, hitungRapor, simpanSumatif } from '../api';
import { BannerPeriodeInput } from '../BannerPeriodeInput';
import { GridNilai } from '../GridNilai';
import { adaGalat, buangDraf, keItem, kelengkapan, kelompokLm, kunciSel, kunciTersimpan, ringkasHitung, selBerubah, selKonflik, type PetaDraf } from '../nilai';
import { usePilihanPengampu } from '../pilihan-pengampu';
import { useJagaPerubahan } from '../jaga-perubahan';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-19 Input Nilai Sumatif & Hitung Rapor (F5-02 MVP). Satu grid per pengampu: kolom SLM per TP (dikelompokkan per LM), STS, SAS.
 * Simpan mengirim hanya sel yang berubah beserta `versi`-nya; sel yang diubah pengguna lain ditolak 409 dan ditandai, isian lain
 * dipertahankan. "Hitung rapor" memanggil `POST /rapor/intrakurikuler/hitung` dan menampilkan hasilnya apa adanya.
 * Rombel K13: grid K13 di luar MVP (pesan "dalam pengembangan").
 */
export function NilaiSumatifPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const pilihan = usePilihanPengampu();
  const idPengampu = params.get('id_pengampu') || pilihan.daftar[0]?.id || '';
  const [draf, setDraf] = useState<PetaDraf>({});
  const [konflik, setKonflik] = useState<Set<string>>(new Set());
  const [jenisRapor, setJenisRapor] = useState<JenisRapor>('SAS');
  const [hasilHitung, setHasilHitung] = useState<HitungRaporHasil | null>(null);

  const q = useQuery({
    queryKey: [jenjang, 'penilaian', 'sumatif', idPengampu],
    queryFn: () => gridSumatif(idPengampu),
    enabled: idPengampu !== '',
    retry: false,
  });
  const grid = q.data?.data;
  const server = useMemo(() => {
    const peta = new Map<string, SelNilai>();
    for (const b of grid?.baris ?? []) for (const [kol, s] of Object.entries(b.sel)) peta.set(kunciSel(b.id_siswa, kol), s);
    return peta;
  }, [grid]);
  const ambilServer = (k: string) => server.get(k);
  const kolomPer = useMemo(() => new Map((grid?.kolom ?? []).map((c) => [c.kunci, c])), [grid]);

  useEffect(() => { setDraf({}); setKonflik(new Set()); setHasilHitung(null); }, [idPengampu]);
  const berubah = selBerubah(draf, ambilServer);
  const galat = adaGalat(draf);
  useJagaPerubahan(berubah.length > 0);

  const simpan = useMutation({
    mutationFn: () => simpanSumatif(idPengampu, keItem(draf, berubah).map((i) => {
      const c = kolomPer.get(i.kolom);
      return {
        id_siswa: i.id_siswa, jenis_sumatif: (c?.jenis_sumatif ?? i.kolom) as JenisSumatif,
        id_tujuan_pembelajaran: c?.id_tujuan_pembelajaran ?? null, nilai: i.nilai, versi: i.versi,
      };
    })),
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
    mutationFn: () => hitungRapor(idPengampu, jenisRapor),
    onSuccess: (r) => setHasilHitung(r.data),
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const gantiPengampu = async (id: string) => {
    if (berubah.length && !(await dialog.konfirmasi({ pesan: `${berubah.length} nilai belum disimpan dan akan dibuang. Lanjutkan?`, tombol: 'Buang perubahan' }))) return;
    const p = new URLSearchParams(params);
    p.set('id_pengampu', id);
    setParams(p, { replace: true });
  };

  const lengkap = (grid?.baris ?? []).map((b) => kelengkapan(b.sel));
  const jumlahLengkap = lengkap.filter((l) => l.lengkap).length;

  return (
    <>
      <h4 className="mb-3">Nilai Sumatif &amp; Hitung Rapor</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Kelas:
          <CFormSelect size="sm" value={idPengampu} onChange={(e) => void gantiPengampu(e.target.value)} style={{ width: 'auto' }}>
            {pilihan.daftar.length === 0 && <option value="">Tidak ada mapel yang Anda ampu</option>}
            {pilihan.daftar.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </CFormSelect>
        </label>
      </div>
      {pilihan.galat && <CAlert color="danger">{pesanGalat(pilihan.galat)}</CAlert>}
      {!pilihan.memuat && !pilihan.galat && pilihan.daftar.length === 0 && (
        <CAlert color="info">Anda belum tercatat sebagai pengampu mata pelajaran pada semester aktif.</CAlert>
      )}

      {idPengampu && (q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : grid && (
        grid.pengampu.jenis_kurikulum === 'K13' ? (
          <CAlert color="info">
            {grid.pengampu.nama_rombel} memakai Kurikulum 2013. Grid nilai K13 (pengetahuan dan keterampilan) sedang dalam pengembangan;
            untuk demo gunakan rombel Kurikulum Merdeka.
          </CAlert>
        ) : grid.pengampu.jenis_kurikulum === null ? (
          <CAlert color="warning">Kurikulum rombel {grid.pengampu.nama_rombel} belum diatur. Hubungi admin jenjang.</CAlert>
        ) : (
          <>
            <BannerPeriodeInput idSemester={grid.pengampu.id_semester} idRombel={grid.pengampu.id_rombel} jenis={['HARIAN', 'STS', 'SAS']} />
            <PanelCard
              judul={`${grid.pengampu.nama_mapel} · ${grid.pengampu.nama_rombel}`}
              aksi={<CBadge color={jumlahLengkap === grid.baris.length ? 'success' : 'warning'}>Lengkap {jumlahLengkap}/{grid.baris.length}</CBadge>}
            >
              {grid.kolom.length <= 2 && <CAlert color="warning">Mapel ini belum punya tujuan pembelajaran untuk tingkat {grid.pengampu.tingkat}; hanya STS dan SAS yang bisa diisi.</CAlert>}
              <GridNilai
                kolom={grid.kolom.map((c) => ({ kunci: c.kunci, judul: c.kode, keterangan: c.label }))}
                baris={grid.baris} server={ambilServer} draf={draf} setDraf={setDraf} konflik={konflik}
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
                    const l = lengkap[grid.baris.findIndex((x) => x.id_siswa === b.id_siswa)];
                    if (!l) return null;
                    return l.lengkap
                      ? <CBadge color="success">✓ Lengkap</CBadge>
                      : <span className="small text-danger">Belum: {[l.slm === 0 && 'SLM', !l.sas && 'SAS'].filter(Boolean).join(', ')}</span>;
                  },
                }]}
              />
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <span className="small text-body-secondary">
                  Enter/panah pindah baris · tempel satu kolom dari Excel mengisi ke bawah · kosongkan sel untuk menghapus nilai
                </span>
                <div className="d-flex gap-2">
                  <CButton color="secondary" variant="outline" disabled={berubah.length === 0 || simpan.isPending} onClick={() => setDraf({})}>Batalkan</CButton>
                  <CButton color="primary" disabled={berubah.length === 0 || galat || simpan.isPending} onClick={() => simpan.mutate()}>
                    Simpan{berubah.length ? ` (${berubah.length} berubah)` : ''}
                  </CButton>
                </div>
              </div>
            </PanelCard>

            <PanelCard judul="Hitung nilai rapor">
              <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                <CFormSelect size="sm" value={jenisRapor} onChange={(e) => setJenisRapor(e.target.value as JenisRapor)} style={{ width: 'auto' }} aria-label="Jenis rapor">
                  {JENIS_RAPOR_LIST.map((j) => <option key={j} value={j}>{j === 'SAS' ? 'Rapor akhir semester (SAS)' : 'Rapor tengah semester (STS)'}</option>)}
                </CFormSelect>
                <CButton color="success" disabled={hitung.isPending || berubah.length > 0} onClick={() => hitung.mutate()}>
                  {hitung.isPending ? <CSpinner size="sm" /> : 'Hitung nilai rapor'}
                </CButton>
                {berubah.length > 0 && <span className="small text-body-secondary">Simpan perubahan dulu sebelum menghitung.</span>}
              </div>
              {hasilHitung && (
                <CAlert color={hasilHitung.belum_lengkap ? 'warning' : 'success'} className="mb-0">
                  {ringkasHitung(hasilHitung)}
                  {hasilHitung.belum_lengkap > 0 && <div className="small mt-1">Siswa belum lengkap (tanpa SLM atau tanpa {jenisRapor}) nilai akhirnya kosong dan rapornya belum bisa disahkan. Lihat kolom Kelengkapan.</div>}
                </CAlert>
              )}
              <p className="small text-body-secondary mb-0 mt-2">Hitung ulang aman diulang sebelum rapor disahkan dan tidak menghapus deskripsi yang ditulis wali kelas.</p>
            </PanelCard>
          </>
        )
      ))}
    </>
  );
}
