import { CAlert, CBadge, CButton, CFormSelect, CSpinner } from '@coreui/react';
import type { SelNilai, SimpanFormatifItem } from '@siakad/shared-types';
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
import { adaGalat, bacaNilai, buangDraf, kelompokTp, kunciSel, kunciTersimpan, selBerubah, selKonflik, TEKNIK_FORMATIF, type PetaDraf } from '../nilai';
import { PemilihPengampu } from '../PemilihPengampu';
import { periodeTertutup } from '../periode';
import { usePilihanPengampu } from '../pilihan-pengampu';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-18 Input Nilai Formatif (F5-02 MVP). Pilih pengampu lalu TP; satu kolom nilai + teknik penilaian per siswa.
 * Dropdown Teknik di toolbar menentukan teknik bawaan untuk nilai baru sekaligus tombol "Terapkan ke semua" untuk mengubah teknik seluruh
 * siswa yang sudah memiliki nilai; setiap baris juga dapat diubah tekniknya langsung di kolom Teknik.
 */
export function NilaiFormatifPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const adalahAdmin = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const bolehTulis = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'GURU', 'WALI_KELAS'], host.jenjang);
  const [params, setParams] = useSearchParams();
  const pilihan = usePilihanPengampu();
  const idPengampu = params.get('id_pengampu') || pilihan.daftar[0]?.id || '';
  const idTpParam = params.get('id_tp') || '';
  const [draf, setDraf] = useState<PetaDraf>({});
  const [drafTeknik, setDrafTeknik] = useState<Record<string, string>>({});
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
  const server = useMemo(
    () => new Map<string, SelNilai & { teknik_penilaian: string | null }>((grid?.baris ?? []).map((b) => [kunciSel(b.id_siswa, idTp), b.sel])),
    [grid, idTp],
  );
  const ambilServer = (k: string) => server.get(k);

  useEffect(() => { setDraf({}); setDrafTeknik({}); setKonflik(new Set()); }, [idPengampu, idTp]);

  const nilaiEfektifSiswa = (idSiswa: string): { nilai: number | null; galat: string | null } => {
    const k = kunciSel(idSiswa, idTp);
    const entri = draf[k];
    if (entri) return bacaNilai(entri.teks);
    return { nilai: server.get(k)?.nilai ?? null, galat: null };
  };

  const berubahNilai = selBerubah(draf, ambilServer);
  const galat = adaGalat(draf);

  const itemSimpan = useMemo<SimpanFormatifItem[]>(() => {
    if (!grid || !idTp) return [];
    const setNilaiBerubah = new Set(berubahNilai);
    const hasil: SimpanFormatifItem[] = [];
    for (const b of grid.baris) {
      if (b.terkunci) continue;
      const k = kunciSel(b.id_siswa, idTp);
      const srv = server.get(k);
      const entri = draf[k];
      const parsed = entri ? bacaNilai(entri.teks) : { nilai: srv?.nilai ?? null, galat: null };
      if (parsed.galat) continue;

      const nilaiBerubah = setNilaiBerubah.has(k);
      const teknikBaru = drafTeknik[b.id_siswa];
      const teknikLama = srv?.teknik_penilaian ?? null;
      const teknikBerubah = teknikBaru !== undefined && parsed.nilai !== null && teknikBaru !== teknikLama;
      if (!nilaiBerubah && !teknikBerubah) continue;

      const versi = entri ? entri.versi : (srv?.versi ?? null);
      if (parsed.nilai === null) {
        hasil.push({ id_siswa: b.id_siswa, nilai: null, versi });
      } else if (versi === null) {
        hasil.push({ id_siswa: b.id_siswa, nilai: parsed.nilai, versi: null, teknik_penilaian: teknikBaru ?? teknik });
      } else {
        hasil.push({
          id_siswa: b.id_siswa,
          nilai: parsed.nilai,
          versi,
          ...(teknikBerubah ? { teknik_penilaian: teknikBaru } : {}),
        });
      }
    }
    return hasil;
  }, [grid, idTp, berubahNilai, server, draf, drafTeknik, teknik]);

  const jumlahPerubahan = Math.max(itemSimpan.length, berubahNilai.length);
  useJagaPerubahan(jumlahPerubahan > 0);

  const simpan = useMutation({
    mutationFn: (alasan?: string) => simpanFormatif(idPengampu, idTp, itemSimpan, alasan),
    onSuccess: async (r) => {
      const tersimpan = kunciTersimpan(r.data.sel);
      setDraf((d) => buangDraf(d, tersimpan));
      const siswaTersimpan = new Set(r.data.sel.map((s) => s.id_siswa));
      setDrafTeknik((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !siswaTersimpan.has(id))));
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

  const terapkanTeknikKeSemua = () => {
    if (!grid || !idTp) return;
    let jumlah = 0;
    const next = { ...drafTeknik };
    for (const b of grid.baris) {
      if (b.terkunci) continue;
      const eff = nilaiEfektifSiswa(b.id_siswa);
      if (eff.galat || eff.nilai === null) continue;
      const lama = server.get(kunciSel(b.id_siswa, idTp))?.teknik_penilaian ?? null;
      if (lama === teknik) {
        delete next[b.id_siswa];
      } else {
        next[b.id_siswa] = teknik;
        jumlah += 1;
      }
    }
    setDrafTeknik(next);
    if (jumlah === 0) dialog.sukses(`Semua siswa bernilai sudah memakai teknik ${teknik}`);
  };

  const atur = async (ubah: Record<string, string>): Promise<boolean> => {
    if (jumlahPerubahan && !(await dialog.konfirmasi({ pesan: `${jumlahPerubahan} perubahan belum disimpan dan akan dibuang. Lanjutkan?`, tombol: 'Buang perubahan' }))) return false;
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(ubah)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, { replace: true });
    return true;
  };

  const tp = grid?.tujuan_pembelajaran ?? [];
  const tpAktif = tp.find((t) => t.id === idTp);
  const terisi = (grid?.baris ?? []).filter((b) => nilaiEfektifSiswa(b.id_siswa).nilai !== null).length;
  const adaSiswaTerisi = (grid?.baris ?? []).some((b) => !b.terkunci && nilaiEfektifSiswa(b.id_siswa).nilai !== null);
  const harianTertutup = Boolean(grid && periodeTertutup(periodeQ.data?.data ?? [], 'HARIAN', grid.pengampu.id_semester, grid.pengampu.id_rombel));
  const bacaSaja = !bolehTulis || (harianTertutup && !adalahAdmin);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (!bacaSaja && itemSimpan.length > 0 && !galat && !simpan.isPending) {
          e.preventDefault();
          klikSimpan();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <h4 className="mb-3">Nilai Formatif</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <PemilihPengampu
          daftar={pilihan.daftar}
          tingkatList={pilihan.tingkatList}
          idPengampu={idPengampu}
          onPilih={(id) => atur({ id_pengampu: id, id_tp: '' })}
        />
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
        {tp.length > 0 && (
          <div className="d-flex align-items-center gap-2">
            <label className="d-flex align-items-center gap-2 mb-0" title="Teknik bawaan untuk nilai baru, atau klik Terapkan ke semua untuk mengubah teknik nilai yang sudah ada">
              Teknik:
              <CFormSelect size="sm" value={teknik} onChange={(e) => setTeknik(e.target.value)} style={{ width: 'auto' }}>
                {TEKNIK_FORMATIF.map((t) => <option key={t} value={t}>{t}</option>)}
              </CFormSelect>
            </label>
            <CButton
              size="sm"
              color="secondary"
              variant="outline"
              disabled={bacaSaja || !adaSiswaTerisi || simpan.isPending}
              onClick={terapkanTeknikKeSemua}
              title={bacaSaja ? 'Mode baca saja' : 'Ubah teknik penilaian seluruh siswa yang memiliki nilai pada TP ini ke teknik terpilih'}
            >
              Terapkan ke semua
            </CButton>
          </div>
        )}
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
            aksi={(
              <div className="d-flex align-items-center gap-2">
                {bacaSaja && <CBadge color="secondary">Mode Baca Saja</CBadge>}
                <CBadge color={terisi === grid.baris.length ? 'success' : 'secondary'}>Terisi {terisi}/{grid.baris.length}</CBadge>
              </div>
            )}
          >
            {tpAktif && <p className="small text-body-secondary">{tpAktif.deskripsi_tp}</p>}
            <GridNilai
              kolom={[{ kunci: idTp, judul: 'Nilai (0-100)' }]}
              baris={grid.baris} server={ambilServer} draf={draf} setDraf={setDraf} konflik={konflik}
              bacaSaja={bacaSaja}
              kolomEkstra={[{
                judul: 'Teknik',
                isi: (b) => {
                  const srv = server.get(kunciSel(b.id_siswa, idTp));
                  const eff = nilaiEfektifSiswa(b.id_siswa);
                  if (eff.nilai === null) return <span className="text-body-secondary">-</span>;
                  const aktif = drafTeknik[b.id_siswa] ?? (srv?.versi === null ? teknik : (srv?.teknik_penilaian ?? teknik));
                  if (b.terkunci || bacaSaja) return <span>{srv?.teknik_penilaian ?? '-'}</span>;
                  const opsi = TEKNIK_FORMATIF.includes(aktif as (typeof TEKNIK_FORMATIF)[number])
                    ? [...TEKNIK_FORMATIF]
                    : [aktif, ...TEKNIK_FORMATIF];
                  const diubah = drafTeknik[b.id_siswa] !== undefined && drafTeknik[b.id_siswa] !== (srv?.teknik_penilaian ?? null);
                  return (
                    <CFormSelect
                      size="sm"
                      aria-label={`Teknik penilaian ${b.nama_lengkap}`}
                      value={aktif}
                      className={diubah ? 'border-primary' : ''}
                      style={{ width: 'auto', minWidth: 120 }}
                      onChange={(e) => {
                        const baru = e.target.value;
                        setDrafTeknik((prev) => {
                          const next = { ...prev };
                          if (srv?.versi !== null && baru === (srv?.teknik_penilaian ?? null)) delete next[b.id_siswa];
                          else next[b.id_siswa] = baru;
                          return next;
                        });
                      }}
                    >
                      {opsi.map((t) => <option key={t} value={t}>{t}</option>)}
                    </CFormSelect>
                  );
                },
              }]}
            />
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span className="small text-body-secondary">
                Enter/panah pindah baris · tempel satu kolom dari Excel/Classroom · teknik dapat diubah per siswa atau lewat &ldquo;Terapkan ke semua&rdquo;
              </span>
              {!bacaSaja && (
                <div className="d-flex gap-2">
                  <CButton color="secondary" variant="outline" disabled={jumlahPerubahan === 0 || simpan.isPending} onClick={() => { setDraf({}); setDrafTeknik({}); }}>
                    Batalkan
                  </CButton>
                  <CButton color="primary" disabled={itemSimpan.length === 0 || galat || simpan.isPending} onClick={klikSimpan}>
                    Simpan{itemSimpan.length ? ` (${itemSimpan.length} berubah)` : ''}
                  </CButton>
                </div>
              )}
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
