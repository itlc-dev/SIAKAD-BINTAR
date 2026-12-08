import { CButton, CFormInput, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner } from '@coreui/react';
import type { ApiFieldError, Role } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { host } from '../../app/host';
import { DataTable, type Kolom } from '../../components/ui/DataTable';
import { useDialog } from '../../components/ui/Dialogs';
import { FormBuilder, validasi, type FieldDef, type NilaiField, type NilaiForm } from '../../components/ui/FormBuilder';
import { PanelCard } from '../../components/ui/PanelCard';
import { hasRole } from '../../lib/access';
import { ambil, ApiError, hapus as hapusApi, kirim, ubah as ubahApi } from '../../lib/api-client';
import { useSesi } from '../auth/sesi';
import { namaParamCari } from './param';

/**
 * Daftar + form tambah/ubah + hapus dari satu konfigurasi (ADM-08, 09, 11, 33). Pola sama dengan ADM-05: paginasi server,
 * debounce cari 300 ms, form di CModal lg (R8), `errors[]` per field, `message` server apa adanya.
 * Tombol Ubah dan Hapus hanya muncul bila konfigurasinya menyediakannya (kontrak tertentu hanya GET dan POST).
 */
export interface FilterDef {
  param: string;
  label: string;
  pilihan: { nilai: string; label: string }[];
  /** `teks` = kotak isian (diterapkan saat Enter atau meninggalkan kotak); bawaan `select` dari `pilihan`. */
  tipe?: 'select' | 'teks';
}

export interface MasterConfig<T extends { id: string }> {
  /** Judul kartu, mis. "Data Guru". */
  judul: string;
  /** Kata benda tunggal untuk judul modal, mis. "Guru". */
  item: string;
  /** Segmen kunci cache TanStack Query. */
  kunci: string;
  /** Path koleksi, mis. `/guru`. PATCH dan DELETE memakai `${path}/${id}`. */
  path: string;
  /** Nama parameter pencarian: `search` (siswa) atau `q` (ruangan, kelas). */
  paramCari?: string;
  kolom: Kolom<T>[];
  fields: FieldDef[] | ((nilai: NilaiForm, mode: 'tambah' | 'ubah') => FieldDef[]);
  awal: NilaiForm;
  /** Validasi lintas field yang tidak bisa dinyatakan per field (mis. "isi username atau email"). Dipanggil setelah `validasi`. */
  periksa?: (nilai: NilaiForm, mode: 'tambah' | 'ubah') => ApiFieldError[];
  /** Nilai form → body API. */
  keBody: (nilai: NilaiForm, mode: 'tambah' | 'ubah') => Record<string, unknown>;
  /** Mengisi form dari baris. Tanpa ini, tombol Ubah tidak ada. */
  dariBaris?: (baris: T) => NilaiForm;
  /** Efek samping perubahan satu field (mis. fase mengikuti tingkat). Mengembalikan field tambahan yang ikut berubah. */
  efek?: (nama: string, nilai: NilaiField, sekarang: NilaiForm) => NilaiForm;
  /** Tanpa ini, tombol Hapus tidak ada. */
  hapus?: { tombol?: string; label?: string; pesan: (baris: T) => string };
  /** Role yang boleh menambah, mengubah, menghapus (kontrak endpoint, bukan role halaman). */
  roleUbah: Role[];
  filter?: FilterDef | FilterDef[];
  /** Parameter query tetap (mis. `id_semester` dari SemesterPicker). Ikut kunci cache. */
  paramTetap?: Record<string, string | undefined>;
  /** Endpoint tanpa pencarian: kolom cari disembunyikan. */
  tanpaCari?: boolean;
  /** Petunjuk di kotak cari, mis. "Nama, username, email, NIS, atau NISN". */
  placeholderCari?: string;
  /** Keterangan kecil di atas form, mis. "Perubahan hanya berlaku untuk jenjang ini." */
  catatanForm?: string;
  /** Tombol tambahan di header kartu (mis. Import). */
  aksiHeader?: ReactNode;
  /** Tombol tambahan per baris khusus role pengubah (`roleUbah`). */
  aksiBaris?: (baris: T) => ReactNode;
  /** Tombol per baris yang tampil untuk semua role pembaca halaman (mis. tombol Detail), diletakkan sebelum Ubah. */
  aksiBarisPublik?: (baris: T) => ReactNode;
  /** Pembatasan Ubah/Hapus per baris (mis. TU tidak boleh mengubah/menghapus staf keuangan, BUG-102). Bawaan semua baris boleh. */
  bolehKelolaBaris?: (baris: T) => boolean;
  /** Callback tambahan setelah tambah/ubah/hapus sukses (mis. invalidasi cache terkait). */
  onSukses?: (mode: 'tambah' | 'ubah' | 'hapus') => Promise<void> | void;
  /** Callback kustom saat tombol "+ Tambah" diklik (menggantikan modal MasterForm bawaan untuk mode tambah). */
  onTambahKhusus?: () => void;
}

