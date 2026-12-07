import { CAlert, CBadge, CButton, CCard, CCardBody, CFormCheck, CFormFeedback, CFormInput, CFormSelect, CFormTextarea, CListGroup, CListGroupItem, CSpinner } from '@coreui/react';
import type { ApiFieldError, EksemplarScanDetail, KondisiEksemplar, PeminjamPerpustakaanItem, PeminjamanItem, StatusPeminjaman } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DataTable, type Kolom } from '../../../components/ui/DataTable';
import { useDialog } from '../../../components/ui/Dialogs';
import { PanelCard } from '../../../components/ui/PanelCard';
import { ApiError } from '../../../lib/api-client';
import { NAMA_ROLE } from '../../../lib/enums';
import { hariIni, tanggalIndonesia } from '../../../lib/format';
import { rupiah } from '../../keuangan/keuangan';
import { bebasPustaka, cariEksemplar, cariPeminjam, daftarPeminjaman, kembalikanBuku, pinjamBuku } from '../api';
import { kunciPustaka } from '../components/kunci';
import {
  adalahDenda,
  keBodyKembali,
  keBodyPinjam,
  keteranganJatuhTempo,
  LABEL_STATUS_EKSEMPLAR,
  LABEL_STATUS_PINJAM,
  PILIHAN_KONDISI,
  PILIHAN_STATUS_PINJAM,
  validasiPinjam,
  WARNA_STATUS_EKSEMPLAR,
  WARNA_STATUS_PINJAM,
} from '../perpustakaan';

