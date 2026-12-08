import {
  CAlert,
  CBadge,
  CButton,
  CFormFeedback,
  CFormSelect,
  CFormTextarea,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CSpinner,
} from '@coreui/react';
import type { Jenjang, PengaduanDetail, PrioritasPengaduan, Role, StatusPengaduan, TipeResponInput } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { NAMA_UNIT } from '../../../lib/enums';
import { tanggalIndonesia } from '../../../lib/format';
import { detailPengaduan, eskalasiPengaduan, tambahRespon, ubahStatusPengaduan } from '../api';
import {
  bolehEskalasi,
  bolehKelolaPengaduan,
  labelJenis,
  LABEL_PRIORITAS,
  LABEL_STATUS,
  LABEL_TIPE_RESPON,
  LABEL_TUJUAN,
  MAKS_ALASAN,
  MAKS_RESPON,
  namaPelapor,
  PILIHAN_PRIORITAS,
  PILIHAN_STATUS,
  sudahTuntas,
  urutkanRespon,
  validasiAlasan,
  validasiRespon,
  WARNA_PRIORITAS,
  WARNA_STATUS,
  WARNA_TIPE_RESPON,
} from '../pengaduan';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

export const kunciPengaduan = () => [host.jenjang ?? 'YAYASAN', 'pengaduan'] as const;

/**
 * Detail pengaduan beserta linimasa respon. `roles` = peran user di unit ini: tanpa hak kelola (siswa, orang tua, kepala
 * sekolah) modal hanya membaca. Catatan internal disaring server untuk pelapor.
 */
export function DetailPengaduanModal(p: { id: string; jenjang?: Jenjang; roles: Role[]; onTutup: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: [...kunciPengaduan(), 'detail', p.jenjang ?? host.jenjang ?? 'YAYASAN', p.id],
    queryFn: () => detailPengaduan(p.id, p.jenjang),
  });
  const detail = query.data?.data;

  const segarkan = () => qc.invalidateQueries({ queryKey: kunciPengaduan() });

  return (
    <CModal visible size="lg" scrollable onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{detail?.subjek ?? 'Detail Pengaduan'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {query.isPending && (
          <div className="text-center py-4">
            <CSpinner size="sm" />
          </div>
        )}
        {query.isError && (
          <CAlert color="danger" className="mb-0">
            {pesanGalat(query.error)}
          </CAlert>
        )}
        {detail && <IsiDetail detail={detail} {...(p.jenjang ? { jenjang: p.jenjang } : {})} roles={p.roles} segarkan={segarkan} dialog={dialog} />}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup}>
          Tutup
        </CButton>
      </CModalFooter>
    </CModal>
  );
}

