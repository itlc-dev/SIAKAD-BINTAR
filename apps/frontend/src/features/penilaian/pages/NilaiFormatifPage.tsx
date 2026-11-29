import { CAlert, CBadge, CButton, CFormSelect, CSpinner } from '@coreui/react';
import type { SelNilai } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { useSesi } from '../../auth/sesi';
import { daftarPeriodeInput, gridFormatif, simpanFormatif } from '../api';
import { BannerPeriodeInput } from '../BannerPeriodeInput';
import { GridNilai } from '../GridNilai';
import { useJagaPerubahan } from '../jaga-perubahan';
import { ModalAlasanOverride } from '../ModalAlasanOverride';
import { adaGalat, buangDraf, keItem, kelompokTp, kunciSel, kunciTersimpan, selBerubah, selKonflik, TEKNIK_FORMATIF, type PetaDraf } from '../nilai';
import { periodeTertutup } from '../periode';
import { usePilihanPengampu } from '../pilihan-pengampu';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-18 Input Nilai Formatif (F5-02 MVP). Pilih pengampu lalu TP; satu kolom nilai per siswa. Aturan simpan, konflik 409, rapor
 * terkunci, dan tempel dari Excel sama dengan ADM-19. Teknik penilaian dipilih sekali untuk sel baru (GAP-07); sel yang sudah
 * tersimpan menampilkan tekniknya.
 */
