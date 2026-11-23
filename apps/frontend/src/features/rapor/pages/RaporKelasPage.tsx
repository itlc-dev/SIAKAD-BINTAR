import {
  CAlert, CBadge, CButton, CFormCheck, CFormInput, CFormSelect, CFormTextarea, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner,
  CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import { KEPUTUSAN_RAPOR_LIST, type KeputusanRapor, type RaporCatatanSiswa } from '@siakad/shared-types';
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
import { ajukanRapor, bukaPdfRapor, bukaPersetujuanRapor, catatanRapor, hitungRombelRapor, simpanCatatanRapor } from '../api';
import {
  bisaDiajukan, bisaDibukaPersetujuan, bisaDiubah, kurangKeputusan, LABEL_STATUS, nilaiLengkap, pesanHasilAksi, peringatanAjukan, peringatanKeputusan,
  peringatanKkmAjukan, ringkasHitungRombel, ringkasStatus, tampilanPdf, teksKelengkapan, WARNA_STATUS, type PesanAksi,
} from '../rapor';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

interface Isian {
  catatan: string;
  sakit: string;
  izin: string;
  alpha: string;
  keputusan: KeputusanRapor | '';
}

const keIsian = (b: RaporCatatanSiswa): Isian => ({
  catatan: b.catatan_wali_kelas ?? '', sakit: String(b.sakit), izin: String(b.izin), alpha: String(b.alpha), keputusan: b.keputusan ?? '',
});
const angka = (v: string): number => Math.max(0, Math.min(366, Number.parseInt(v, 10) || 0));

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
  const pilihan = usePilihanRombel(['ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH']);
  const idRombel = params.get('id_rombel') || pilihan.daftar[0]?.id || '';
  const [terpilih, setTerpilih] = useState<Set<string>>(new Set());
  const [pesan, setPesan] = useState<PesanAksi | null>(null);
  const [edit, setEdit] = useState<RaporCatatanSiswa | null>(null);
  const [isian, setIsian] = useState<Isian>({ catatan: '', sakit: '0', izin: '0', alpha: '0', keputusan: '' });
  const [bukaTarget, setBukaTarget] = useState<RaporCatatanSiswa | null>(null);
  const [alasanBuka, setAlasanBuka] = useState('');

  const semQ = useQuery({ queryKey: [jenjang, 'semester'], queryFn: daftarSemester, retry: false });
  const semester = semQ.data?.data.find((s) => s.is_active);
  const idSemester = semester?.id ?? '';
  const genap = semester?.semester_ke === 2;

  const kunciData = [jenjang, 'rapor', 'catatan', idRombel, idSemester];
  const q = useQuery({
    queryKey: kunciData,
    queryFn: () => catatanRapor(idRombel, idSemester),
    enabled: idRombel !== '' && idSemester !== '',
    retry: false,
  });
  const baris = useMemo(() => q.data?.data ?? [], [q.data]);
  const ringkas = ringkasStatus(baris);
  const dapatDiajukan = baris.filter(bisaDiajukan);
  const namaSiswa = (id: string) => baris.find((b) => b.id_siswa === id)?.nama_lengkap;

  const segarkan = () => qc.invalidateQueries({ queryKey: [jenjang, 'rapor'] });

  const hitung = useMutation({
    mutationFn: () => hitungRombelRapor({ id_rombel: idRombel, id_semester: idSemester, jenis_rapor: 'SAS' }),
    onSuccess: async (r) => {
      await segarkan();
      setPesan({ warna: r.data.gagal.length > 0 ? 'warning' : 'success', teks: ringkasHitungRombel(r.data), rincian: [] });
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const ajukan = useMutation({
    mutationFn: (ids: string[]) => ajukanRapor({ id_siswa: ids, id_semester: idSemester }),
    onSuccess: async (r) => {
      setTerpilih(new Set());
      await segarkan();
      setPesan(pesanHasilAksi(r.data, 'diajukan', namaSiswa));
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const simpan = useMutation({
    mutationFn: (b: RaporCatatanSiswa) => simpanCatatanRapor({
      id_siswa: b.id_siswa, id_semester: idSemester, catatan_wali_kelas: isian.catatan.trim() === '' ? null : isian.catatan.trim(),
      sakit: angka(isian.sakit), izin: angka(isian.izin), alpha: angka(isian.alpha), keputusan: isian.keputusan === '' ? null : isian.keputusan,
    }),
    onSuccess: async (r) => {
      setEdit(null);
      await segarkan();
      dialog.sukses(r.message);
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
    if (ya) ajukan.mutate(dipilih.map((b) => b.id_siswa));
  };

  const bukaEdit = (b: RaporCatatanSiswa) => {
    setIsian(keIsian(b));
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
          Rombel:
          <CFormSelect size="sm" value={idRombel} onChange={(e) => pilihRombel(e.target.value)} style={{ width: 'auto' }}>
            {pilihan.daftar.length === 0 && <option value="">Tidak ada rombel</option>}
            {pilihan.daftar.map((r) => <option key={r.id} value={r.id}>{r.nama_rombel}</option>)}
          </CFormSelect>
        </label>
        {semester && <span className="text-body-secondary">{semester.nama}{genap ? ' (genap: keputusan wajib)' : ''}</span>}
      </div>
      {pilihan.galat && <CAlert color="danger">{pesanGalat(pilihan.galat)}</CAlert>}
      {!pilihan.memuat && !pilihan.galat && pilihan.daftar.length === 0 && (
        <CAlert color="info">Anda belum tercatat sebagai wali kelas rombel mana pun pada semester aktif.</CAlert>
      )}
      {semQ.isSuccess && !semester && <CAlert color="warning">Belum ada semester aktif.</CAlert>}
      {pesan && (
        <CAlert color={pesan.warna} dismissible onClose={() => setPesan(null)}>
          {pesan.teks}
          {pesan.rincian.length > 0 && <ul className="mb-0 mt-1">{pesan.rincian.map((r) => <li key={r}>{r}</li>)}</ul>}
        </CAlert>
      )}

      {idRombel && idSemester && (q.isLoading ? <CSpinner size="sm" /> : q.isError ? <CAlert color="danger">{pesanGalat(q.error)}</CAlert> : (
        <PanelCard
          judul={`Draft ${ringkas.DRAFT} · Diajukan ${ringkas.DIAJUKAN} · Disetujui ${ringkas.DISETUJUI}`}
          aksi={bolehTulis ? (
            <>
              <CButton size="sm" color="secondary" variant="outline" disabled={hitung.isPending} onClick={() => hitung.mutate()}>
                {hitung.isPending ? 'Menghitung…' : 'Hitung semua'}
              </CButton>
              <CButton size="sm" color="primary" disabled={terpilih.size === 0 || ajukan.isPending} onClick={() => void kirimPengajuan()}>
                Ajukan ke Kepala Sekolah{terpilih.size > 0 ? ` (${terpilih.size})` : ''}
              </CButton>
            </>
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
                    <CTableDataCell>{b.nama_lengkap}</CTableDataCell>
                    <CTableDataCell className={nilaiLengkap(b) ? '' : 'text-danger fw-semibold'}>{teksKelengkapan(b)}</CTableDataCell>
                    <CTableDataCell>{b.catatan_wali_kelas?.trim() ? '✓' : <span className="text-body-secondary">-</span>}</CTableDataCell>
                    <CTableDataCell className={kurangKeputusan(b, genap) ? 'text-danger' : ''}>
                      {b.keputusan ?? (genap ? 'belum diisi' : '-')}
                      {peringatanKeputusan(b, b.keputusan) && (
                        <div className="small text-warning-emphasis">{peringatanKeputusan(b, b.keputusan)}</div>
                      )}
                    </CTableDataCell>
                    <CTableDataCell><CBadge color={WARNA_STATUS[b.status_rapor]}>{LABEL_STATUS[b.status_rapor]}</CBadge></CTableDataCell>
                    <CTableDataCell>
                      {pdf.bisaUnduh ? <CButton size="sm" color={pdf.warna} variant="outline" onClick={() => void unduh(b.id_siswa)}>{pdf.teks}</CButton> : <span className="text-body-secondary">{pdf.teks}</span>}
                    </CTableDataCell>
                    <CTableDataCell className="text-end text-nowrap">
                      {bolehTulis && <CButton size="sm" color="secondary" variant="ghost" disabled={!bisaDiubah(b)} onClick={() => bukaEdit(b)}>Catatan</CButton>}
                      {bolehBukaPersetujuan && bisaDibukaPersetujuan(b) && (
                        <CButton size="sm" color="warning" variant="ghost" onClick={() => { setAlasanBuka(''); setBukaTarget(b); }}>Buka</CButton>
                      )}
                    </CTableDataCell>
                  </CTableRow>
                );
              })}
              {baris.length === 0 && <CTableRow><CTableDataCell colSpan={9} className="text-center text-body-secondary">Belum ada siswa di rombel ini.</CTableDataCell></CTableRow>}
            </CTableBody>
          </CTable>
        </PanelCard>
      ))}

      <CModal visible={edit !== null} onClose={() => setEdit(null)} alignment="center">
        <CModalHeader><CModalTitle>Catatan rapor · {edit?.nama_lengkap}</CModalTitle></CModalHeader>
        <CModalBody>
          <label className="form-label" htmlFor="catatan-wali">Catatan wali kelas</label>
          <CFormTextarea id="catatan-wali" rows={4} maxLength={2000} value={isian.catatan} onChange={(e) => setIsian({ ...isian, catatan: e.target.value })} />
          <div className="mt-3">
            <div className="form-label mb-1">Ketidakhadiran</div>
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
                          max={366}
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
              <option value="">Belum diisi</option>
              {KEPUTUSAN_RAPOR_LIST.map((k) => <option key={k} value={k}>{k}</option>)}
            </CFormSelect>
          </label>
          {edit && peringatanKeputusan(edit, isian.keputusan) && (
            <CAlert color="warning" className="mt-2 mb-0 py-2 small">{peringatanKeputusan(edit, isian.keputusan)} Simpan tetap diperbolehkan.</CAlert>
          )}
          <p className="small text-body-secondary mt-2 mb-0">Kehadiran awal dijumlah dari rekap absensi; ubah di sini bila perlu.</p>
        </CModalBody>
        <CModalFooter>
          <CButton color="secondary" variant="outline" onClick={() => setEdit(null)}>Batal</CButton>
          <CButton color="primary" disabled={simpan.isPending || edit === null} onClick={() => edit && simpan.mutate(edit)}>Simpan</CButton>
        </CModalFooter>
      </CModal>

      <CModal visible={bukaTarget !== null} onClose={() => setBukaTarget(null)} alignment="center">
        <CModalHeader><CModalTitle>Buka persetujuan · {bukaTarget?.nama_lengkap}</CModalTitle></CModalHeader>
        <CModalBody>
          <p className="small">
            Rapor kembali ke status <strong>Draft</strong> agar keputusan dapat dikoreksi, pemindahan rombel otomatis dibatalkan, dan PDF lama dilepas.
            Pembukaan ditolak bila siswa sudah punya absensi, nilai, atau rapor di rombel tujuan.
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
