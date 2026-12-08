import { CAlert, CBadge, CButton, CCard, CCardBody, CCardHeader, CFormInput, CFormLabel, CFormSelect, CFormTextarea, CListGroup, CListGroupItem, CSpinner } from '@coreui/react';
import type { DispensasiHasil, HariDispensasi, SiswaKasir } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { cariSiswaKasir, daftarTagihan, shiftAktif } from '../../keuangan/api';
import { rupiah } from '../../keuangan/keuangan';
import { beriDispensasi, statusKartu } from '../api';
import { bodyDispensasi, bolehDispensasi, hariTerakhirBerlaku, keadaanKartu, labelKe, labelPilihanHari, periksaDispensasi, pilihanHari, pilihanUnik } from '../dispensasi';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

const ALASAN_CEPAT = [
  'Menunggu gaji orang tua, berjanji melunasi minggu ini',
  'Orang tua sedang mengurus cicilan ke bendahara sekolah',
  'Rekomendasi wali kelas / pertimbangan keringanan sementara',
] as const;

interface StateDispensasi {
  siswa?: Partial<SiswaKasir> & { id: string; nama_lengkap: string };
}

/**
 * KSR-03 Dispensasi kartu ujian (`UX-WF-B1`). Kasir memberi izin sementara 1–7 hari kepada siswa yang menunggak.
 * Identitas siswa dibawa via `location.state` dengan fallback query `/keuangan/tagihan?id_siswa=` agar nama siswa selalu jelas.
 */