const pesanGalat = (err: unknown): string => (err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');

/**
 * ADM-32 · Meja Sirkulasi. Petugas memindai atau mengetik kode eksemplar: bila sedang dipinjam, buku dikembalikan (denda dihitung
 * server); bila tersedia, dipinjamkan kepada peminjam yang dipilih. Di bawahnya daftar peminjaman dengan filter.
 */
export function SirkulasiPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const scanInputRef = useRef<HTMLInputElement>(null);
  const [kode, setKode] = useState('');
  const [terpilih, setTerpilih] = useState<EksemplarScanDetail | null>(null);
  const [pesanScan, setPesanScan] = useState<string | null>(null);
  const [peminjamTetap, setPeminjamTetap] = useState<PeminjamPerpustakaanItem | null>(null);
  const [pertahankanPeminjam, setPertahankanPeminjam] = useState(false);

  const scan = useMutation({
    mutationFn: (k: string) => cariEksemplar(k),
    onSuccess: (res) => {
      setTerpilih(res.data);
      setPesanScan(null);
    },
    onError: (err) => {
      setTerpilih(null);
      setPesanScan(pesanGalat(err));
    },
  });

  function cari(k = kode) {
    const bersih = k.trim();
    if (bersih) scan.mutate(bersih);
  }

  return (
    <>
      <PanelCard judul="Meja Sirkulasi">
        <form
          className="d-flex flex-wrap gap-2 mb-3"
          onSubmit={(e) => {
            e.preventDefault();
            cari();
          }}
        >
          <CFormInput
            ref={scanInputRef}
            aria-label="Kode eksemplar"
            placeholder="Pindai atau ketik kode eksemplar, lalu Enter"
            autoFocus
            autoComplete="off"
            maxLength={50}
            style={{ maxWidth: '24rem' }}
            value={kode}
            onChange={(e) => setKode(e.target.value.toUpperCase())}
          />
          <CButton type="submit" color="primary" disabled={scan.isPending || kode.trim() === ''}>
            {scan.isPending ? <CSpinner size="sm" /> : 'Cari'}
          </CButton>
        </form>
        {pesanScan && <CAlert color="warning">{pesanScan}</CAlert>}
        {terpilih && (
          <KartuEksemplar
            key={terpilih.id}
            e={terpilih}
            peminjamAwal={pertahankanPeminjam ? peminjamTetap : null}
            pertahankanPeminjam={pertahankanPeminjam}
            onPertahankanPeminjam={setPertahankanPeminjam}
            onPilihPeminjam={setPeminjamTetap}
            onSelesai={() => {
              setTerpilih(null);
              setKode('');
              if (!pertahankanPeminjam) setPeminjamTetap(null);
              setTimeout(() => scanInputRef.current?.focus(), 0);
            }}
            onSegarkan={() => scan.mutate(terpilih.kode_eksemplar)}
          />
        )}
      </PanelCard>
      <DaftarPeminjaman
        searchParams={searchParams}
        setSearchParams={setSearchParams}
        onKembalikan={(k) => {
          setKode(k);
          cari(k);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    </>
  );
}

function KartuEksemplar({
  e,
  peminjamAwal,
  pertahankanPeminjam,
  onPertahankanPeminjam,
  onPilihPeminjam,
  onSelesai,
  onSegarkan,
}: {
  e: EksemplarScanDetail;
  peminjamAwal: PeminjamPerpustakaanItem | null;
  pertahankanPeminjam: boolean;
  onPertahankanPeminjam: (v: boolean) => void;
  onPilihPeminjam: (p: PeminjamPerpustakaanItem | null) => void;
  onSelesai: () => void;
  onSegarkan: () => void;
}) {
  const aktif = e.peminjaman_aktif;
  return (
    <CCard className="mb-0">
      <CCardBody>
        <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
          <div>
            <h3 className="h6 mb-0">{e.judul_buku}</h3>
            <small className="text-body-secondary">
              {e.kode_eksemplar}
              {e.pengarang ? ` · ${e.pengarang}` : ''}
              {e.lokasi_rak ? ` · rak ${e.lokasi_rak}` : ''}
            </small>
          </div>
          <CBadge color={WARNA_STATUS_EKSEMPLAR[e.status]}>{LABEL_STATUS_EKSEMPLAR[e.status]}</CBadge>
        </div>
        {aktif ? (
          <FormKembali p={aktif} onSelesai={onSelesai} />
        ) : e.status === 'TERSEDIA' ? (
          <FormPinjam
            e={e}
            peminjamAwal={peminjamAwal}
            pertahankanPeminjam={pertahankanPeminjam}
            onPertahankanPeminjam={onPertahankanPeminjam}
            onPilihPeminjam={onPilihPeminjam}
            onSelesai={onSelesai}
            onSegarkan={onSegarkan}
          />
        ) : (
          <CAlert color="secondary" className="mb-0">
            Eksemplar berstatus {LABEL_STATUS_EKSEMPLAR[e.status].toLowerCase()} dan tidak dapat dipinjamkan. Ubah statusnya di Koleksi bila sudah ditemukan atau diperbaiki.
          </CAlert>
        )}
      </CCardBody>
    </CCard>
  );
}

function FormPinjam({
  e,
  peminjamAwal,
  pertahankanPeminjam,
  onPertahankanPeminjam,
  onPilihPeminjam,
  onSelesai,
}: {
  e: EksemplarScanDetail;
  peminjamAwal: PeminjamPerpustakaanItem | null;
  pertahankanPeminjam: boolean;
  onPertahankanPeminjam: (v: boolean) => void;
  onPilihPeminjam: (p: PeminjamPerpustakaanItem | null) => void;
  onSelesai: () => void;
  onSegarkan: () => void;
}) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const [kata, setKata] = useState('');
  const [tunda, setTunda] = useState('');
  const [peminjam, setPeminjam] = useState<PeminjamPerpustakaanItem | null>(peminjamAwal);
  const [batas, setBatas] = useState('');
  const [catatan, setCatatan] = useState('');
  const [galat, setGalat] = useState<ApiFieldError[]>([]);

  useEffect(() => {
    const t = setTimeout(() => setTunda(kata.trim()), 300);
    return () => clearTimeout(t);
  }, [kata]);

  const hasil = useQuery({ queryKey: [...kunciPustaka(), 'cari-peminjam', tunda], queryFn: () => cariPeminjam(tunda), enabled: peminjam === null && tunda.length >= 2 });
  const status = useQuery({
    queryKey: [...kunciPustaka(), 'bebas-pustaka', peminjam?.id_user],
    queryFn: () => bebasPustaka(peminjam?.id_user ?? ''),
    enabled: peminjam !== null,
    retry: false,
  });

  const pinjam = useMutation({
    mutationFn: () => pinjamBuku(keBodyPinjam({ id_peminjam: peminjam?.id_user ?? '', kode_eksemplar: e.kode_eksemplar, tgl_wajib_kembali: batas, catatan })),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPustaka() });
      dialog.sukses(res.message || 'Buku dipinjamkan');
      onSelesai();
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  const pesan = (f: string) => galat.find((x) => x.field === f)?.message;
  const s = status.data?.data;
  const labelPeminjam = (sw: PeminjamPerpustakaanItem) =>
    `${sw.nama_lengkap} (${sw.username}${sw.kode_jenjang ? ` · ${sw.kode_jenjang}` : ''})`;

  return (
    <div className="d-flex flex-column gap-2" style={{ maxWidth: '32rem' }}>
      <h4 className="h6 mb-0">Pinjamkan</h4>
      {peminjam ? (
        <div className="d-flex align-items-center gap-2">
          <CFormInput aria-label="Peminjam" value={labelPeminjam(peminjam)} disabled readOnly />
          <CButton
            size="sm"
            color="secondary"
            variant="outline"
            onClick={() => {
              setPeminjam(null);
              onPilihPeminjam(null);
            }}
          >
            Ganti
          </CButton>
        </div>
      ) : (
        <>
          <CFormInput aria-label="Cari peminjam" placeholder="Cari nama atau username/NISN peminjam" value={kata} invalid={pesan('id_peminjam') !== undefined} onChange={(ev) => setKata(ev.target.value)} />
          {pesan('id_peminjam') && <CFormFeedback invalid className="d-block">{pesan('id_peminjam')}</CFormFeedback>}
          {tunda.length >= 2 && (
            <CListGroup>
              {hasil.isFetching && (
                <CListGroupItem>
                  <CSpinner size="sm" />
                </CListGroupItem>
              )}
              {!hasil.isFetching && (hasil.data?.data ?? []).length === 0 && <CListGroupItem className="text-body-secondary">Peminjam tidak ditemukan.</CListGroupItem>}
              {(hasil.data?.data ?? []).map((sw) => (
                <button
                  key={sw.id_user}
                  type="button"
                  className="list-group-item list-group-item-action"
                  onClick={() => {
                    setPeminjam(sw);
                    onPilihPeminjam(sw);
                    setKata('');
                  }}
                >
                  <div>{sw.nama_lengkap}</div>
                  <small className="text-body-secondary">
                    @{sw.username}
                    {sw.kode_jenjang ? ` · ${sw.kode_jenjang}` : ''}
                    {sw.roles.length > 0 ? ` · ${sw.roles.map((r) => NAMA_ROLE[r] ?? r).join(', ')}` : ''}
                  </small>
                </button>
              ))}
            </CListGroup>
          )}
        </>
      )}
      <CFormCheck
        id="pus-pertahankan-peminjam"
        label="Pertahankan peminjam untuk buku berikutnya"
        checked={pertahankanPeminjam}
        onChange={(ev) => onPertahankanPeminjam(ev.target.checked)}
      />
      {s && !s.bebas_pustaka && (
        <CAlert color="warning" className="py-2 small mb-0">
          Peminjam masih punya {s.pinjaman_aktif} pinjaman aktif{s.pinjaman_terlambat > 0 ? `, ${s.pinjaman_terlambat} terlambat` : ''}
          {s.total_estimasi_denda > 0 ? ` (estimasi denda ${rupiah(s.total_estimasi_denda)})` : ''}.
        </CAlert>
      )}
      <CFormInput type="date" aria-label="Batas kembali" min={hariIni()} value={batas} invalid={pesan('tgl_wajib_kembali') !== undefined} onChange={(ev) => setBatas(ev.target.value)} />
      <small className="text-body-secondary">Batas kembali kosong = lama pinjam bawaan.</small>
      {pesan('tgl_wajib_kembali') && <CFormFeedback invalid className="d-block">{pesan('tgl_wajib_kembali')}</CFormFeedback>}
      <CFormTextarea aria-label="Catatan" rows={2} maxLength={500} placeholder="Catatan (opsional)" value={catatan} onChange={(ev) => setCatatan(ev.target.value)} />
      {pesan('kode_eksemplar') && <CFormFeedback invalid className="d-block">{pesan('kode_eksemplar')}</CFormFeedback>}
      <div>
        <CButton
          color="primary"
          disabled={pinjam.isPending}
          onClick={() => {
            const g = validasiPinjam({ id_peminjam: peminjam?.id_user ?? '', kode_eksemplar: e.kode_eksemplar, tgl_wajib_kembali: batas, catatan }, hariIni());
            setGalat(g);
            if (g.length === 0) pinjam.mutate();
          }}
        >
          {pinjam.isPending ? <CSpinner size="sm" /> : 'Pinjamkan'}
        </CButton>
      </div>
    </div>
  );
}

function FormKembali({ p, onSelesai }: { p: PeminjamanItem; onSelesai: () => void }) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const [kondisi, setKondisi] = useState<KondisiEksemplar>('BAIK');
  const [catatan, setCatatan] = useState('');
  const [hilang, setHilang] = useState(false);
  const hari = hariIni();

  const kembali = useMutation({
    mutationFn: () => kembalikanBuku(p.id, keBodyKembali(hilang ? 'HILANG' : kondisi, catatan)),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunciPustaka() });
      const h = res.data;
      dialog.sukses(h.denda > 0 ? `Buku dikembalikan. Denda ${rupiah(h.denda)} (${h.hari_terlambat} hari × ${rupiah(h.tarif_denda_harian)}).` : res.message || 'Buku dikembalikan');
      onSelesai();
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  return (
    <div className="d-flex flex-column gap-2" style={{ maxWidth: '32rem' }}>
      <h4 className="h6 mb-0">Kembalikan</h4>
      <div className="small">
        Dipinjam oleh <strong>{p.nama_peminjam}</strong> sejak {tanggalIndonesia(p.tgl_pinjam)}; batas kembali {tanggalIndonesia(p.tgl_wajib_kembali)}{' '}
        {keteranganJatuhTempo(p, hari) && <CBadge color={p.hari_terlambat > 0 ? 'danger' : 'secondary'}>{keteranganJatuhTempo(p, hari)}</CBadge>}
      </div>
      {adalahDenda(p) && <CAlert color="warning" className="py-2 small mb-0">Estimasi denda keterlambatan: {rupiah(p.estimasi_denda)}.</CAlert>}
      <CFormSelect aria-label="Kondisi buku" value={kondisi} disabled={hilang} onChange={(e) => setKondisi(e.target.value as KondisiEksemplar)}>
        {PILIHAN_KONDISI.filter((o) => o.value !== 'HILANG').map((o) => (
          <option key={o.value} value={o.value}>
            Kondisi: {o.label}
          </option>
        ))}
      </CFormSelect>
      <CFormCheck id="pus-hilang" label="Buku hilang (tidak dikembalikan)" checked={hilang} onChange={(e) => setHilang(e.target.checked)} />
      <CFormTextarea aria-label="Catatan pengembalian" rows={2} maxLength={500} placeholder="Catatan (opsional)" value={catatan} onChange={(e) => setCatatan(e.target.value)} />
      <div>
        <CButton
          color={hilang ? 'danger' : 'success'}
          disabled={kembali.isPending}
          onClick={async () => {
            if (hilang) {
              const okKonf = await dialog.konfirmasi({
                pesan: `Eksemplar ${p.kode_eksemplar} akan dicatat HILANG dan tidak dapat dipinjam lagi. Lanjutkan?`,
                tombol: 'Ya, Catat Hilang',
              });
              if (!okKonf) return;
            }
            kembali.mutate();
          }}
        >
          {kembali.isPending ? <CSpinner size="sm" /> : hilang ? 'Catat Hilang' : 'Kembalikan'}
        </CButton>
      </div>
    </div>
  );
}