function pesanGalat(err: unknown): string {
  return err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server';
}

export function MasterCrud<T extends { id: string }>({ config: c }: { config: MasterConfig<T> }) {
  const [halaman, setHalaman] = useState(1);
  const [batas, setBatas] = useState(10);
  const [cari, setCari] = useState('');
  const [cariTunda, setCariTunda] = useState('');
  const [saring, setSaring] = useState<Record<string, string>>({});
  const [form, setForm] = useState<{ mode: 'tambah' | 'ubah'; id?: string } | null>(null);
  const dialog = useDialog();
  const qc = useQueryClient();
  const me = useSesi((s) => s.me);
  const bolehUbah = me !== null && hasRole(me, ['SUPER_ADMIN', ...c.roleUbah], host.jenjang);

  useEffect(() => {
    const t = setTimeout(() => setCariTunda(cari), 300);
    return () => clearTimeout(t);
  }, [cari]);

  const kunci = [host.jenjang ?? 'YAYASAN', c.kunci] as const;
  const query = useQuery({
    queryKey: [...kunci, { halaman, batas, cari: cariTunda, saring, tetap: c.paramTetap }],
    queryFn: () =>
      ambil<T[]>(c.path, {
        params: {
          page: halaman,
          limit: batas,
          ...c.paramTetap,
          ...(c.tanpaCari ? {} : { [namaParamCari(c)]: cariTunda || undefined }),
          ...Object.fromEntries(Object.entries(saring).filter(([, v]) => v !== '')),
        },
      }),
  });

  const hapusMut = useMutation({
    mutationFn: (id: string) => hapusApi<null>(`${c.path}/${id}`),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: kunci });
      await c.onSukses?.('hapus');
      dialog.sukses(res.message || 'Data berhasil dihapus');
    },
    onError: (err) => dialog.gagal(pesanGalat(err)),
  });

  async function konfirmasiHapus(b: T) {
    if (!c.hapus) return;
    const ya = await dialog.konfirmasi({ pesan: c.hapus.pesan(b), tombol: c.hapus.tombol });
    if (ya) hapusMut.mutate(b.id);
  }

  const kolomAksi: Kolom<T> | null =
    c.aksiBarisPublik || (bolehUbah && (c.dariBaris || c.hapus || c.aksiBaris))
      ? {
          judul: 'Aksi',
          rata: 'tengah',
          sel: (b) => {
            const publik = c.aksiBarisPublik?.(b);
            const kelola = bolehUbah && (c.bolehKelolaBaris ? c.bolehKelolaBaris(b) : true);
            const ekstra = bolehUbah ? c.aksiBaris?.(b) : undefined;
            if (!publik && !kelola && !ekstra) return <span className="text-body-secondary">-</span>;
            return (
              <span className="d-inline-flex gap-1">
                {publik}
                {kelola && c.dariBaris && (
                  <CButton size="sm" color="warning" variant="outline" onClick={() => setForm({ mode: 'ubah', id: b.id })}>Ubah</CButton>
                )}
                {kelola && c.hapus && (
                  <CButton size="sm" color="danger" disabled={hapusMut.isPending} onClick={() => void konfirmasiHapus(b)}>
                    {c.hapus.label ?? 'Hapus'}
                  </CButton>
                )}
                {ekstra}
              </span>
            );
          },
        }
      : null;

  const baris = query.data?.data ?? [];
  const daftarFilter = c.filter ? (Array.isArray(c.filter) ? c.filter : [c.filter]) : [];

  return (
    <>
      <PanelCard
        judul={c.judul}
        aksi={
          bolehUbah && (
            <>
              <CButton size="sm" color="primary" onClick={() => (c.onTambahKhusus ? c.onTambahKhusus() : setForm({ mode: 'tambah' }))}>+ Tambah</CButton>
              {c.aksiHeader}
            </>
          )
        }
      >
        {daftarFilter.length > 0 && (
          <div className="d-flex flex-wrap gap-3 mb-2">
            {daftarFilter.map((f) => (
              <label key={f.param} className="d-flex align-items-center gap-2">
                {f.label}
                {f.tipe === 'teks' ? (
                  <FilterTeks nilai={saring[f.param] ?? ''} onTerapkan={(v) => { setSaring((s) => ({ ...s, [f.param]: v })); setHalaman(1); }} />
                ) : (
                  <CFormSelect
                    size="sm"
                    value={saring[f.param] ?? ''}
                    onChange={(e) => { setSaring((s) => ({ ...s, [f.param]: e.target.value })); setHalaman(1); }}
                    style={{ width: 'auto' }}
                  >
                    <option value="">Semua</option>
                    {f.pilihan.map((p) => (
                      <option key={p.nilai} value={p.nilai}>{p.label}</option>
                    ))}
                  </CFormSelect>
                )}
              </label>
            ))}
          </div>
        )}
        {query.isError ? (
          <div className="text-center py-4">
            <p>{pesanGalat(query.error)}</p>
            <CButton size="sm" color="primary" onClick={() => void query.refetch()}>Coba Lagi</CButton>
          </div>
        ) : (
          <>
            {query.isFetching && <CSpinner size="sm" className="mb-2" />}
            <DataTable
              kolom={kolomAksi ? [...c.kolom, kolomAksi] : c.kolom}
              baris={baris}
              total={query.data?.meta?.total ?? 0}
              halaman={halaman}
              batas={batas}
              cari={cari}
              loading={query.isFetching}
              tanpaCari={c.tanpaCari}
              placeholderCari={c.placeholderCari}
              kunci={(b) => b.id}
              onHalaman={setHalaman}
              onBatas={(n) => { setBatas(n); setHalaman(1); }}
              onCari={(q) => { setCari(q); setHalaman(1); }}
            />
          </>
        )}
      </PanelCard>
      {form && (
        <MasterForm
          // key: form dibuat ulang tiap dibuka, jadi state isian tidak terbawa dari pembukaan sebelumnya.
          key={`${form.mode}-${form.id ?? 'baru'}`}
          config={c}
          mode={form.mode}
          baris={baris.find((b) => b.id === form.id)}
          onTutup={() => setForm(null)}
        />
      )}
    </>
  );
}