export function DispensasiKartuPage() {
  const dialog = useDialog();
  const qc = useQueryClient();
  const jenjang = host.jenjang ?? 'YAYASAN';
  const location = useLocation();
  const stateSiswa = (location.state as StateDispensasi | null)?.siswa;
  const [params, setParams] = useSearchParams();
  const idSiswaUrl = params.get('id_siswa') ?? '';
  const inputCariRef = useRef<HTMLInputElement>(null);
  const [kata, setKata] = useState('');
  const [tunda, setTunda] = useState('');
  const [pilih, setPilih] = useState<SiswaKasir | null>(() => (
    stateSiswa && (!idSiswaUrl || stateSiswa.id === idSiswaUrl)
      ? {
          id: stateSiswa.id,
          nama_lengkap: stateSiswa.nama_lengkap,
          nis: stateSiswa.nis ?? null,
          nisn: stateSiswa.nisn ?? null,
          nama_rombel: stateSiswa.nama_rombel ?? null,
          total_tunggakan: stateSiswa.total_tunggakan ?? 0,
        }
      : null
  ));
  const [hari, setHari] = useState<HariDispensasi | null>(null);
  const [alasan, setAlasan] = useState('');
  const [salah, setSalah] = useState<string | null>(null);
  const [hasil, setHasil] = useState<DispensasiHasil | null>(null);

  const shift = useQuery({ queryKey: [jenjang, 'kasir', 'shift-aktif'], queryFn: shiftAktif });
  useEffect(() => {
    const t = setTimeout(() => setTunda(kata.trim()), 300);
    return () => clearTimeout(t);
  }, [kata]);
  const cari = useQuery({ queryKey: [jenjang, 'kasir', 'siswa', tunda], queryFn: () => cariSiswaKasir(tunda), enabled: tunda.length >= 2 && !idSiswaUrl && !pilih });

  const idSiswa = idSiswaUrl || pilih?.id || '';
  // Fallback nama/NIS siswa jika dibuka langsung via URL `?id_siswa=` tanpa `location.state` (UX-WF-B1).
  const fallbackSiswaQ = useQuery({
    queryKey: [jenjang, 'keuangan', 'tagihan', 'info-siswa', idSiswaUrl],
    queryFn: () => daftarTagihan({ id_siswa: idSiswaUrl, limit: 1 }),
    enabled: Boolean(idSiswaUrl) && !pilih,
    retry: false,
  });
  const infoFallback = fallbackSiswaQ.data?.data[0];

  const status = useQuery({ queryKey: [jenjang, 'ujian', 'status', idSiswa], queryFn: () => statusKartu(idSiswa), enabled: !!idSiswa });
  const s = status.data?.data;
  const namaSiswa = pilih?.nama_lengkap ?? infoFallback?.nama_siswa ?? (idSiswaUrl ? `Siswa (${idSiswaUrl.slice(0, 8)}…)` : '');
  const labelSiswaLengkap = pilih
    ? `${pilih.nama_lengkap} (${pilih.nis ?? '-'} · ${pilih.nama_rombel ?? '-'})`
    : infoFallback
      ? `${infoFallback.nama_siswa} (${infoFallback.nis ?? '-'})`
      : fallbackSiswaQ.isLoading
        ? 'Memuat identitas siswa…'
        : namaSiswa;

  const opsi = useMemo(() => (s ? pilihanUnik(pilihanHari(new Date(), s.periode.tgl_selesai, s.maks_hari_dispensasi)) : []), [s]);
  useEffect(() => { setHari(null); setAlasan(''); setSalah(null); setHasil(null); }, [idSiswa]);

  const kirim = useMutation({
    mutationFn: () => beriDispensasi(bodyDispensasi(idSiswa, s!.periode.id, hari!, alasan)),
    onSuccess: async (r) => {
      setHasil(r.data);
      setHari(null);
      setAlasan('');
      await qc.invalidateQueries({ queryKey: [jenjang, 'ujian'] });
      await qc.invalidateQueries({ queryKey: [jenjang, 'kasir'] });
      dialog.sukses(r.message);
    },
    onError: (e) => setSalah(pesanGalat(e)),
  });

  async function klikBeri() {
    if (!s) return;
    const g = periksaDispensasi(hari, alasan);
    setSalah(g);
    if (g || hari === null) return;
    const p = opsi.find((x) => x.hari === hari);
    const ya = await dialog.konfirmasi({
      pesan: `Beri dispensasi kartu ujian ${s.periode.jenis_ujian} kepada ${namaSiswa}, tunggakan ${rupiah(s.tunggakan)}, berlaku sampai ${p ? tanggalIndonesia(p.sampaiTanggal) : `${hari} hari`}. `
        + `Setelah itu kartunya terblokir lagi sampai lunas atau dispensasi diperpanjang.`,
      tombol: 'Ya, Beri Dispensasi!',
    });
    if (ya) kirim.mutate();
  }

  function ganti() {
    setPilih(null);
    setKata('');
    setTunda('');
    if (idSiswaUrl) setParams({});
    setTimeout(() => inputCariRef.current?.focus(), 0);
  }

  if (shift.isLoading) return <CSpinner size="sm" />;
  if (shift.isSuccess && !shift.data.data) {
    return <CAlert color="warning">Belum ada shift yang dibuka. <Link to="/kasir">Buka shift dulu</Link> sebelum memberi dispensasi: dispensasi dicatat ke shift yang sedang berjalan.</CAlert>;
  }

  const keadaan = s ? keadaanKartu(s) : null;
  const ke = s ? labelKe(s.kali_pengajuan_override) : null;

  return (
    <>
      <h4 className="mb-3">Dispensasi Kartu Ujian</h4>
      <CCard className="mb-3" style={{ maxWidth: 760 }}>
        <CCardHeader>1. Siswa</CCardHeader>
        <CCardBody>
          {idSiswa ? (
            <div className="d-flex justify-content-between align-items-center gap-2 flex-wrap">
              <div className="fw-semibold">{labelSiswaLengkap}</div>
              <CButton size="sm" color="secondary" variant="outline" onClick={ganti}>Ganti siswa</CButton>
            </div>
          ) : (
            <>
              <CFormInput
                ref={inputCariRef}
                autoFocus
                placeholder="Cari nama, NIS, atau NISN (minimal 2 huruf)"
                value={kata}
                onChange={(e) => setKata(e.target.value)}
              />
              {cari.isFetching && <CSpinner size="sm" className="mt-2" />}
              {cari.data && (
                <CListGroup className="mt-2">
                  {cari.data.data.length === 0 && <CListGroupItem className="text-body-secondary">Tidak ditemukan</CListGroupItem>}
                  {cari.data.data.map((x) => (
                    <CListGroupItem key={x.id} as="button" className="d-flex justify-content-between" onClick={() => setPilih(x)}>
                      <span>{x.nama_lengkap} <span className="small text-body-secondary">({x.nis ?? '-'} · {x.nama_rombel ?? '-'})</span></span>
                      {x.total_tunggakan > 0 && <CBadge color="danger">Tunggakan {rupiah(x.total_tunggakan)}</CBadge>}
                    </CListGroupItem>
                  ))}
                </CListGroup>
              )}
            </>
          )}
        </CCardBody>
      </CCard>

      {idSiswa && status.isLoading && <CSpinner size="sm" />}
      {status.isError && <CAlert color="danger" style={{ maxWidth: 760 }}>{pesanGalat(status.error)}</CAlert>}

      {s && keadaan && (
        <CCard className="mb-3" style={{ maxWidth: 760 }}>
          <CCardHeader>2. Status kartu · {s.periode.jenis_ujian} ({tanggalIndonesia(s.periode.tgl_mulai)} - {tanggalIndonesia(s.periode.tgl_selesai)})</CCardHeader>
          <CCardBody>
            {keadaan === 'LUNAS' && <CAlert color="success" className="mb-0">Lunas, kartu reguler bisa dicetak. Dispensasi tidak diperlukan.</CAlert>}
            {keadaan === 'AKTIF' && (
              <CAlert color="warning" className="mb-0">
                Dispensasi aktif sampai <b>{s.batas_waktu_sementara ? hariTerakhirBerlaku(s.batas_waktu_sementara) : '-'}</b> pukul 23.59 WIB. Kartu sementara bisa dicetak.
                {ke && <div className="small mt-1">{ke}</div>}
              </CAlert>
            )}
            {keadaan === 'MENUNGGAK' && <CAlert color="danger" className="mb-0">Menunggak {rupiah(s.tunggakan)}. Kartu tidak bisa dicetak.</CAlert>}
            {keadaan === 'BERAKHIR' && (
              <CAlert color="danger" className="mb-0">
                Dispensasi sebelumnya sudah berakhir, tunggakan masih {rupiah(s.tunggakan)}. Bisa diperpanjang dengan dispensasi baru.
                {ke && <div className="small mt-1">Sudah {s.kali_pengajuan_override} kali diberi dispensasi pada periode ini.</div>}
              </CAlert>
            )}
          </CCardBody>
        </CCard>
      )}

      {s && bolehDispensasi(s) && !hasil && (
        <CCard className="mb-3" style={{ maxWidth: 760 }}>
          <CCardHeader>3. {keadaan === 'BERAKHIR' ? `Perpanjang dispensasi (dispensasi ke-${s.kali_pengajuan_override + 1})` : 'Beri dispensasi'}</CCardHeader>
          <CCardBody>
            {s.maks_hari_dispensasi === null && (
              <CAlert color="warning">Batas hari dispensasi belum dikonfigurasi untuk jenjang ini. Minta Super Admin mengisinya; sementara dipakai 1 sampai 7 hari dan server yang menentukan.</CAlert>
            )}
            {opsi.length === 0 ? (
              <CAlert color="info" className="mb-0">Periode ujian sudah berakhir, dispensasi tidak bisa diberikan lagi.</CAlert>
            ) : (
              <>
                <CFormLabel htmlFor="hari">Berlaku selama <span className="text-danger">*</span></CFormLabel>
                <CFormSelect id="hari" value={hari ?? ''} invalid={salah === 'Pilih lama dispensasi'} onChange={(e) => { setHari(e.target.value ? (Number(e.target.value) as HariDispensasi) : null); setSalah(null); }}>
                  <option value="">Pilih lama dispensasi…</option>
                  {opsi.map((p) => <option key={p.hari} value={p.hari}>{labelPilihanHari(p)}</option>)}
                </CFormSelect>
                <div className="small text-body-secondary mt-1">Dihitung dari hari ini sampai pukul 23.59 WIB hari terakhir, tidak melewati akhir periode ujian.</div>
                <CFormLabel htmlFor="alasan" className="mt-3">Alasan dispensasi <span className="text-danger">*</span></CFormLabel>
                <div className="d-flex flex-wrap gap-1 mb-2">
                  {ALASAN_CEPAT.map((chip) => (
                    <CButton
                      key={chip}
                      size="sm"
                      color="secondary"
                      variant="outline"
                      className="py-0 px-2"
                      onClick={() => { setAlasan(chip); setSalah(null); }}
                    >
                      + {chip}
                    </CButton>
                  ))}
                </div>
                <CFormTextarea id="alasan" rows={3} maxLength={500} value={alasan} placeholder="mis. Menunggu gaji orang tua, akan melunasi minggu ini"
                  onChange={(e) => { setAlasan(e.target.value); setSalah(null); }} />
                {salah && <CAlert color="danger" className="mt-2 mb-0 py-2">{salah}</CAlert>}
                <CButton color="primary" className="mt-3" disabled={kirim.isPending} onClick={() => void klikBeri()}>
                  {kirim.isPending ? <CSpinner size="sm" /> : keadaan === 'BERAKHIR' ? 'Perpanjang Dispensasi' : 'Beri Dispensasi'}
                </CButton>
              </>
            )}
          </CCardBody>
        </CCard>
      )}

      {hasil && (
        <CAlert color="success" style={{ maxWidth: 760 }}>
          <div className="fw-semibold">Siswa bisa mencetak kartu sementara sampai {hariTerakhirBerlaku(hasil.berlaku_sampai)}, pukul 23.59 WIB.</div>
          <div className="small mt-1">
            Dispensasi ke-{hasil.kali_pengajuan_override} · tunggakan saat ini {rupiah(hasil.tunggakan)}
            {hasil.dipotong_periode && ' · dipotong akhir periode ujian'}.
          </div>
          <div className="mt-2">
            <CButton size="sm" color="success" variant="outline" onClick={ganti}>Siswa Berikutnya →</CButton>
          </div>
        </CAlert>
      )}
    </>
  );
}