function DaftarPeminjaman({
  searchParams,
  setSearchParams,
  onKembalikan,
}: {
  searchParams: URLSearchParams;
  setSearchParams: (next: Record<string, string>, opts?: { replace?: boolean }) => void;
  onKembalikan: (kode: string) => void;
}) {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const statusUrl = (searchParams.get('status') ?? '') as StatusPeminjaman | '';
  const terlambatUrl = searchParams.get('terlambat') === 'true';
  const [status, setStatus] = useState<StatusPeminjaman | ''>(PILIHAN_STATUS_PINJAM.some((o) => o.value === statusUrl) ? statusUrl : '');
  const [terlambat, setTerlambat] = useState(terlambatUrl);
  const hari = hariIni();

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari.trim()), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const query = useQuery({
    queryKey: [...kunciPustaka(), 'peminjaman', { halaman, batas, q: cariTunda, status, terlambat }],
    queryFn: () => daftarPeminjaman({ page: halaman, limit: batas, ...(cariTunda ? { q: cariTunda } : {}), ...(status ? { status } : {}), ...(terlambat ? { terlambat: true } : {}) }),
  });

  const saring = (fn: () => void) => {
    fn();
    setHalaman(1);
  };

  const kolom: Kolom<PeminjamanItem>[] = [
    {
      judul: 'Buku',
      sel: (p) => (
        <div>
          <div className="fw-medium">{p.judul_buku}</div>
          <small className="text-body-secondary">{p.kode_eksemplar}</small>
        </div>
      ),
    },
    {
      judul: 'Peminjam',
      sel: (p) => (
        <div>
          <div>{p.nama_peminjam}</div>
          <small className="text-body-secondary">{p.kode_jenjang ?? p.username_peminjam}</small>
        </div>
      ),
    },
    {
      judul: 'Batas kembali',
      lebar: '11rem',
      sel: (p) => {
        const ket = keteranganJatuhTempo(p, hari);
        return (
          <div>
            <div>{tanggalIndonesia(p.tgl_wajib_kembali)}</div>
            {ket && <small className={p.hari_terlambat > 0 ? 'text-danger' : 'text-body-secondary'}>{ket}</small>}
          </div>
        );
      },
    },
    { judul: 'Status', lebar: '9rem', sel: (p) => <CBadge color={WARNA_STATUS_PINJAM[p.status_peminjaman]}>{LABEL_STATUS_PINJAM[p.status_peminjaman]}</CBadge> },
    { judul: 'Denda', lebar: '8rem', rata: 'kanan', sel: (p) => (adalahDenda(p) ? rupiah(p.status_peminjaman === 'DIKEMBALIKAN' ? p.denda : p.estimasi_denda) : '-') },
    {
      judul: 'Aksi',
      rata: 'tengah',
      lebar: '8rem',
      sel: (p) =>
        p.status_peminjaman === 'DIPINJAM' || p.status_peminjaman === 'TERLAMBAT' ? (
          <CButton size="sm" color="success" variant="outline" onClick={() => onKembalikan(p.kode_eksemplar)}>
            Kembalikan
          </CButton>
        ) : null,
    },
  ];

  return (
    <PanelCard judul="Daftar Peminjaman">
      <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
        <div>
          <label htmlFor="pus-p-status" className="form-label small mb-1">
            Status
          </label>
          <CFormSelect
            id="pus-p-status"
            size="sm"
            value={status}
            onChange={(e) => {
              const val = e.target.value as StatusPeminjaman | '';
              saring(() => {
                setStatus(val);
                const next: Record<string, string> = {};
                if (val) next.status = val;
                if (terlambat) next.terlambat = 'true';
                setSearchParams(next, { replace: true });
              });
            }}
            style={{ width: '12rem' }}
          >
            <option value="">Semua status</option>
            {PILIHAN_STATUS_PINJAM.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </CFormSelect>
        </div>
        <CFormCheck
          id="pus-p-terlambat"
          label="Hanya yang terlambat"
          checked={terlambat}
          onChange={(e) => {
            const checked = e.target.checked;
            saring(() => {
              setTerlambat(checked);
              const next: Record<string, string> = {};
              if (status) next.status = status;
              if (checked) next.terlambat = 'true';
              setSearchParams(next, { replace: true });
            });
          }}
        />
      </div>
      {query.isError ? (
        <div className="text-center py-4">
          <p className="text-danger">{pesanGalat(query.error)}</p>
          <CButton size="sm" color="primary" onClick={() => void query.refetch()}>
            Coba Lagi
          </CButton>
        </div>
      ) : (
        <DataTable
          kolom={kolom}
          baris={query.data?.data ?? []}
          total={query.data?.meta?.total ?? 0}
          halaman={halaman}
          batas={batas}
          cari={cari}
          loading={query.isFetching}
          placeholderCari="Judul, kode, atau nama peminjam"
          kunci={(p) => p.id}
          onHalaman={setHalaman}
          onBatas={(n) => {
            setBatas(n);
            setHalaman(1);
          }}
          onCari={(q) => {
            setCari(q);
            setHalaman(1);
          }}
        />
      )}
    </PanelCard>
  );
}