export function NilaiFormatifPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const adalahAdmin = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const [params, setParams] = useSearchParams();
  const pilihan = usePilihanPengampu();
  const idPengampu = params.get('id_pengampu') || pilihan.daftar[0]?.id || '';
  const idTpParam = params.get('id_tp') || '';
  const [draf, setDraf] = useState<PetaDraf>({});
  const [konflik, setKonflik] = useState<Set<string>>(new Set());
  const [teknik, setTeknik] = useState<string>(TEKNIK_FORMATIF[0]);
  const [mintaAlasan, setMintaAlasan] = useState(false);

  const q = useQuery({
    queryKey: [jenjang, 'penilaian', 'formatif', idPengampu, idTpParam],
    queryFn: () => gridFormatif(idPengampu, idTpParam || undefined),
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
  const idTp = grid?.id_tp ?? '';
  const server = useMemo(() => new Map<string, SelNilai & { teknik_penilaian: string | null }>((grid?.baris ?? []).map((b) => [kunciSel(b.id_siswa, idTp), b.sel])), [grid, idTp]);
  const ambilServer = (k: string) => server.get(k);

  useEffect(() => { setDraf({}); setKonflik(new Set()); }, [idPengampu, idTp]);
  const berubah = selBerubah(draf, ambilServer);
  const galat = adaGalat(draf);
  useJagaPerubahan(berubah.length > 0);

  const simpan = useMutation({
    mutationFn: (alasan?: string) => simpanFormatif(idPengampu, idTp, keItem(draf, berubah).map((i) => ({
      id_siswa: i.id_siswa, nilai: i.nilai, versi: i.versi, teknik_penilaian: i.versi === null ? teknik : undefined,
    })), alasan),
    onSuccess: async (r) => {
      setDraf((d) => buangDraf(d, kunciTersimpan(r.data.sel)));
      setKonflik(new Set());
      await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'formatif', idPengampu] });
      dialog.sukses(r.message);
    },
    onError: async (e) => {
      if (e instanceof ApiError && e.status === 409) {
        const sel = selKonflik(e.errors);
        setKonflik(sel);
        setDraf((d) => buangDraf(d, sel));
      }
      if (e instanceof ApiError && (e.status === 409 || e.status === 423)) {
        await qc.invalidateQueries({ queryKey: [jenjang, 'penilaian', 'formatif', idPengampu] });
      }
      dialog.gagal(pesanGalat(e));
    },
  });

  const klikSimpan = () => {
    if (grid && adalahAdmin && periodeTertutup(periodeQ.data?.data ?? [], 'HARIAN', grid.pengampu.id_semester, grid.pengampu.id_rombel)) {
      setMintaAlasan(true);
      return;
    }
    simpan.mutate(undefined);
  };

  const atur = async (ubah: Record<string, string>) => {
    if (berubah.length && !(await dialog.konfirmasi({ pesan: `${berubah.length} nilai belum disimpan dan akan dibuang. Lanjutkan?`, tombol: 'Buang perubahan' }))) return;
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(ubah)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, { replace: true });
  };

  const tp = grid?.tujuan_pembelajaran ?? [];
  const tpAktif = tp.find((t) => t.id === idTp);
  const terisi = (grid?.baris ?? []).filter((b) => b.sel.nilai !== null).length;

  return (
    <>
      <h4 className="mb-3">Nilai Formatif</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Kelas:
          <CFormSelect size="sm" value={idPengampu} onChange={(e) => void atur({ id_pengampu: e.target.value, id_tp: '' })} style={{ width: 'auto' }}>
            {pilihan.daftar.length === 0 && <option value="">Tidak ada mapel yang Anda ampu</option>}
            {pilihan.daftar.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </CFormSelect>
        </label>
        {tp.length > 0 && (
          <label className="d-flex align-items-center gap-2">
            TP:
            <CFormSelect size="sm" value={idTp} onChange={(e) => void atur({ id_tp: e.target.value })} style={{ width: 'auto', maxWidth: 420 }}>
              {kelompokTp(tp).map((g) => (
                <optgroup key={g.lm} label={g.lm}>
                  {g.tp.map((t) => <option key={t.id} value={t.id}>{t.kode_tp} · {t.deskripsi_tp.slice(0, 60)}</option>)}
                </optgroup>
              ))}
            </CFormSelect>
          </label>
        )}
        <label className="d-flex align-items-center gap-2" title="Teknik untuk nilai yang baru diisi (GAP-07, sementara)">
          Teknik (nilai baru):
          <CFormSelect size="sm" value={teknik} onChange={(e) => setTeknik(e.target.value)} style={{ width: 'auto' }}>
            {TEKNIK_FORMATIF.map((t) => <option key={t} value={t}>{t}</option>)}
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
            Rombel <strong>{grid.pengampu.nama_rombel}</strong> memakai <strong>Kurikulum 2013</strong> (penilaian Pengetahuan &amp; Keterampilan, bukan asesmen formatif per TP).
            <div className="mt-2">
              <Link className="btn btn-sm btn-primary" to={`/admin/penilaian/sumatif?id_pengampu=${encodeURIComponent(idPengampu)}`}>
                Buka Grid Nilai K13
              </Link>
            </div>
          </CAlert>
        ) : tp.length === 0 ? (
          <CAlert color="warning">Mapel ini belum punya tujuan pembelajaran untuk tingkat {grid.pengampu.tingkat}.</CAlert>
        ) : (
          <>
          <BannerPeriodeInput idSemester={grid.pengampu.id_semester} idRombel={grid.pengampu.id_rombel} jenis={['HARIAN']} />
          <PanelCard
            judul={`${grid.pengampu.nama_mapel} · ${grid.pengampu.nama_rombel}${tpAktif ? ` · ${tpAktif.kode_tp}` : ''}`}
            aksi={<CBadge color={terisi === grid.baris.length ? 'success' : 'secondary'}>Terisi {terisi}/{grid.baris.length}</CBadge>}
          >
            {tpAktif && <p className="small text-body-secondary">{tpAktif.deskripsi_tp}</p>}
            <GridNilai
              kolom={[{ kunci: idTp, judul: 'Nilai (0-100)' }]}
              baris={grid.baris} server={ambilServer} draf={draf} setDraf={setDraf} konflik={konflik}
              kolomEkstra={[{ judul: 'Teknik', isi: (b) => server.get(kunciSel(b.id_siswa, idTp))?.teknik_penilaian ?? <span className="text-body-secondary">-</span> }]}
            />
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span className="small text-body-secondary">Enter/panah pindah baris · tempel satu kolom dari Excel/Classroom · kosongkan sel untuk menghapus nilai</span>
              <div className="d-flex gap-2">
                <CButton color="secondary" variant="outline" disabled={berubah.length === 0 || simpan.isPending} onClick={() => setDraf({})}>Batalkan</CButton>
                <CButton color="primary" disabled={berubah.length === 0 || galat || simpan.isPending} onClick={klikSimpan}>
                  Simpan{berubah.length ? ` (${berubah.length} berubah)` : ''}
                </CButton>
              </div>
            </div>
          </PanelCard>
          </>
        )
      ))}

      <ModalAlasanOverride
        visible={mintaAlasan}
        judul="Simpan nilai formatif di luar periode"
        memproses={simpan.isPending}
        onTutup={() => setMintaAlasan(false)}
        onKonfirmasi={(alasan) => { setMintaAlasan(false); simpan.mutate(alasan); }}
      />
    </>
  );
}