function IsiDetail(p: {
  detail: PengaduanDetail;
  jenjang?: Jenjang;
  roles: Role[];
  segarkan: () => Promise<unknown>;
  dialog: ReturnType<typeof useDialog>;
}) {
  const { detail, roles, dialog } = p;
  const kelola = bolehKelolaPengaduan(detail, roles);
  const respon = urutkanRespon(detail.respon);

  return (
    <>
      <div className="d-flex flex-wrap gap-2 mb-2">
        {p.jenjang && <CBadge color="secondary">{NAMA_UNIT[detail.jenjang] ?? detail.jenjang}</CBadge>}
        <CBadge color={WARNA_STATUS[detail.status]}>{LABEL_STATUS[detail.status]}</CBadge>
        <CBadge color={WARNA_PRIORITAS[detail.prioritas]}>Prioritas {LABEL_PRIORITAS[detail.prioritas].toLowerCase()}</CBadge>
        <CBadge color="light" className="text-dark">
          {labelJenis(detail.jenis_pengaduan)}
        </CBadge>
        <CBadge color="light" className="text-dark">
          Ke: {LABEL_TUJUAN[detail.tujuan_pengaduan]}
        </CBadge>
        {detail.sudah_dieskalasi && <CBadge color="danger">Dieskalasi ke Yayasan</CBadge>}
        {detail.is_anonim && <CBadge color="dark">Anonim</CBadge>}
      </div>
      <small className="text-body-secondary d-block mb-3">
        Pelapor: {namaPelapor(detail)} · {tanggalIndonesia(detail.created_at)}
        {detail.nama_penanganan ? ` · Penangan: ${detail.nama_penanganan}` : ''}
      </small>
      <div className="mb-4" style={{ whiteSpace: 'pre-wrap' }}>
        {detail.isi_pengaduan}
      </div>

      <h6>Linimasa</h6>
      {respon.length === 0 ? (
        <p className="text-body-secondary">Belum ada tanggapan.</p>
      ) : (
        <ul className="list-unstyled">
          {respon.map((r) => (
            <li key={r.id} className="border-start border-3 ps-3 mb-3" style={{ borderColor: `var(--cui-${WARNA_TIPE_RESPON[r.tipe_respon]})` }}>
              <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                <CBadge color={WARNA_TIPE_RESPON[r.tipe_respon]}>{LABEL_TIPE_RESPON[r.tipe_respon]}</CBadge>
                <small className="text-body-secondary">
                  {r.nama_responder ?? 'Penangan'} · {tanggalIndonesia(r.created_at)}
                </small>
              </div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{r.isi_respon}</div>
            </li>
          ))}
        </ul>
      )}

      {kelola ? (
        <PanelPenangan detail={detail} {...(p.jenjang ? { jenjang: p.jenjang } : {})} roles={roles} segarkan={p.segarkan} dialog={dialog} />
      ) : (
        detail.tujuan_pengaduan === 'YAYASAN' &&
        roles.some((r) => r === 'ADMIN_JENJANG' || r === 'GURU_BK') && (
          <CAlert color="info" className="mb-0">
            Pengaduan ini berada di tingkat Yayasan dan hanya dapat ditangani Pengurus Yayasan atau Super Admin.
          </CAlert>
        )
      )}
    </>
  );
}

