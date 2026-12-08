import {
  CAlert,
  CBadge,
  CButton,
  CCol,
  CFormFeedback,
  CFormInput,
  CFormLabel,
  CFormSelect,
  CFormTextarea,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
  CRow,
  CSpinner,
} from '@coreui/react';
import type { ApiFieldError, PemeliharaanAset, Staf } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { hasRole } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { hariIni, tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import {
  catatPemeliharaan,
  daftarKategoriAset,
  daftarPemeliharaan,
  daftarRuanganInventaris,
  daftarStafInventaris,
  detailAset,
  hapusAset,
} from '../api';
import {
  formatRupiah,
  formPemeliharaanAwal,
  keBodyCreatePemeliharaan,
  SARAN_JENIS_PEMELIHARAAN,
  totalBiayaPemeliharaan,
  validasiFormPemeliharaan,
  warnaKondisiAset,
  warnaStatusAset,
  type FormPemeliharaanNilai,
} from '../aset-form';
import { ModalFormAset } from '../components/ModalFormAset';

const pesanGalat = (err: unknown): string =>
  err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server';

/**
 * ADM-34D · Detail Aset & Riwayat Pemeliharaan (`/admin/inventaris/:id`).
 * Data aset: TU, AJ, KS. Riwayat & pencatatan pemeliharaan: hanya TU & AJ (kontrak `InventarisController`).
 */
export function AsetDetailPage() {
  const { id = '' } = useParams();
  const jenjang = host.jenjang ?? 'YAYASAN';
  const navigate = useNavigate();
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehKelola = me !== null && hasRole(me, ['SUPER_ADMIN', 'ADMIN_JENJANG', 'STAF_TU'], host.jenjang);

  const [halPemeliharaan, setHalPemeliharaan] = useState(1);
  const [batasPemeliharaan, setBatasPemeliharaan] = useState(10);
  const [modalUbah, setModalUbah] = useState(false);
  const [modalPemeliharaan, setModalPemeliharaan] = useState(false);

  const asetQ = useQuery({
    queryKey: [jenjang, 'inventaris-aset', 'detail', id],
    queryFn: () => detailAset(id),
    enabled: id !== '',
    retry: false,
  });

  const pemeliharaanQ = useQuery({
    queryKey: [jenjang, 'inventaris-aset', 'pemeliharaan', id, { halaman: halPemeliharaan, batas: batasPemeliharaan }],
    queryFn: () => daftarPemeliharaan(id, { page: halPemeliharaan, limit: batasPemeliharaan }),
    enabled: id !== '' && bolehKelola && asetQ.isSuccess,
    retry: false,
  });

  const kategoriQ = useQuery({
    queryKey: [jenjang, 'inventaris-kategori-opsi'],
    queryFn: daftarKategoriAset,
    enabled: bolehKelola && modalUbah,
  });

  const ruanganQ = useQuery({
    queryKey: [jenjang, 'inventaris-ruangan-opsi'],
    queryFn: daftarRuanganInventaris,
    enabled: bolehKelola && modalUbah,
  });

  const stafQ = useQuery({
    queryKey: [jenjang, 'inventaris-staf-opsi'],
    queryFn: daftarStafInventaris,
    enabled: bolehKelola && modalPemeliharaan,
  });

  const hapusMut = useMutation({
    mutationFn: () => hapusAset(id),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'inventaris-aset'] });
      dialog.sukses(res.message || 'Aset berhasil dihapus');
      void navigate('/admin/inventaris');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  async function konfirmasiHapus() {
    const a = asetQ.data?.data;
    if (!a) return;
    const ya = await dialog.konfirmasi({
      pesan: `Aset "${a.kode_aset} - ${a.nama_aset}" akan dihapus dari daftar (soft delete). Riwayat pemeliharaan tetap tersimpan di database. Lanjutkan?`,
      tombol: 'Ya, Hapus!',
    });
    if (ya) hapusMut.mutate();
  }

  const aset = asetQ.data?.data;
  const barisPemeliharaan = pemeliharaanQ.data?.data ?? [];
  const totalBiayaHalaman = totalBiayaPemeliharaan(barisPemeliharaan);

  const kolomPemeliharaan: Kolom<PemeliharaanAset>[] = [
    { judul: 'Tanggal', lebar: '9.5rem', sel: (p) => tanggalIndonesia(p.tanggal) },
    { judul: 'Jenis', lebar: '10rem', sel: (p) => <CBadge color="info">{p.jenis_pemeliharaan}</CBadge> },
    {
      judul: 'Deskripsi',
      sel: (p) => (
        <span style={{ whiteSpace: 'pre-wrap' }}>{p.deskripsi ?? '-'}</span>
      ),
    },
    { judul: 'Biaya', rata: 'kanan', lebar: '9rem', sel: (p) => formatRupiah(p.biaya) },
    { judul: 'Penanggung Jawab', lebar: '12rem', sel: (p) => p.penanggung_jawab?.nama_lengkap ?? '-' },
  ];

  return (
    <>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <Link to="/admin/inventaris" className="btn btn-sm btn-outline-secondary">
          ← Kembali ke Daftar Aset
        </Link>
        {bolehKelola && aset && (
          <div className="d-flex gap-2">
            <CButton size="sm" color="warning" variant="outline" onClick={() => setModalUbah(true)}>
              Ubah Aset
            </CButton>
            <CButton size="sm" color="danger" disabled={hapusMut.isPending} onClick={() => void konfirmasiHapus()}>
              Hapus Aset
            </CButton>
          </div>
        )}
      </div>

      {asetQ.isLoading ? (
        <PanelCard judul="Detail Aset">
          <CSpinner size="sm" />
        </PanelCard>
      ) : asetQ.isError || !aset ? (
        <PanelCard judul="Detail Aset">
          <CAlert color="danger" className="mb-0">
            {asetQ.isError ? pesanGalat(asetQ.error) : 'Aset tidak ditemukan'}
          </CAlert>
        </PanelCard>
      ) : (
        <>
          <PanelCard judul={`${aset.kode_aset} - ${aset.nama_aset}`}>
            <CRow className="g-3">
              <CCol md={6}>
                <dl className="row mb-0">
                  <dt className="col-sm-5 text-body-secondary">Kode Aset</dt>
                  <dd className="col-sm-7 fw-medium">{aset.kode_aset}</dd>

                  <dt className="col-sm-5 text-body-secondary">Nama Aset</dt>
                  <dd className="col-sm-7">{aset.nama_aset}</dd>

                  <dt className="col-sm-5 text-body-secondary">Merk</dt>
                  <dd className="col-sm-7">{aset.merk ?? '-'}</dd>

                  <dt className="col-sm-5 text-body-secondary">Kategori</dt>
                  <dd className="col-sm-7">
                    {aset.kategori.kode_kategori} - {aset.kategori.nama_kategori}
                  </dd>

                  <dt className="col-sm-5 text-body-secondary">Ruangan</dt>
                  <dd className="col-sm-7">
                    {aset.ruangan ? `${aset.ruangan.kode_ruangan} - ${aset.ruangan.nama_ruangan}` : '-'}
                  </dd>
                </dl>
              </CCol>

              <CCol md={6}>
                <dl className="row mb-0">
                  <dt className="col-sm-5 text-body-secondary">Tahun Perolehan</dt>
                  <dd className="col-sm-7">{aset.tahun_perolehan ?? '-'}</dd>

                  <dt className="col-sm-5 text-body-secondary">Harga Perolehan</dt>
                  <dd className="col-sm-7 fw-medium">{formatRupiah(aset.harga_perolehan)}</dd>

                  <dt className="col-sm-5 text-body-secondary">Sumber Dana</dt>
                  <dd className="col-sm-7">{aset.sumber_dana ?? '-'}</dd>

                  <dt className="col-sm-5 text-body-secondary">Kondisi / Status</dt>
                  <dd className="col-sm-7 d-flex gap-2">
                    <CBadge color={warnaKondisiAset(aset.kondisi)}>{aset.kondisi}</CBadge>
                    <CBadge color={warnaStatusAset(aset.status)}>{aset.status}</CBadge>
                  </dd>

                  <dt className="col-sm-5 text-body-secondary">Diperbarui</dt>
                  <dd className="col-sm-7">{tanggalIndonesia(aset.updated_at)}</dd>
                </dl>
              </CCol>
            </CRow>

            {aset.catatan && (
              <div className="mt-3 pt-3 border-top">
                <div className="small text-body-secondary mb-1">Catatan</div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{aset.catatan}</div>
              </div>
            )}
          </PanelCard>

          <PanelCard
            judul="Riwayat Pemeliharaan"
            aksi={
              bolehKelola && (
                <CButton size="sm" color="primary" onClick={() => setModalPemeliharaan(true)}>
                  + Catat Pemeliharaan
                </CButton>
              )
            }
          >
            {!bolehKelola ? (
              <CAlert color="info" className="mb-0 small">
                Riwayat dan pencatatan pemeliharaan aset dikelola oleh Staf TU dan Admin Jenjang.
              </CAlert>
            ) : pemeliharaanQ.isError ? (
              <div className="text-center py-4">
                <p className="text-danger">{pesanGalat(pemeliharaanQ.error)}</p>
                <CButton size="sm" color="primary" onClick={() => void pemeliharaanQ.refetch()}>
                  Coba Lagi
                </CButton>
              </div>
            ) : (
              <>
                {barisPemeliharaan.length > 0 && (
                  <div className="mb-2 small text-body-secondary">
                    Total biaya pada halaman ini: <strong className="text-body">{formatRupiah(totalBiayaHalaman)}</strong>
                  </div>
                )}
                {pemeliharaanQ.isFetching && <CSpinner size="sm" className="mb-2" />}
                <DataTable
                  kolom={kolomPemeliharaan}
                  baris={barisPemeliharaan}
                  total={pemeliharaanQ.data?.meta?.total ?? 0}
                  halaman={halPemeliharaan}
                  batas={batasPemeliharaan}
                  cari=""
                  tanpaCari
                  loading={pemeliharaanQ.isFetching}
                  kunci={(p) => p.id}
                  onHalaman={setHalPemeliharaan}
                  onBatas={(n) => {
                    setBatasPemeliharaan(n);
                    setHalPemeliharaan(1);
                  }}
                  onCari={() => undefined}
                />
              </>
            )}
          </PanelCard>

          {modalUbah && (
            <ModalFormAset
              key={`ubah-${aset.id}`}
              mode="ubah"
              aset={aset}
              kategori={kategoriQ.data?.data ?? [aset.kategori]}
              ruangan={ruanganQ.data?.data ?? []}
              onTutup={() => setModalUbah(false)}
            />
          )}

          {modalPemeliharaan && (
            <ModalFormPemeliharaan
              key={`pemeliharaan-${aset.id}`}
              idAset={aset.id}
              staf={stafQ.data?.data ?? []}
              onTutup={() => setModalPemeliharaan(false)}
            />
          )}
        </>
      )}
    </>
  );
}