/** Kotak isian filter: nilai diterapkan saat Enter atau fokus keluar, supaya tiap ketikan tidak memicu permintaan. */
function FilterTeks(p: { nilai: string; onTerapkan: (v: string) => void }) {
  const [isi, setIsi] = useState(p.nilai);
  const terapkan = () => { if (isi.trim() !== p.nilai) p.onTerapkan(isi.trim()); };
  return (
    <CFormInput size="sm" style={{ width: 160 }} value={isi} onChange={(e) => setIsi(e.target.value)} onBlur={terapkan} onKeyDown={(e) => { if (e.key === 'Enter') terapkan(); }} />
  );
}

function MasterForm<T extends { id: string }>(p: { config: MasterConfig<T>; mode: 'tambah' | 'ubah'; baris?: T; onTutup: () => void }) {
  const c = p.config;
  const [nilai, setNilai] = useState<NilaiForm>(() => (p.baris && c.dariBaris ? c.dariBaris(p.baris) : c.awal));
  const [galat, setGalat] = useState<ApiFieldError[] | null>(null);
  const dialog = useDialog();
  const qc = useQueryClient();
  const fields = typeof c.fields === 'function' ? c.fields(nilai, p.mode) : c.fields;

  const simpan = useMutation({
    mutationFn: () => {
      const body = c.keBody(nilai, p.mode);
      return p.mode === 'tambah' ? kirim<T>(c.path, body) : ubahApi<T>(`${c.path}/${p.baris?.id ?? ''}`, body);
    },
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', c.kunci] });
      await c.onSukses?.(p.mode);
      p.onTutup();
      dialog.sukses(res.message || 'Data berhasil disimpan');
    },
    onError: (err) => {
      if (err instanceof ApiError && err.errors?.length) setGalat(err.errors);
      else dialog.gagal(pesanGalat(err));
    },
  });

  function kirimForm() {
    const lokal = [...validasi(fields, nilai), ...(c.periksa?.(nilai, p.mode) ?? [])];
    setGalat(lokal.length ? lokal : null);
    if (lokal.length === 0) simpan.mutate();
  }

  return (
    <CModal visible size="lg" backdrop="static" onClose={p.onTutup}>
      <CModalHeader>
        <CModalTitle>{p.mode === 'tambah' ? 'Tambah' : 'Ubah'} {c.item}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {c.catatanForm && <p className="text-body-secondary small">{c.catatanForm}</p>}
        <FormBuilder
          fields={fields}
          nilai={nilai}
          errors={galat}
          onUbah={(nama, v) => setNilai((s) => ({ ...s, [nama]: v, ...c.efek?.(nama, v, s) }))}
        />
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={simpan.isPending}>Batal</CButton>
        <CButton color="primary" onClick={kirimForm} disabled={simpan.isPending}>
          {simpan.isPending && <CSpinner size="sm" className="me-2" />}
          Simpan
        </CButton>
      </CModalFooter>
    </CModal>
  );
}
