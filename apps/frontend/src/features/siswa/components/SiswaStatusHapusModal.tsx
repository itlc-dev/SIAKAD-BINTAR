import {
  CAlert,
  CButton,
  CFormInput,
  CFormLabel,
  CFormSelect,
  CFormTextarea,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CSpinner,
} from '@coreui/react';
import {
  cocokKonfirmasiHapusSiswa,
  LABEL_STATUS_SISWA,
  STATUS_SISWA_LIST,
  type Siswa,
  type StatusSiswa,
} from '@siakad/shared-types';
import { useEffect, useState } from 'react';

export const WARNA_STATUS_SISWA: Record<string, string> = {
  AKTIF: 'success',
  LULUS: 'info',
  PINDAH: 'warning',
  KELUAR: 'secondary',
  DIKELUARKAN: 'danger',
};

export function labelStatusSiswa(status: string): string {
  return LABEL_STATUS_SISWA[status as StatusSiswa] ?? status;
}

type RingkasSiswa = Pick<Siswa, 'id' | 'nisn' | 'nis' | 'nama_lengkap' | 'status_siswa'>;

/** Modal ubah status siswa (Aktif, Lulus, Pindah, Keluar, Dikeluarkan) beserta catatan alasan untuk Audit Log. */
export function UbahStatusSiswaModal({
  siswa,
  pending,
  onSimpan,
  onTutup,
}: {
  siswa: RingkasSiswa | null;
  pending: boolean;
  onSimpan: (status: StatusSiswa, alasan?: string) => void;
  onTutup: () => void;
}) {
  const [status, setStatus] = useState<StatusSiswa>('AKTIF');
  const [alasan, setAlasan] = useState('');

  useEffect(() => {
    if (siswa) {
      const awal = STATUS_SISWA_LIST.find((x) => x === siswa.status_siswa) ?? 'AKTIF';
      setStatus(awal);
      setAlasan('');
    }
  }, [siswa]);

  const berubah = siswa !== null && status !== siswa.status_siswa;

  return (
    <CModal visible={siswa !== null} onClose={pending ? undefined : onTutup} alignment="center">
      <CModalHeader>
        <CModalTitle>Ubah Status Siswa</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {siswa && (
          <>
            <p className="mb-2">
              Siswa: <strong>{siswa.nama_lengkap}</strong> (NISN: <code>{siswa.nisn ?? '-'}</code>)
            </p>
            <CAlert color="info" className="py-2 small">
              Dalam konteks akademik, siswa yang sudah terdaftar sebaiknya <strong>diubah statusnya</strong> (Lulus, Pindah, Keluar, atau
              Dikeluarkan) alih-alih dihapus. Status non-aktif akan melepas penempatan rombel aktif tanpa menghilangkan riwayat akademik/keuangan,
              otomatis tersinkron pada <strong>Mutasi Siswa</strong> (untuk Pindah, Keluar, Dikeluarkan, atau aktivasi kembali), serta dicatat di{' '}
              <strong>Audit Log</strong>.
            </CAlert>
            <div className="mb-3">
              <CFormLabel htmlFor="ubah-status-siswa">Status Baru</CFormLabel>
              <CFormSelect
                id="ubah-status-siswa"
                value={status}
                disabled={pending}
                onChange={(e) => setStatus(e.target.value as StatusSiswa)}
              >
                {STATUS_SISWA_LIST.map((s) => (
                  <option key={s} value={s}>{LABEL_STATUS_SISWA[s]}</option>
                ))}
              </CFormSelect>
            </div>
            <div>
              <CFormLabel htmlFor="alasan-ubah-status">Alasan / Catatan (opsional, tercatat di Audit Log)</CFormLabel>
              <CFormTextarea
                id="alasan-ubah-status"
                rows={2}
                maxLength={500}
                disabled={pending}
                placeholder="Mis. Pindah domisili orang tua / Lulus tahun ajaran 2025/2026"
                value={alasan}
                onChange={(e) => setAlasan(e.target.value)}
              />
            </div>
          </>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" disabled={pending} onClick={onTutup}>Batal</CButton>
        <CButton
          color="primary"
          disabled={!berubah || pending}
          onClick={() => onSimpan(status, alasan.trim() || undefined)}
        >
          {pending && <CSpinner size="sm" className="me-2" />}Simpan Status
        </CButton>
      </CModalFooter>
    </CModal>
  );
}

/**
 * Modal konfirmasi ganda penghapusan siswa: wajib mengetik ulang NISN atau nama lengkap siswa sebelum tombol hapus aktif,
 * disertai peringatan dampak data terkait dan opsi cepat beralih ke Ubah Status.
 */
export function HapusSiswaModal({
  siswa,
  pending,
  onHapus,
  onUbahStatus,
  onTutup,
}: {
  siswa: RingkasSiswa | null;
  pending: boolean;
  onHapus: (konfirmasi: string, alasan?: string) => void;
  onUbahStatus?: () => void;
  onTutup: () => void;
}) {
  const [konfirmasi, setKonfirmasi] = useState('');
  const [alasan, setAlasan] = useState('');

  useEffect(() => {
    if (siswa) {
      setKonfirmasi('');
      setAlasan('');
    }
  }, [siswa]);

  const cocok = siswa !== null && cocokKonfirmasiHapusSiswa(konfirmasi, siswa);

  return (
    <CModal visible={siswa !== null} onClose={pending ? undefined : onTutup} alignment="center">
      <CModalHeader>
        <CModalTitle className="text-danger">Konfirmasi Ganda Hapus Siswa</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {siswa && (
          <>
            <CAlert color="danger" className="py-2 small">
              <strong>Peringatan:</strong> Penghapusan <strong>hanya diizinkan</strong> untuk data salah input yang{' '}
              <strong>belum memiliki riwayat transaksi apa pun</strong> (tagihan/pembayaran, nilai, rapor, absensi, surat, mutasi, ujian,
              perpustakaan, PKL/UKK). Data terkait seperti <strong>penempatan rombel aktif</strong> dan{' '}
              <strong>akses akun siswa pada jenjang ini</strong> akan ikut terdampak/dicabut, serta seluruh aksi akan dicatat di{' '}
              <strong>Audit Log</strong> beserta akun dan waktu kejadian.
            </CAlert>
            <p className="mb-2 small">
              Jika siswa sudah pernah aktif terdaftar, gunakan <strong>Ubah Status</strong> (Lulus, Pindah, Keluar, atau Dikeluarkan).
            </p>
            <div className="mb-3">
              <CFormLabel htmlFor="konfirmasi-hapus-siswa">
                Ketik ulang {siswa.nisn ? <>NISN <code>{siswa.nisn}</code> atau </> : null}nama lengkap{' '}
                <strong>{siswa.nama_lengkap}</strong> untuk melanjutkan:
              </CFormLabel>
              <CFormInput
                id="konfirmasi-hapus-siswa"
                autoComplete="off"
                disabled={pending}
                placeholder={siswa.nisn ? `${siswa.nisn} atau ${siswa.nama_lengkap}` : siswa.nama_lengkap}
                value={konfirmasi}
                onChange={(e) => setKonfirmasi(e.target.value)}
              />
            </div>
            <div>
              <CFormLabel htmlFor="alasan-hapus-siswa">Alasan Penghapusan (opsional, tercatat di Audit Log)</CFormLabel>
              <CFormTextarea
                id="alasan-hapus-siswa"
                rows={2}
                maxLength={500}
                disabled={pending}
                placeholder="Mis. Data duplikat salah ketik saat pendaftaran awal"
                value={alasan}
                onChange={(e) => setAlasan(e.target.value)}
              />
            </div>
          </>
        )}
      </CModalBody>
      <CModalFooter className="d-flex justify-content-between">
        <div>
          {onUbahStatus && (
            <CButton color="warning" variant="outline" disabled={pending} onClick={onUbahStatus}>
              Ubah Status Saja
            </CButton>
          )}
        </div>
        <div className="d-flex gap-2">
          <CButton color="secondary" variant="outline" disabled={pending} onClick={onTutup}>Batal</CButton>
          <CButton
            color="danger"
            disabled={!cocok || pending}
            onClick={() => onHapus(konfirmasi.trim(), alasan.trim() || undefined)}
          >
            {pending && <CSpinner size="sm" className="me-2" />}Hapus Siswa
          </CButton>
        </div>
      </CModalFooter>
    </CModal>
  );
}