function PanelPenangan(p: {
  detail: PengaduanDetail;
  jenjang?: Jenjang;
  roles: Role[];
  segarkan: () => Promise<unknown>;
  dialog: ReturnType<typeof useDialog>;
}) {
  const { detail, dialog } = p;
  const [isi, setIsi] = useState('');
  const [tipe, setTipe] = useState<TipeResponInput>('BALASAN');
  const [galatIsi, setGalatIsi] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusPengaduan>(detail.status);
  const [prioritas, setPrioritas] = useState<PrioritasPengaduan>(detail.prioritas);
  const [eskalasiTerbuka, setEskalasiTerbuka] = useState(false);
  const [alasan, setAlasan] = useState('');
  const [galatAlasan, setGalatAlasan] = useState<string | null>(null);

  useEffect(() => {
    setStatus(detail.status);
    setPrioritas(detail.prioritas);
  }, [detail.status, detail.prioritas]);

  const responMut = useMutation({
    mutationFn: () => tambahRespon(detail.id, { isi_respon: isi.trim(), tipe_respon: tipe }, p.jenjang),
    onSuccess: async (res) => {
      await p.segarkan();
      setIsi('');
      dialog.sukses(res.message || 'Tanggapan terkirim');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  const statusMut = useMutation({
    mutationFn: () => ubahStatusPengaduan(detail.id, { status, prioritas }, p.jenjang),
    onSuccess: async (res) => {
      await p.segarkan();
      dialog.sukses(res.message || 'Status pengaduan diperbarui');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  const eskalasiMut = useMutation({
    mutationFn: () => eskalasiPengaduan(detail.id, { alasan: alasan.trim() }, p.jenjang),
    onSuccess: async (res) => {
      await p.segarkan();
      setEskalasiTerbuka(false);
      setAlasan('');
      dialog.sukses(res.message || 'Pengaduan dieskalasi ke Yayasan');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  function kirimRespon() {
    const galat = validasiRespon(isi);
    setGalatIsi(galat);
    if (!galat) responMut.mutate();
  }

  async function kirimEskalasi() {
    const galat = validasiAlasan(alasan);
    setGalatAlasan(galat);
    if (galat) return;
    const ya = await dialog.konfirmasi({
      pesan: 'Pengaduan akan diteruskan ke Yayasan dan tidak dapat ditangani lagi oleh unit. Lanjutkan eskalasi?',
      tombol: 'Ya, Eskalasi',
    });
    if (ya) eskalasiMut.mutate();
  }

  const statusBerubah = status !== detail.status || prioritas !== detail.prioritas;

  return (
    <div className="border-top pt-3">
      {sudahTuntas(detail) && (
        <CAlert color="secondary" className="py-2 small">
          Pengaduan berstatus {LABEL_STATUS[detail.status].toLowerCase()}. Anda masih dapat menambah tanggapan atau membukanya kembali lewat status.
        </CAlert>
      )}

      <h6>Tanggapi</h6>
      <CFormSelect
        size="sm"
        className="mb-2"
        aria-label="Jenis tanggapan"
        value={tipe}
        onChange={(e) => setTipe(e.target.value as TipeResponInput)}
        style={{ maxWidth: '16rem' }}
      >
        <option value="BALASAN">Balasan (dilihat pelapor)</option>
        <option value="INTERNAL">Catatan internal</option>
      </CFormSelect>
      <CFormTextarea
        rows={3}
        maxLength={MAKS_RESPON}
        placeholder={tipe === 'BALASAN' ? 'Tulis balasan untuk pelapor' : 'Catatan hanya untuk penangan'}
        aria-label="Isi tanggapan"
        value={isi}
        invalid={galatIsi !== null}
        onChange={(e) => setIsi(e.target.value)}
      />
      {galatIsi && <CFormFeedback invalid className="d-block">{galatIsi}</CFormFeedback>}
      <CButton className="mt-2" size="sm" color="primary" disabled={responMut.isPending} onClick={kirimRespon}>
        {responMut.isPending ? <CSpinner size="sm" /> : 'Kirim'}
      </CButton>

      <h6 className="mt-4">Status dan prioritas</h6>
      <div className="d-flex flex-wrap align-items-end gap-2">
        <CFormSelect size="sm" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as StatusPengaduan)} style={{ width: '10rem' }}>
          {PILIHAN_STATUS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </CFormSelect>
        <CFormSelect size="sm" aria-label="Prioritas" value={prioritas} onChange={(e) => setPrioritas(e.target.value as PrioritasPengaduan)} style={{ width: '10rem' }}>
          {PILIHAN_PRIORITAS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </CFormSelect>
        <CButton size="sm" color="primary" variant="outline" disabled={!statusBerubah || statusMut.isPending} onClick={() => statusMut.mutate()}>
          {statusMut.isPending ? <CSpinner size="sm" /> : 'Simpan'}
        </CButton>
      </div>

      {bolehEskalasi(detail, p.roles) && (
        <div className="mt-4">
          {eskalasiTerbuka ? (
            <>
              <h6>Eskalasi ke Yayasan</h6>
              <CFormTextarea
                rows={2}
                maxLength={MAKS_ALASAN}
                placeholder="Alasan eskalasi"
                aria-label="Alasan eskalasi"
                value={alasan}
                invalid={galatAlasan !== null}
                onChange={(e) => setAlasan(e.target.value)}
              />
              {galatAlasan && <CFormFeedback invalid className="d-block">{galatAlasan}</CFormFeedback>}
              <div className="d-flex gap-2 mt-2">
                <CButton size="sm" color="danger" disabled={eskalasiMut.isPending} onClick={() => void kirimEskalasi()}>
                  {eskalasiMut.isPending ? <CSpinner size="sm" /> : 'Eskalasi'}
                </CButton>
                <CButton size="sm" color="secondary" variant="outline" onClick={() => setEskalasiTerbuka(false)}>
                  Batal
                </CButton>
              </div>
            </>
          ) : (
            <CButton size="sm" color="danger" variant="outline" onClick={() => setEskalasiTerbuka(true)}>
              Eskalasi ke Yayasan
            </CButton>
          )}
        </div>
      )}
    </div>
  );
}
