import { CAlert, CBadge, CButton, CFormInput, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CProgress, CSpinner, CTable } from '@coreui/react';
import type { EksemplarBukuItem, KondisiEksemplar, StatusEksemplar } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { detailBuku, tambahEksemplar, ubahEksemplar } from '../api';
import { LABEL_KONDISI, LABEL_STATUS_EKSEMPLAR, persenTersedia, PILIHAN_KONDISI, validasiKodeEksemplar, WARNA_STATUS_EKSEMPLAR } from '../perpustakaan';
import { kunciPustaka } from './kunci';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * Detail buku. Semua pengguna melihat ketersediaan dan lokasi rak; petugas juga melihat kode eksemplar, mengubah kondisi/status,
 * dan menambah eksemplar baru (kode barcode yang ditempel di buku).
 */
export function DetailBukuModal(p: { id: string; petugas: boolean; onTutup: () => void; onUbah?: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const kodeInputRef = useRef<HTMLInputElement>(null);
  const query = useQuery({ queryKey: [...kunciPustaka(), 'buku', p.id], queryFn: () => detailBuku(p.id) });
  const b = query.data?.data;
  const [kode, setKode] = useState('');
  const [kondisi, setKondisi] = useState<KondisiEksemplar>('BAIK');
  const [galatKode, setGalatKode] = useState<string | null>(null);
  const segarkan = () => qc.invalidateQueries({ queryKey: kunciPustaka() });

  const tambah = useMutation({
    mutationFn: () => tambahEksemplar(p.id, { kode_eksemplar: kode.trim().toUpperCase(), kondisi }),
    onSuccess: async (res) => {
      await segarkan();
      setKode('');
      dialog.sukses(res.message || 'Eksemplar ditambahkan');
      setTimeout(() => kodeInputRef.current?.focus(), 0);
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  const ubahEks = useMutation({
    mutationFn: (v: { id: string; kondisi?: KondisiEksemplar; status?: Exclude<StatusEksemplar, 'DIPINJAM'> }) => ubahEksemplar(v.id, { ...(v.kondisi ? { kondisi: v.kondisi } : {}), ...(v.status ? { status: v.status } : {}) }),
    onSuccess: async (res) => {
      await segarkan();
      dialog.sukses(res.message || 'Eksemplar diperbarui');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  return (
    <CModal visible size="lg" scrollable onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{b?.judul ?? 'Detail Buku'}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {query.isPending && (
          <div className="text-center py-4">
            <CSpinner size="sm" />
          </div>
        )}
        {query.isError && <CAlert color="danger">{pesanGalat(query.error)}</CAlert>}
        {b && (
          <>
            <dl className="row small mb-3">
              {([
                ['Kategori', `${b.nama_kategori} (${b.kode_kategori})`],
                ['Pengarang', b.pengarang ?? '-'],
                ['Penerbit', b.penerbit ?? '-'],
                ['Tahun terbit', b.tahun_terbit ? String(b.tahun_terbit) : '-'],
                ['ISBN', b.isbn ?? '-'],
                ['Lokasi rak', b.lokasi_rak ?? '-'],
              ] as const).map(([k, v]) => (
                <div key={k} className="col-12 col-sm-6 mb-1 d-flex gap-2">
                  <dt className="text-body-secondary fw-normal" style={{ minWidth: '6.5rem' }}>{k}</dt>
                  <dd className="mb-0">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mb-3">
              <div className="d-flex justify-content-between small mb-1">
                <span>Ketersediaan</span>
                <strong>
                  {b.jumlah_tersedia} dari {b.jumlah_eksemplar} eksemplar tersedia
                </strong>
              </div>
              <CProgress value={persenTersedia(b)} color={b.jumlah_tersedia > 0 ? 'success' : 'danger'} aria-label="Ketersediaan buku" />
              {b.jumlah_eksemplar > 0 && b.jumlah_tersedia === 0 && <small className="text-danger">Semua eksemplar sedang dipinjam atau tidak tersedia.</small>}
            </div>

            {p.petugas && (
              <>
                <h6>Eksemplar</h6>
                <CTable small responsive className="align-middle">
                  <thead>
                    <tr>
                      <th>Kode</th>
                      <th>Status</th>
                      <th style={{ minWidth: '12rem' }}>Kondisi</th>
                      <th style={{ minWidth: '9rem' }}>Ubah status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.eksemplar.length === 0 && (
                      <tr>
                        <td colSpan={4} className="text-body-secondary text-center">Belum ada eksemplar.</td>
                      </tr>
                    )}
                    {b.eksemplar.map((e: EksemplarBukuItem) => (
                      <tr key={e.id}>
                        <td className="user-select-all">{e.kode_eksemplar}</td>
                        <td>
                          <CBadge color={WARNA_STATUS_EKSEMPLAR[e.status]}>{LABEL_STATUS_EKSEMPLAR[e.status]}</CBadge>
                        </td>
                        <td>
                          <CFormSelect size="sm" aria-label={`Kondisi ${e.kode_eksemplar}`} value={e.kondisi} disabled={ubahEks.isPending} onChange={(ev) => ubahEks.mutate({ id: e.id, kondisi: ev.target.value as KondisiEksemplar })}>
                            {PILIHAN_KONDISI.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </CFormSelect>
                        </td>
                        <td>
                          {e.status === 'DIPINJAM' ? (
                            <small className="text-body-secondary">Kembalikan lewat sirkulasi</small>
                          ) : (
                            <CFormSelect size="sm" aria-label={`Status ${e.kode_eksemplar}`} value={e.status} disabled={ubahEks.isPending} onChange={(ev) => ubahEks.mutate({ id: e.id, status: ev.target.value as Exclude<StatusEksemplar, 'DIPINJAM'> })}>
                              {(['TERSEDIA', 'HILANG', 'RUSAK'] as const).map((s) => (
                                <option key={s} value={s}>
                                  {LABEL_STATUS_EKSEMPLAR[s]}
                                </option>
                              ))}
                            </CFormSelect>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </CTable>
                <form
                  className="d-flex flex-wrap align-items-start gap-2"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const g = validasiKodeEksemplar(kode);
                    setGalatKode(g);
                    if (!g && !tambah.isPending) tambah.mutate();
                  }}
                >
                  <div>
                    <CFormInput
                      ref={kodeInputRef}
                      size="sm"
                      aria-label="Kode eksemplar baru"
                      placeholder="Kode barcode, mis. BK-001/1"
                      maxLength={50}
                      style={{ width: '16rem' }}
                      value={kode}
                      invalid={galatKode !== null}
                      onChange={(e) => setKode(e.target.value.toUpperCase())}
                    />
                    {galatKode && <div className="text-danger small">{galatKode}</div>}
                  </div>
                  <CFormSelect size="sm" aria-label="Kondisi eksemplar baru" style={{ width: '10rem' }} value={kondisi} onChange={(e) => setKondisi(e.target.value as KondisiEksemplar)}>
                    {PILIHAN_KONDISI.filter((o) => o.value !== 'HILANG').map((o) => (
                      <option key={o.value} value={o.value}>
                        {LABEL_KONDISI[o.value]}
                      </option>
                    ))}
                  </CFormSelect>
                  <CButton type="submit" size="sm" color="primary" disabled={tambah.isPending}>
                    + Tambah eksemplar
                  </CButton>
                </form>
              </>
            )}
          </>
        )}
      </CModalBody>
      <CModalFooter>
        {p.petugas && p.onUbah && (
          <CButton color="warning" variant="outline" onClick={p.onUbah}>
            Ubah Buku
          </CButton>
        )}
        <CButton color="secondary" variant="outline" onClick={p.onTutup}>
          Tutup
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