const FIELD_PEMELIHARAAN = new Set(['tanggal', 'jenis_pemeliharaan', 'deskripsi', 'biaya', 'id_penanggung_jawab']);

function ModalFormPemeliharaan(p: { idAset: string; staf: Staf[]; onTutup: () => void }) {
  const jenjang = host.jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();

  const [nilai, setNilai] = useState<FormPemeliharaanNilai>(() => formPemeliharaanAwal(hariIni()));
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);

  const simpan = useMutation({
    mutationFn: () => catatPemeliharaan(p.idAset, keBodyCreatePemeliharaan(nilai)),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: [jenjang, 'inventaris-aset', 'pemeliharaan', p.idAset] });
      p.onTutup();
      dialog.sukses(res.message || 'Pemeliharaan berhasil dicatat');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (field: string) => galat?.find((e) => e.field === field)?.message;
  const galatLain = (galat ?? []).filter((e) => !FIELD_PEMELIHARAAN.has(e.field));

  function kirimForm() {
    const hasil = validasiFormPemeliharaan(nilai);
    setGalat(hasil.length ? hasil : null);
    if (hasil.length === 0) simpan.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>Catat Pemeliharaan Aset</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {galatLain.length > 0 && (
          <CAlert color="danger" className="py-2">
            {galatLain.map((e) => (
              <div key={`${e.field}-${e.message}`}>{e.message}</div>
            ))}
          </CAlert>
        )}

        <CRow className="mb-3">
          <CFormLabel htmlFor="pml-tanggal" className="col-sm-3 col-form-label">
            Tanggal <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="pml-tanggal"
              type="date"
              value={nilai.tanggal}
              invalid={pesan('tanggal') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, tanggal: e.target.value }))}
            />
            {pesan('tanggal') && <CFormFeedback invalid className="d-block">{pesan('tanggal')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="pml-jenis" className="col-sm-3 col-form-label">
            Jenis Pemeliharaan <span className="text-danger">*</span>
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="pml-jenis"
              list="pml-jenis-saran"
              maxLength={30}
              placeholder="Mis. RUTIN, PERBAIKAN, PENGGANTIAN"
              value={nilai.jenis_pemeliharaan}
              invalid={pesan('jenis_pemeliharaan') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, jenis_pemeliharaan: e.target.value }))}
            />
            <datalist id="pml-jenis-saran">
              {SARAN_JENIS_PEMELIHARAAN.map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
            {pesan('jenis_pemeliharaan') && (
              <CFormFeedback invalid className="d-block">{pesan('jenis_pemeliharaan')}</CFormFeedback>
            )}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="pml-biaya" className="col-sm-3 col-form-label">
            Biaya (Rp)
          </CFormLabel>
          <CCol sm={9}>
            <CFormInput
              id="pml-biaya"
              inputMode="decimal"
              placeholder="Opsional, mis. 250000"
              value={nilai.biaya}
              invalid={pesan('biaya') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, biaya: e.target.value }))}
            />
            {pesan('biaya') && <CFormFeedback invalid className="d-block">{pesan('biaya')}</CFormFeedback>}
          </CCol>
        </CRow>

        <CRow className="mb-3">
          <CFormLabel htmlFor="pml-pj" className="col-sm-3 col-form-label">
            Penanggung Jawab
          </CFormLabel>
          <CCol sm={9}>
            <CFormSelect
              id="pml-pj"
              value={nilai.id_penanggung_jawab}
              invalid={pesan('id_penanggung_jawab') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, id_penanggung_jawab: e.target.value }))}
            >
              <option value="">Tidak ditentukan</option>
              {p.staf.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nama_lengkap}
                  {s.jabatan ? ` - ${s.jabatan}` : ''}
                </option>
              ))}
            </CFormSelect>
            {pesan('id_penanggung_jawab') && (
              <CFormFeedback invalid className="d-block">{pesan('id_penanggung_jawab')}</CFormFeedback>
            )}
          </CCol>
        </CRow>

        <CRow className="mb-2">
          <CFormLabel htmlFor="pml-deskripsi" className="col-sm-3 col-form-label">
            Deskripsi
          </CFormLabel>
          <CCol sm={9}>
            <CFormTextarea
              id="pml-deskripsi"
              rows={3}
              maxLength={2000}
              placeholder="Rincian pekerjaan pemeliharaan (opsional)"
              value={nilai.deskripsi}
              invalid={pesan('deskripsi') !== undefined}
              onChange={(e) => setNilai((s) => ({ ...s, deskripsi: e.target.value }))}
            />
            {pesan('deskripsi') && <CFormFeedback invalid className="d-block">{pesan('deskripsi')}</CFormFeedback>}
          </CCol>
        </CRow>
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={simpan.isPending}>
          Batal
        </CButton>
        <CButton color="primary" onClick={kirimForm} disabled={simpan.isPending}>
          {simpan.isPending && <CSpinner size="sm" className="me-2" />}
          Simpan Pemeliharaan
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
