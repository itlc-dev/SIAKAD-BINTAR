import {
  CAlert, CBadge, CButton, CFormCheck, CFormInput, CFormSelect, CFormTextarea, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle,
  CNav, CNavItem, CNavLink, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { labelSemester, type KeputusanRapor, type RaporCatatanSiswa } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { usePilihanRombel } from '../../absensi/pilihan-rombel';
import { useSesi } from '../../auth/sesi';
import { daftarSemester } from '../../kelas/api';
import { daftarPeriodeInput } from '../../penilaian/api';
import { BannerPeriodeInput } from '../../penilaian/BannerPeriodeInput';
import { ModalAlasanOverride } from '../../penilaian/ModalAlasanOverride';
import { periodeTertutup } from '../../penilaian/periode';
import { ajukanRapor, bukaPdfRapor, bukaPersetujuanRapor, catatanRapor, hitungRombelRapor, segarkanAbsensiRapor, simpanCatatanRapor } from '../api';
import {
  absensiBerubah, adaLmKurang, adaNilaiBasi, bisaDiajukan, bisaDibukaPersetujuan, bisaDiubah, kurangKeputusan, labelKeputusan, LABEL_STATUS, nilaiLengkap, periksaIsianCatatan,
  pesanHasilAksi, peringatanAjukan, peringatanKeputusan, peringatanKkmAjukan, ringkasHitungRombel, ringkasStatus, tampilanPdf, teksKelengkapan,
  WARNA_STATUS, type PesanAksi,
} from '../rapor';
import { TabLegerRapor } from '../TabLegerRapor';
import { TabNilaiDeskripsiRapor } from '../TabNilaiDeskripsiRapor';
import { TabSikapK13Rapor } from '../TabSikapK13Rapor';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

interface Isian {
  catatan: string;
  sakit: string;
  izin: string;
  alpha: string;
  keputusan: KeputusanRapor | '';
}

const TEMPLATE_CATATAN_WALI = [
  'Pertahankan semangat belajar dan kedisiplinan yang sudah baik.',
  'Aktif dalam kegiatan kelas; tingkatkan ketelitian saat mengerjakan tugas.',
  'Menunjukkan perkembangan positif; terus berlatih secara konsisten di rumah.',
  'Perlu meningkatkan kehadiran dan fokus belajar agar capaian semakin optimal.',
] as const;

type TabRapor = 'ringkasan' | 'nilai' | 'sikap' | 'leger';
const TAB_SAH: readonly TabRapor[] = ['ringkasan', 'nilai', 'sikap', 'leger'];

const keIsian = (b: RaporCatatanSiswa): Isian => ({
  catatan: b.catatan_wali_kelas ?? '', sakit: String(b.sakit), izin: String(b.izin), alpha: String(b.alpha), keputusan: b.keputusan ?? '',
});
const angka = (v: string): number => Math.max(0, Math.min(366, Number.parseInt(v, 10) || 0));
const galatIsian = (b: RaporCatatanSiswa | null, i: Isian): string[] =>
  b ? periksaIsianCatatan(b, { sakit: angka(i.sakit), izin: angka(i.izin), alpha: angka(i.alpha), keputusan: i.keputusan }) : [];

/**
 * ADM-20 Rapor Kelas (F5-05, F5-06). Wali kelas melihat kesiapan rapor rombelnya, menghitung semua mapel, mengisi catatan, kehadiran, dan
 * keputusan, lalu mengajukan ke kepala sekolah. AJ, KS, dan WK hanya melihat. Pengajuan diproses per siswa: yang ditolak database
 * (nilai belum lengkap, keputusan kosong di semester genap) dilaporkan per siswa tanpa membatalkan yang lain. PDF siswa yang sudah
 * disetujui diunduh dari baris ini setelah pdf-worker selesai (USL-018).
 */
export function RaporKelasPage() {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehTulis = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'WALI_KELAS'], host.jenjang);
  const bolehBukaPersetujuan = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG'], host.jenjang);
  const [params, setParams] = useSearchParams();
  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const daftarSem = useMemo(() => semQ.data?.data ?? [], [semQ.data]);
  const semester = daftarSem.find((s) => s.id === params.get('id_semester')) ?? daftarSem.find((s) => s.is_active) ?? daftarSem[0];
  const idSemester = semester?.id ?? '';
  const genap = semester?.semester_ke === 2;

  const pilihan = usePilihanRombel(['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH'], idSemester || undefined);
  const idRombel = pilihan.daftar.some((r) => r.id === params.get('id_rombel'))
    ? (params.get('id_rombel') ?? '')
    : (pilihan.daftar[0]?.id ?? '');
  const [terpilih, setTerpilih] = useState<Set<string>>(new Set());
  const tabParam = params.get('tab') as TabRapor | null;
  const tabAktif: TabRapor = tabParam && TAB_SAH.includes(tabParam) ? tabParam : 'ringkasan';
  const [idSiswaCapaian, setIdSiswaCapaian] = useState('');
  const [pesan, setPesan] = useState<PesanAksi | null>(null);
  const [edit, setEdit] = useState<RaporCatatanSiswa | null>(null);
  const [isian, setIsian] = useState<Isian>({ catatan: '', sakit: '0', izin: '0', alpha: '0', keputusan: '' });
  const [bukaTarget, setBukaTarget] = useState<RaporCatatanSiswa | null>(null);
  const [alasanBuka, setAlasanBuka] = useState('');
  const [alasanCatatan, setAlasanCatatan] = useState('');
  const [modalKeputusanMassal, setModalKeputusanMassal] = useState(false);
  const [alasanMassal, setAlasanMassal] = useState('');
  const [overrideAksi, setOverrideAksi] = useState<
    | { jenis: 'hitung' }
    | { jenis: 'segarkan' }
    | { jenis: 'ajukan'; ids: string[] }
    | null
  >(null);

  const setTabAktif = (tab: TabRapor) => {
    const p = new URLSearchParams(params);
    if (tab === 'ringkasan') p.delete('tab');
    else p.set('tab', tab);
    setParams(p, { replace: true });
  };

  const periodeQ = useQuery({
    queryKey: [jenjang, 'penilaian', 'periode-input', idSemester],
    queryFn: () => daftarPeriodeInput(idSemester),
    enabled: idSemester !== '',
    retry: false,
  });
  const stsTertutup = idSemester !== '' && idRombel !== '' && periodeTertutup(periodeQ.data?.data ?? [], 'STS', idSemester, idRombel);
  const sasTertutup = idSemester !== '' && idRombel !== '' && periodeTertutup(periodeQ.data?.data ?? [], 'SAS', idSemester, idRombel);
  const diblokirPeriode = sasTertutup && !bolehBukaPersetujuan;

  const kunciData = [jenjang, 'rapor', 'catatan', idRombel, idSemester];
  const q = useQuery({
    queryKey: kunciData,
    queryFn: () => catatanRapor(idRombel, idSemester),
    enabled: idRombel !== '' && idSemester !== '',
    retry: false,
  });
  const baris = useMemo(() => q.data?.data ?? [], [q.data]);
  const adalahK13 = baris.some((b) => b.jenis_kurikulum === 'K13');
  const tabTampil = tabAktif === 'sikap' && !adalahK13 ? 'ringkasan' : tabAktif;
  const ringkas = ringkasStatus(baris);
  const dapatDiajukan = baris.filter(bisaDiajukan);
  const siapDiajukan = dapatDiajukan.filter((b) => nilaiLengkap(b) && !adaNilaiBasi(b) && !kurangKeputusan(b, genap));
  const belumKeputusan = baris.filter((b) => bisaDiubah(b) && !b.keputusan && b.pilihan_keputusan.length > 0);
  const jumlahAbsensiBerubah = baris.filter(absensiBerubah).length;
  const jumlahNilaiLengkap = baris.filter((b) => nilaiLengkap(b) && !adaNilaiBasi(b)).length;
  const jumlahCatatanSiap = baris.filter((b) => Boolean(b.catatan_wali_kelas?.trim()) && !kurangKeputusan(b, genap)).length;
  const namaSiswa = (id: string) => baris.find((b) => b.id_siswa === id)?.nama_lengkap;

  const segarkan = () => qc.invalidateQueries({ queryKey: [jenjang, 'rapor'] });

  const segarkanAbsensi = useMutation({
    mutationFn: (alasan?: string) => segarkanAbsensiRapor({ id_rombel: idRombel, id_semester: idSemester, ...(alasan ? { alasan_override: alasan } : {}) }),
    onSuccess: async (r) => {
      await segarkan();
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const hitung = useMutation({
    mutationFn: (alasan?: string) => hitungRombelRapor({ id_rombel: idRombel, id_semester: idSemester, jenis_rapor: 'SAS', ...(alasan ? { alasan_override: alasan } : {}) }),
    onSuccess: async (r) => {
      await segarkan();
      setPesan({ warna: r.data.gagal.length > 0 ? 'warning' : 'success', teks: ringkasHitungRombel(r.data), rincian: [] });
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const ajukan = useMutation({
    mutationFn: (p: { ids: string[]; alasan?: string }) => ajukanRapor({ id_siswa: p.ids, id_semester: idSemester, ...(p.alasan ? { alasan_override: p.alasan } : {}) }),
    onSuccess: async (r) => {
      setTerpilih(new Set());
      await segarkan();
      setPesan(pesanHasilAksi(r.data, 'diajukan', namaSiswa));
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const simpan = useMutation({
    mutationFn: (opsi: { baris: RaporCatatanSiswa; lanjut?: boolean }) => simpanCatatanRapor({
      id_siswa: opsi.baris.id_siswa, id_semester: idSemester, catatan_wali_kelas: isian.catatan.trim() === '' ? null : isian.catatan.trim(),
      sakit: angka(isian.sakit), izin: angka(isian.izin), alpha: angka(isian.alpha), keputusan: isian.keputusan === '' ? null : isian.keputusan,
      ...(sasTertutup && bolehBukaPersetujuan ? { alasan_override: alasanCatatan.trim() } : {}),
    }),
    onSuccess: async (r, vars) => {
      await segarkan();
      if (vars.lanjut) {
        const idx = baris.findIndex((x) => x.id_siswa === vars.baris.id_siswa);
        const berikut = baris.slice(idx + 1).find(bisaDiubah) ?? null;
        if (berikut) {
          setIsian(keIsian(berikut));
          setEdit(berikut);
          dialog.sukses(`Tersimpan. Lanjut ke ${berikut.nama_lengkap}`);
          return;
        }
      }
      setEdit(null);
      setAlasanCatatan('');
      dialog.sukses(r.message);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const keputusanMassal = useMutation({
    mutationFn: async () => {
      let berhasil = 0;
      for (const b of belumKeputusan) {
        const target = b.pilihan_keputusan.includes('LULUS') ? 'LULUS' : b.pilihan_keputusan.includes('NAIK') ? 'NAIK' : b.pilihan_keputusan[0];
        if (!target) continue;
        await simpanCatatanRapor({
          id_siswa: b.id_siswa,
          id_semester: idSemester,
          catatan_wali_kelas: b.catatan_wali_kelas,
          sakit: b.sakit,
          izin: b.izin,
          alpha: b.alpha,
          keputusan: target,
          ...(sasTertutup && bolehBukaPersetujuan ? { alasan_override: alasanMassal.trim() } : {}),
        });
        berhasil += 1;
      }
      return berhasil;
    },
    onSuccess: async (jumlah) => {
      setModalKeputusanMassal(false);
      setAlasanMassal('');
      await segarkan();
      dialog.sukses(`Keputusan awal ditetapkan untuk ${jumlah} siswa. Siswa yang tinggal kelas dapat diubah satu per satu di tombol Catatan.`);
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const bukaPersetujuan = useMutation({
    mutationFn: (b: RaporCatatanSiswa) => bukaPersetujuanRapor({ id_siswa: [b.id_siswa], id_semester: idSemester, alasan: alasanBuka.trim() }),
    onSuccess: async (r) => {
      setBukaTarget(null);
      setAlasanBuka('');
      await segarkan();
      setPesan(pesanHasilAksi(r.data, 'dibuka kembali ke Draft', namaSiswa));
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const pilihSemester = (id: string) => {
    const p = new URLSearchParams(params);
    p.set('id_semester', id);
    p.delete('id_rombel');
    setParams(p, { replace: true });
    setTerpilih(new Set());
    setPesan(null);
  };

  const pilihRombel = (id: string) => {
    const p = new URLSearchParams(params);
    p.set('id_rombel', id);
    setParams(p, { replace: true });
    setTerpilih(new Set());
    setPesan(null);
  };

  const ubahPilihan = (id: string, centang: boolean) => setTerpilih((s) => {
    const n = new Set(s);
    if (centang) n.add(id); else n.delete(id);
    return n;
  });
  const semuaTercentang = dapatDiajukan.length > 0 && dapatDiajukan.every((b) => terpilih.has(b.id_siswa));

  const kirimPengajuan = async () => {
    const dipilih = baris.filter((b) => terpilih.has(b.id_siswa));
    if (dipilih.length === 0) return;
    const peringatan = [peringatanAjukan(dipilih, genap), peringatanKkmAjukan(dipilih)].filter(Boolean).join(' ');
    const ya = await dialog.konfirmasi({
      pesan: `Ajukan ${dipilih.length} rapor ke kepala sekolah?${peringatan ? ` ${peringatan}` : ''} Setelah diajukan, catatan tidak bisa diubah sampai dikembalikan.`,
      tombol: 'Ya, Ajukan',
    });
    if (!ya) return;
    const ids = dipilih.map((b) => b.id_siswa);
    if (sasTertutup && bolehBukaPersetujuan) { setOverrideAksi({ jenis: 'ajukan', ids }); return; }
    ajukan.mutate({ ids });
  };

  const bukaEdit = (b: RaporCatatanSiswa) => {
    setIsian(keIsian(b));
    setAlasanCatatan('');
    setEdit(b);
  };

  const unduh = async (idSiswa: string) => {
    try {
      await bukaPdfRapor(idSiswa, idSemester);
    } catch (e) {
      dialog.gagal(pesanGalat(e));
    }
  };

  return (
    <>
      <h4 className="mb-3">Rapor Kelas</h4>
      <div className="d-flex flex-wrap gap-3 mb-3 align-items-center">
        <label className="d-flex align-items-center gap-2">
          Semester:
          <CFormSelect size="sm" value={idSemester} onChange={(e) => pilihSemester(e.target.value)} style={{ width: 'auto' }}>
            {daftarSem.length === 0 && <option value="">Belum ada semester</option>}
            {daftarSem.map((s) => <option key={s.id} value={s.id}>{labelSemester(s)}{s.is_active ? ' · Aktif' : ''}</option>)}
          </CFormSelect>
        </label>
        <label className="d-flex align-items-center gap-2">
          Rombel:
          <CFormSelect size="sm" value={idRombel} onChange={(e) => pilihRombel(e.target.value)} style={{ width: 'auto' }}>
            {pilihan.daftar.length === 0 && <option value="">Tidak ada rombel</option>}
            {pilihan.daftar.map((r) => <option key={r.id} value={r.id}>{r.nama_rombel}</option>)}
          </CFormSelect>
        </label>
        {baris[0]?.jenis_kurikulum && (
          <CBadge color={adalahK13 ? 'info' : 'secondary'}>
            {adalahK13 ? 'Kurikulum 2013' : 'Kurikulum Merdeka'}
          </CBadge>
        )}
        {genap && <span className="small text-body-secondary">(semester genap: keputusan wajib)</span>}
      </div>
      {pilihan.galat && <CAlert color="danger">{pesanGalat(pilihan.galat)}</CAlert>}
      {!pilihan.memuat && !pilihan.galat && pilihan.daftar.length === 0 && (
        <CAlert color="info">Anda belum tercatat sebagai wali kelas rombel mana pun pada semester ini.</CAlert>
      )}
      {semQ.isSuccess && !semester && <CAlert color="warning">Belum ada semester.</CAlert>}
      {pesan && (
        <CAlert color={pesan.warna} dismissible onClose={() => setPesan(null)}>
          {pesan.teks}
          {pesan.rincian.length > 0 && <ul className="mb-0 mt-1">{pesan.rincian.map((r) => <li key={r}>{r}</li>)}</ul>}
        </CAlert>
      )}

      {idRombel && idSemester && (
        <BannerPeriodeInput
          idSemester={idSemester}
          idRombel={idRombel}
          jenis={['SAS']}
          keteranganTutup="Hitung rapor, catatan wali, dan pengajuan diblokir; Admin Jenjang wajib menyertakan alasan koreksi (tercatat di audit log)."
        />
      )}

      {idRombel && idSemester && (q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : (
        <>
          {baris.length > 0 && (
            <div className="d-flex flex-wrap gap-2 mb-3 small">
              <CBadge color={jumlahNilaiLengkap === baris.length ? 'success' : 'secondary'} className="py-2 px-2">
                1. Nilai Lengkap: {jumlahNilaiLengkap}/{baris.length}
              </CBadge>
              <CBadge color={jumlahCatatanSiap === baris.length ? 'success' : 'secondary'} className="py-2 px-2">
                2. Catatan{genap ? ' & Keputusan' : ''}: {jumlahCatatanSiap}/{baris.length}
              </CBadge>
              <CBadge color={(ringkas.DIAJUKAN + ringkas.DISETUJUI) === baris.length ? 'success' : 'info'} className="py-2 px-2">
                3. Diajukan: {ringkas.DIAJUKAN + ringkas.DISETUJUI}/{baris.length}
              </CBadge>
              <CBadge color={ringkas.DISETUJUI === baris.length ? 'success' : 'primary'} className="py-2 px-2">
                4. Disetujui: {ringkas.DISETUJUI}/{baris.length}
              </CBadge>
            </div>
          )}

          <CNav variant="tabs" role="tablist" className="mb-3">
            <CNavItem>
              <CNavLink active={tabTampil === 'ringkasan'} style={{ cursor: 'pointer' }} onClick={() => setTabAktif('ringkasan')}>
                Ringkasan &amp; Pengajuan
              </CNavLink>
            </CNavItem>
            <CNavItem>
              <CNavLink active={tabTampil === 'nilai'} style={{ cursor: 'pointer' }} onClick={() => setTabAktif('nilai')}>
                Nilai &amp; Deskripsi
              </CNavLink>
            </CNavItem>
            {adalahK13 && (
              <CNavItem>
                <CNavLink active={tabTampil === 'sikap'} style={{ cursor: 'pointer' }} onClick={() => setTabAktif('sikap')}>
                  Sikap K13
                </CNavLink>
              </CNavItem>
            )}
            <CNavItem>
              <CNavLink active={tabTampil === 'leger'} style={{ cursor: 'pointer' }} onClick={() => setTabAktif('leger')}>
                Leger Nilai
              </CNavLink>
            </CNavItem>
          </CNav>

          {tabTampil === 'nilai' && (
            <TabNilaiDeskripsiRapor
              idRombel={idRombel}
              idSemester={idSemester}
              daftarSiswa={baris}
              adalahK13={adalahK13}
              bolehTulis={bolehTulis}
              adalahAdmin={bolehBukaPersetujuan}
              sasTertutup={sasTertutup}
              stsTertutup={stsTertutup}
              idSiswaAwal={idSiswaCapaian}
              onPilihSiswa={setIdSiswaCapaian}
            />
          )}

          {tabTampil === 'sikap' && adalahK13 && (
            <TabSikapK13Rapor
              idRombel={idRombel}
              idSemester={idSemester}
              bolehTulis={bolehTulis}
              adalahAdmin={bolehBukaPersetujuan}
              sasTertutup={sasTertutup}
            />
          )}

          {tabTampil === 'leger' && (
            <TabLegerRapor idRombel={idRombel} idSemester={idSemester} />
          )}

          {tabTampil === 'ringkasan' && (
            <PanelCard
              judul={`Draft ${ringkas.DRAFT} · Diajukan ${ringkas.DIAJUKAN} · Disetujui ${ringkas.DISETUJUI}`}
              aksi={bolehTulis ? (
                <div className="d-flex flex-wrap gap-1">
                  {jumlahAbsensiBerubah > 0 && (
                    <CButton
                      size="sm" color="info" variant="outline" disabled={diblokirPeriode || segarkanAbsensi.isPending}
                      onClick={() => (sasTertutup && bolehBukaPersetujuan ? setOverrideAksi({ jenis: 'segarkan' }) : segarkanAbsensi.mutate(undefined))}
                    >
                      {segarkanAbsensi.isPending ? 'Menyegarkan…' : `Segarkan kehadiran (${jumlahAbsensiBerubah})`}
                    </CButton>
                  )}
                  {genap && belumKeputusan.length > 0 && (
                    <CButton
                      size="sm" color="info" variant="outline" disabled={diblokirPeriode || keputusanMassal.isPending}
                      title={diblokirPeriode ? 'Periode SAS ditutup' : 'Tetapkan keputusan Naik/Lulus massal bagi siswa Draft yang belum punya keputusan'}
                      onClick={() => { setAlasanMassal(''); setModalKeputusanMassal(true); }}
                    >
                      Keputusan Massal ({belumKeputusan.length})
                    </CButton>
                  )}
                  <CButton
                    size="sm" color="secondary" variant="outline" disabled={diblokirPeriode || hitung.isPending}
                    onClick={() => (sasTertutup && bolehBukaPersetujuan ? setOverrideAksi({ jenis: 'hitung' }) : hitung.mutate(undefined))}
                  >
                    {hitung.isPending ? 'Menghitung…' : 'Hitung semua'}
                  </CButton>
                  {siapDiajukan.length > 0 && (
                    <CButton
                      size="sm" color="success" variant="outline"
                      onClick={() => setTerpilih(new Set(siapDiajukan.map((b) => b.id_siswa)))}
                    >
                      Pilih Siap Diajukan ({siapDiajukan.length})
                    </CButton>
                  )}
                  <CButton
                    size="sm" color="primary" disabled={diblokirPeriode || terpilih.size === 0 || ajukan.isPending}
                    title={terpilih.size === 0 ? 'Centang siswa Draft terlebih dulu atau klik Pilih Siap Diajukan' : undefined}
                    onClick={() => void kirimPengajuan()}
                  >
                    Ajukan ke Kepala Sekolah{terpilih.size > 0 ? ` (${terpilih.size})` : ''}
                  </CButton>
                </div>
              ) : undefined}
            >
              <CTable small hover responsive>
                <CTableHead>
                  <CTableRow>
                    {bolehTulis && (
                      <CTableHeaderCell style={{ width: 36 }}>
                        <CFormCheck
                          aria-label="Pilih semua yang bisa diajukan" checked={semuaTercentang} disabled={dapatDiajukan.length === 0}
                          onChange={(e) => setTerpilih(e.target.checked ? new Set(dapatDiajukan.map((b) => b.id_siswa)) : new Set())}
                        />
                      </CTableHeaderCell>
                    )}
                    <CTableHeaderCell>No</CTableHeaderCell>
                    <CTableHeaderCell>Nama</CTableHeaderCell>
                    <CTableHeaderCell>Mapel lengkap</CTableHeaderCell>
                    {adalahK13 && <CTableHeaderCell>Sikap K13</CTableHeaderCell>}
                    <CTableHeaderCell>Catatan</CTableHeaderCell>
                    <CTableHeaderCell>Keputusan</CTableHeaderCell>
                    <CTableHeaderCell>Status</CTableHeaderCell>
                    <CTableHeaderCell>PDF</CTableHeaderCell>
                    <CTableHeaderCell />
                  </CTableRow>
                </CTableHead>
                <CTableBody>
                  {baris.map((b, i) => {
                    const pdf = tampilanPdf(b);
                    return (
                      <CTableRow key={b.id_siswa}>
                        {bolehTulis && (
                          <CTableDataCell>
                            <CFormCheck aria-label={`Pilih ${b.nama_lengkap}`} checked={terpilih.has(b.id_siswa)} disabled={!bisaDiajukan(b)} onChange={(e) => ubahPilihan(b.id_siswa, e.target.checked)} />
                          </CTableDataCell>
                        )}
                        <CTableDataCell>{b.nomor_urut ?? i + 1}</CTableDataCell>
                        <CTableDataCell>
                          <div>{b.nama_lengkap}</div>
                          {absensiBerubah(b) && (
                            <div className="small text-info-emphasis">
                              Absensi terbaru: S {b.rekap_sakit} · I {b.rekap_izin} · A {b.rekap_alpha} (tersimpan {b.sakit}/{b.izin}/{b.alpha})
                            </div>
                          )}
                        </CTableDataCell>
                        <CTableDataCell className={nilaiLengkap(b) && !adaNilaiBasi(b) ? '' : 'text-danger fw-semibold'}>
                          <div>{teksKelengkapan(b)}</div>
                          {adaNilaiBasi(b) && <div className="small text-danger">{b.mapel_basi} mapel berubah sejak dihitung</div>}
                          {adaLmKurang(b) && <div className="small text-warning-emphasis fw-normal">{b.mapel_lm_kurang} mapel LM belum penuh</div>}
                          {b.mapel_di_bawah_kkm > 0 && <div className="small text-danger fw-normal">{b.mapel_di_bawah_kkm} mapel di bawah KKM</div>}
                        </CTableDataCell>
                        {adalahK13 && (
                          <CTableDataCell className="small text-nowrap">
                            {b.predikat_spiritual || b.predikat_sosial ? (
                              <>Sp: <strong>{b.predikat_spiritual ?? '-'}</strong> · So: <strong>{b.predikat_sosial ?? '-'}</strong></>
                            ) : <span className="text-body-secondary">belum diisi</span>}
                          </CTableDataCell>
                        )}
                        <CTableDataCell>{b.catatan_wali_kelas?.trim() ? <CBadge color="success">Ada</CBadge> : <span className="text-body-secondary">-</span>}</CTableDataCell>
                        <CTableDataCell className={kurangKeputusan(b, genap) ? 'text-danger' : ''}>
                          {b.keputusan ?? (genap ? 'belum diisi' : '-')}
                          {peringatanKeputusan(b, b.keputusan) && (
                            <div className="small text-warning-emphasis">{peringatanKeputusan(b, b.keputusan)}</div>
                          )}
                        </CTableDataCell>
                        <CTableDataCell>
                          <CBadge color={WARNA_STATUS[b.status_rapor]}>{LABEL_STATUS[b.status_rapor]}</CBadge>
                          {b.status_rapor === 'DRAFT' && b.catatan_pengembalian && (
                            <div className="small text-warning-emphasis mt-1">Dikembalikan KS: {b.catatan_pengembalian}</div>
                          )}
                        </CTableDataCell>
                        <CTableDataCell>
                          {pdf.bisaUnduh ? <CButton size="sm" color={pdf.warna} variant="outline" onClick={() => void unduh(b.id_siswa)}>{pdf.teks}</CButton> : <span className="text-body-secondary">{pdf.teks}</span>}
                        </CTableDataCell>
                        <CTableDataCell className="text-end text-nowrap">
                          <CButton
                            size="sm"
                            color="info"
                            variant="ghost"
                            title="Lihat atau edit capaian kompetensi mapel siswa ini"
                            onClick={() => { setIdSiswaCapaian(b.id_siswa); setTabAktif('nilai'); }}
                          >
                            Capaian
                          </CButton>
                          {bolehTulis && <CButton size="sm" color="secondary" variant="ghost" disabled={!bisaDiubah(b)} title={!bisaDiubah(b) ? 'Rapor sudah diajukan atau disetujui' : undefined} onClick={() => bukaEdit(b)}>Catatan</CButton>}
                          {bolehBukaPersetujuan && bisaDibukaPersetujuan(b) && (
                            <CButton size="sm" color="warning" variant="ghost" onClick={() => { setAlasanBuka(''); setBukaTarget(b); }}>Buka</CButton>
                          )}
                        </CTableDataCell>
                      </CTableRow>
                    );
                  })}
                  {baris.length === 0 && <CTableRow><CTableDataCell colSpan={adalahK13 ? 10 : 9} className="text-center text-body-secondary">Belum ada siswa di rombel ini.</CTableDataCell></CTableRow>}
                </CTableBody>
              </CTable>
            </PanelCard>
          )}
        </>
      ))}

      <CModal visible={edit !== null} onClose={() => setEdit(null)} alignment="center">
        <CModalHeader><CModalTitle>Catatan rapor · {edit?.nama_lengkap}</CModalTitle></CModalHeader>
        <CModalBody>
          {edit?.catatan_pengembalian && (
            <CAlert color="warning" className="py-2 small">
              <strong>Catatan pengembalian Kepala Sekolah:</strong> {edit.catatan_pengembalian}
            </CAlert>
          )}
          <label className="form-label" htmlFor="catatan-wali">Catatan wali kelas</label>
          <CFormTextarea id="catatan-wali" rows={4} maxLength={2000} value={isian.catatan} onChange={(e) => setIsian({ ...isian, catatan: e.target.value })} />
          <div className="d-flex flex-wrap gap-1 mt-2">
            {TEMPLATE_CATATAN_WALI.map((tpl, idx) => (
              <CButton
                key={idx}
                size="sm"
                color="secondary"
                variant="outline"
                className="py-0 px-2"
                onClick={() => setIsian((prev) => ({ ...prev, catatan: prev.catatan.trim() ? `${prev.catatan.trim()} ${tpl}` : tpl }))}
              >
                + Template {idx + 1}
              </CButton>
            ))}
          </div>
          <div className="mt-3">
            <div className="d-flex justify-content-between align-items-center mb-1">
              <div className="form-label mb-0">Ketidakhadiran</div>
              {edit && absensiBerubah(edit) && (
                <CButton
                  size="sm" color="info" variant="outline"
                  onClick={() => setIsian((prev) => ({
                    ...prev,
                    sakit: String(edit.rekap_sakit ?? edit.sakit),
                    izin: String(edit.rekap_izin ?? edit.izin),
                    alpha: String(edit.rekap_alpha ?? edit.alpha),
                  }))}
                >
                  Ambil dari absensi ({edit.rekap_sakit}/{edit.rekap_izin}/{edit.rekap_alpha})
                </CButton>
              )}
            </div>
            <CTable small bordered className="mb-0 align-middle">
              <CTableHead>
                <CTableRow>
                  <CTableHeaderCell>Keterangan</CTableHeaderCell>
                  <CTableHeaderCell style={{ width: '42%' }}>Jumlah</CTableHeaderCell>
                </CTableRow>
              </CTableHead>
              <CTableBody>
                {([
                  ['sakit', 'Sakit'],
                  ['izin', 'Izin'],
                  ['alpha', 'Tanpa Keterangan'],
                ] as const).map(([k, label]) => (
                  <CTableRow key={k}>
                    <CTableDataCell><label className="mb-0" htmlFor={`absen-${k}`}>{label}</label></CTableDataCell>
                    <CTableDataCell>
                      <div className="d-flex align-items-center gap-2">
                        <CFormInput
                          id={`absen-${k}`}
                          size="sm"
                          type="number"
                          min={0}
                          max={edit?.hari_semester || 366}
                          value={isian[k]}
                          onChange={(e) => setIsian({ ...isian, [k]: e.target.value })}
                        />
                        <span className="small text-body-secondary text-nowrap">hari</span>
                      </div>
                    </CTableDataCell>
                  </CTableRow>
                ))}
              </CTableBody>
            </CTable>
          </div>
          <label className="mt-3 d-block">
            Keputusan{genap ? ' (wajib di semester genap)' : ''}
            <CFormSelect value={isian.keputusan} onChange={(e) => setIsian({ ...isian, keputusan: e.target.value as KeputusanRapor | '' })}>
              <option value="">{genap ? 'Belum diisi' : 'Tanpa keputusan (semester Ganjil)'}</option>
              {/* Keputusan lama yang tidak lagi sah tetap tampil agar bisa diganti, bukan hilang diam-diam. */}
              {edit && isian.keputusan !== '' && !edit.pilihan_keputusan.includes(isian.keputusan) && <option value={isian.keputusan}>{isian.keputusan} (tidak sah)</option>}
              {(edit?.pilihan_keputusan ?? []).map((k) => <option key={k} value={k}>{labelKeputusan(k, edit?.tingkat ?? null)}</option>)}
            </CFormSelect>
          </label>
          {galatIsian(edit, isian).map((g) => <CAlert key={g} color="danger" className="mt-2 mb-0 py-2 small">{g}</CAlert>)}
          {edit && peringatanKeputusan(edit, isian.keputusan) && (
            <CAlert color="warning" className="mt-2 mb-0 py-2 small">{peringatanKeputusan(edit, isian.keputusan)} Simpan tetap diperbolehkan.</CAlert>
          )}
          <p className="small text-body-secondary mt-2 mb-0">Kehadiran awal dijumlah dari rekap absensi; ubah di sini bila perlu.</p>
          {sasTertutup && bolehBukaPersetujuan && (
            <div className="mt-3">
              <label className="form-label" htmlFor="alasan-catatan-override">Alasan koreksi di luar periode SAS (wajib, 3–500 karakter)</label>
              <CFormTextarea
                id="alasan-catatan-override"
                rows={2}
                maxLength={500}
                value={alasanCatatan}
                onChange={(e) => setAlasanCatatan(e.target.value)}
              />
            </div>
          )}
          {diblokirPeriode && (
            <CAlert color="warning" className="mt-2 mb-0 py-2 small">Periode input SAS ditutup; catatan tidak dapat disimpan oleh wali kelas.</CAlert>
          )}
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setEdit(null)}>Batal</CButton>
          <CButton
            color="primary"
            variant="outline"
            disabled={simpan.isPending || edit === null || diblokirPeriode || galatIsian(edit, isian).length > 0 || (sasTertutup && bolehBukaPersetujuan && alasanCatatan.trim().length < 3)}
            onClick={() => edit && simpan.mutate({ baris: edit, lanjut: false })}
          >
            Simpan
          </CButton>
          {edit && baris.slice(baris.findIndex((x) => x.id_siswa === edit.id_siswa) + 1).some(bisaDiubah) && (
            <CButton
              color="primary"
              disabled={simpan.isPending || diblokirPeriode || galatIsian(edit, isian).length > 0 || (sasTertutup && bolehBukaPersetujuan && alasanCatatan.trim().length < 3)}
              onClick={() => simpan.mutate({ baris: edit, lanjut: true })}
            >
              Simpan &amp; Siswa Berikutnya →
            </CButton>
          )}
        </CModalFooter>
      </CModal>

      <CModal visible={modalKeputusanMassal} onClose={() => setModalKeputusanMassal(false)} alignment="center">
        <CModalHeader><CModalTitle>Tetapkan Keputusan Massal ({belumKeputusan.length} siswa)</CModalTitle></CModalHeader>
        <CModalBody>
          <p className="small">
            Menetapkan keputusan default (<strong>Naik kelas</strong> / <strong>Lulus</strong> untuk kelas akhir) bagi{' '}
            <strong>{belumKeputusan.length} siswa</strong> berstatus Draft yang keputusannya masih kosong. Catatan wali kelas dan ketidakhadiran yang sudah ada tetap dipertahankan.
          </p>
          <p className="small text-body-secondary mb-2">
            Bila ada siswa yang tinggal kelas, Anda dapat mengubahnya secara individual setelah ini lewat tombol <strong>Catatan</strong>.
          </p>
          {sasTertutup && bolehBukaPersetujuan && (
            <div className="mt-2">
              <label className="form-label" htmlFor="alasan-massal-override">Alasan koreksi di luar periode SAS (wajib, 3–500 karakter)</label>
              <CFormTextarea id="alasan-massal-override" rows={2} maxLength={500} value={alasanMassal} onChange={(e) => setAlasanMassal(e.target.value)} />
            </div>
          )}
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" disabled={keputusanMassal.isPending} onClick={() => setModalKeputusanMassal(false)}>Batal</CButton>
          <CButton
            color="primary"
            disabled={keputusanMassal.isPending || belumKeputusan.length === 0 || (sasTertutup && bolehBukaPersetujuan && alasanMassal.trim().length < 3)}
            onClick={() => keputusanMassal.mutate()}
          >
            {keputusanMassal.isPending ? <CSpinner size="sm" /> : `Terapkan ke ${belumKeputusan.length} Siswa`}
          </CButton>
        </CModalFooter>
      </CModal>

      <ModalAlasanOverride
        visible={overrideAksi !== null}
        judul={
          overrideAksi?.jenis === 'hitung' ? 'Hitung rapor di luar periode SAS'
            : overrideAksi?.jenis === 'segarkan' ? 'Segarkan kehadiran di luar periode SAS'
              : 'Ajukan rapor di luar periode SAS'
        }
        memproses={hitung.isPending || segarkanAbsensi.isPending || ajukan.isPending}
        onTutup={() => setOverrideAksi(null)}
        onKonfirmasi={(alasan) => {
          const aksi = overrideAksi;
          setOverrideAksi(null);
          if (!aksi) return;
          if (aksi.jenis === 'hitung') hitung.mutate(alasan);
          else if (aksi.jenis === 'segarkan') segarkanAbsensi.mutate(alasan);
          else ajukan.mutate({ ids: aksi.ids, alasan });
        }}
      />

      <CModal visible={bukaTarget !== null} onClose={() => setBukaTarget(null)} alignment="center">
        <CModalHeader><CModalTitle>Buka persetujuan · {bukaTarget?.nama_lengkap}</CModalTitle></CModalHeader>
        <CModalBody>
          <p className="small">
            Rapor kembali ke status <strong>Draft</strong> agar nilai atau keputusan dapat dikoreksi, dan PDF lama dilepas.
            Pembukaan ditolak bila semester ini sudah selesai (terkunci setelah naik semester).
          </p>
          <label className="form-label" htmlFor="alasan-buka">Alasan membuka persetujuan (wajib, min. 3 karakter)</label>
          <CFormTextarea id="alasan-buka" rows={3} maxLength={500} value={alasanBuka} onChange={(e) => setAlasanBuka(e.target.value)} />
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setBukaTarget(null)}>Batal</CButton>
          <CButton color="warning" disabled={alasanBuka.trim().length < 3 || bukaPersetujuan.isPending || bukaTarget === null} onClick={() => bukaTarget && bukaPersetujuan.mutate(bukaTarget)}>
            Ya, Buka Persetujuan
          </CButton>
        </CModalFooter>
      </CModal>
    </>
  );
}
