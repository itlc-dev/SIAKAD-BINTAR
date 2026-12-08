import {
  CAlert, CBadge, CButton, CCard, CCardBody, CCardFooter, CCardHeader, CCol, CFormCheck, CFormInput, CFormLabel, CFormSelect,
  CListGroup, CListGroupItem, CRow, CSpinner, CTable, CTableBody, CTableDataCell, CTableHead, CTableHeaderCell, CTableRow,
} from '@coreui/react';
import type { CetakKartuMassalHasil, KartuUjian } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { host } from '../../../app/host';
import { bolehBuka } from '../../../lib/access';
import { ApiError } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { useSesi } from '../../auth/sesi';
import { cariSiswa, cetakKartu, cetakKartuMassal, daftarPeriodeUjian, semuaPenempatanUjian, type SiswaCari } from '../api';
import { AlurKesiapanUjian } from '../components/AlurKesiapanUjian';
import { KartuUjianCetak, KartuUjianLembarJamak } from '../KartuUjianCetak';
import {
  bagiLembarKartu, ekstrakRombelPeserta, ekstrakRuangPeserta, hapusDariKeranjang, labelStatusPenempatan, tambahKeKeranjang, type ItemKeranjangKartu,
} from '../ujian';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');

/**
 * ADM-38 Cetak kartu ujian (TU, AJ; BUG-070, BUG-071, PRM-05). Staf memilih periode ujian (bawaan periode aktif), lalu bisa
 * mencetak tunggal lewat pencarian siswa atau mencentang siswa / satu rombel ke keranjang untuk cetak jamak 6 kartu (90 × 80 mm)
 * per halaman A4. Server selalu mengevaluasi ulang status kartu: siswa menunggak dilaporkan per siswa.
 */
export function CetakKartuPage() {
  const me = useSesi((s) => s.me);
  const bolehPenempatan = me !== null && bolehBuka(me, ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'], host.jenjang);
  const jenjang = host.jenjang ?? 'YAYASAN';
  const [searchParams, setSearchParams] = useSearchParams();
  const [pilihPeriode, setPilihPeriode] = useState('');
  const [filterRombel, setFilterRombel] = useState('');
  const [filterRuang, setFilterRuang] = useState('');
  const [filterTeks, setFilterTeks] = useState('');
  const [tercentang, setTercentang] = useState<Set<string>>(new Set());
  const [keranjang, setKeranjang] = useState<ItemKeranjangKartu[]>([]);
  const [tersalinBlokir, setTersalinBlokir] = useState(false);

  const [kata, setKata] = useState('');
  const [tunda, setTunda] = useState('');
  const [siswaTunggal, setSiswaTunggal] = useState<SiswaCari | null>(null);
  const [kartuTunggal, setKartuTunggal] = useState<KartuUjian | null>(null);
  const [hasilJamak, setHasilJamak] = useState<CetakKartuMassalHasil | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [muat, setMuat] = useState(false);

  const periodeQ = useQuery({ queryKey: [jenjang, 'ujian', 'periode'], queryFn: daftarPeriodeUjian, retry: false });
  const daftarPeriode = useMemo(() => periodeQ.data?.data ?? [], [periodeQ.data]);
  const paramPeriode = searchParams.get('id_periode') ?? '';
  const periodeDariUrl = daftarPeriode.some((p) => p.id === paramPeriode) ? paramPeriode : '';
  const idPeriode = pilihPeriode || periodeDariUrl || daftarPeriode.find((p) => p.is_active)?.id || daftarPeriode[0]?.id || '';
  const periodeAktif = daftarPeriode.find((p) => p.id === idPeriode);

  const penempatanQ = useQuery({
    queryKey: [jenjang, 'ujian', 'penempatan-cetak', idPeriode],
    queryFn: () => semuaPenempatanUjian(idPeriode),
    enabled: idPeriode !== '',
    retry: false,
  });
  const semuaPeserta = useMemo(() => penempatanQ.data?.data ?? [], [penempatanQ.data]);
  const daftarRombel = useMemo(() => ekstrakRombelPeserta(semuaPeserta), [semuaPeserta]);
  const daftarRuang = useMemo(() => ekstrakRuangPeserta(semuaPeserta), [semuaPeserta]);

  const pesertaTampil = useMemo(() => {
    const q = filterTeks.trim().toLowerCase();
    return semuaPeserta.filter((p) => {
      if (filterRombel && p.id_rombel !== filterRombel) return false;
      if (filterRuang && p.id_ruang_ujian !== filterRuang) return false;
      if (q && !p.nama_lengkap.toLowerCase().includes(q) && !(p.nis ?? '').toLowerCase().includes(q) && !p.no_peserta.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [semuaPeserta, filterRombel, filterRuang, filterTeks]);

  const idDiKeranjang = useMemo(() => new Set(keranjang.map((x) => x.id_siswa)), [keranjang]);
  const semuaTampilTercentang = pesertaTampil.length > 0 && pesertaTampil.every((p) => tercentang.has(p.id_siswa));

  useEffect(() => {
    const t = setTimeout(() => setTunda(kata.trim()), 300);
    return () => clearTimeout(t);
  }, [kata]);
  const cari = useQuery({ queryKey: [jenjang, 'ujian', 'cari-siswa', tunda], queryFn: () => cariSiswa(tunda), enabled: tunda.length >= 2 });

  const muatKartuTunggal = useCallback(async (s: SiswaCari, periodeId: string) => {
    setKartuTunggal(null);
    setHasilJamak(null);
    setGalat(null);
    setMuat(true);
    try {
      setKartuTunggal((await cetakKartu(s.id, periodeId || undefined)).data);
    } catch (e) {
      setGalat(`${s.nama_lengkap}: ${pesanGalat(e)}`);
    } finally {
      setMuat(false);
    }
  }, []);

  const gantiPeriode = (baru: string) => {
    setPilihPeriode(baru);
    setFilterRombel('');
    setFilterRuang('');
    setTercentang(new Set());
    setHasilJamak(null);
    setTersalinBlokir(false);
    setGalat(null);
    setSearchParams(baru ? { id_periode: baru } : {}, { replace: true });
    if (siswaTunggal) void muatKartuTunggal(siswaTunggal, baru);
  };

  const toggleCentang = (idSiswa: string, checked: boolean) => {
    setTercentang((prev) => {
      const next = new Set(prev);
      if (checked) next.add(idSiswa); else next.delete(idSiswa);
      return next;
    });
  };

  const tambahTercentang = () => {
    const dipilih: ItemKeranjangKartu[] = pesertaTampil
      .filter((p) => tercentang.has(p.id_siswa))
      .map((p) => ({ id_siswa: p.id_siswa, nama_lengkap: p.nama_lengkap, nis: p.nis, nama_rombel: p.nama_rombel }));
    setKeranjang((prev) => tambahKeKeranjang(prev, dipilih));
    setTercentang(new Set());
  };

  const tambahSatuRombel = () => {
    if (!filterRombel) return;
    const anggota: ItemKeranjangKartu[] = semuaPeserta
      .filter((p) => p.id_rombel === filterRombel)
      .map((p) => ({ id_siswa: p.id_siswa, nama_lengkap: p.nama_lengkap, nis: p.nis, nama_rombel: p.nama_rombel }));
    setKeranjang((prev) => tambahKeKeranjang(prev, anggota));
  };

  const tambahSatuRuang = () => {
    if (!filterRuang) return;
    const anggota: ItemKeranjangKartu[] = semuaPeserta
      .filter((p) => p.id_ruang_ujian === filterRuang)
      .map((p) => ({ id_siswa: p.id_siswa, nama_lengkap: p.nama_lengkap, nis: p.nis, nama_rombel: p.nama_rombel }));
    setKeranjang((prev) => tambahKeKeranjang(prev, anggota));
  };

  const salinDaftarTerblokir = async () => {
    if (!hasilJamak || hasilJamak.gagal.length === 0) return;
    const teks = hasilJamak.gagal.map((g) => `${g.nama_lengkap} (${g.nis ?? '-'}): ${g.alasan}`).join('\n');
    try {
      await navigator.clipboard?.writeText(teks);
      setTersalinBlokir(true);
      setTimeout(() => setTersalinBlokir(false), 2500);
    } catch {
      // Clipboard tidak tersedia di konteks non-HTTPS
    }
  };

  const prosesKeranjang = async () => {
    if (keranjang.length === 0) return;
    setKartuTunggal(null);
    setSiswaTunggal(null);
    setHasilJamak(null);
    setGalat(null);
    setMuat(true);
    try {
      const semuaBerhasil: KartuUjian[] = [];
      const semuaGagal: CetakKartuMassalHasil['gagal'] = [];
      let periodeHasil = null as CetakKartuMassalHasil['periode'] | null;
      // Backend menerima maks 100 siswa per permintaan; bagi otomatis bila keranjang lebih besar.
      for (let i = 0; i < keranjang.length; i += 100) {
        const potongan = keranjang.slice(i, i + 100).map((x) => x.id_siswa);
        const r = (await cetakKartuMassal({ id_periode_ujian: idPeriode || undefined, id_siswa: potongan })).data;
        periodeHasil = r.periode;
        semuaBerhasil.push(...r.berhasil);
        semuaGagal.push(...r.gagal);
      }
      if (periodeHasil) setHasilJamak({ periode: periodeHasil, berhasil: semuaBerhasil, gagal: semuaGagal });
    } catch (e) {
      setGalat(pesanGalat(e));
    } finally {
      setMuat(false);
    }
  };

  const jumlahHalamanA4 = hasilJamak ? bagiLembarKartu(hasilJamak.berhasil).length : 0;

  return (
    <>
      <h4 className="mb-3 d-print-none">Cetak Kartu Ujian</h4>

      <AlurKesiapanUjian periode={periodeAktif ?? null} tahapAktif="cetak" />

      <CCard className="mb-3 d-print-none">
        <CCardBody>
          <CFormLabel htmlFor="cetak-periode">Periode ujian</CFormLabel>
          <CFormSelect id="cetak-periode" value={idPeriode} onChange={(e) => gantiPeriode(e.target.value)} disabled={periodeQ.isLoading}>
            {daftarPeriode.length === 0 && <option value="">Belum ada periode ujian</option>}
            {daftarPeriode.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nama_semester} · {p.jenis_ujian} ({tanggalIndonesia(p.tgl_mulai)} - {tanggalIndonesia(p.tgl_selesai)})
                {p.is_active ? ' · Aktif' : ''} · {labelStatusPenempatan(p.status_penempatan)}
              </option>
            ))}
          </CFormSelect>
          {periodeAktif && periodeAktif.status_penempatan !== 'DIUMUMKAN' && (
            <CAlert color="warning" className="mt-2 mb-0 py-2 small">
              Penempatan peserta periode ini masih berstatus <strong>{labelStatusPenempatan(periodeAktif.status_penempatan)}</strong>. Umumkan penempatan dulu sebelum mencetak kartu.
              {bolehPenempatan && (
                <Link to={`/admin/ujian/penempatan?id_periode=${encodeURIComponent(idPeriode)}&tab=penempatan`} className="ms-1">
                  Buka Jadwal &amp; Penempatan →
                </Link>
              )}
            </CAlert>
          )}
        </CCardBody>
      </CCard>

      <CRow className="g-3 mb-3 d-print-none">
        <CCol lg={8}>
          <CCard className="mb-3">
            <CCardHeader className="d-flex justify-content-between align-items-center flex-wrap gap-2">
              <span>Pilih Peserta untuk Cetak Jamak</span>
              <span className="small text-body-secondary">{pesertaTampil.length} dari {semuaPeserta.length} peserta</span>
            </CCardHeader>
            <CCardBody>
              <CRow className="g-2 mb-2 align-items-end">
                <CCol sm={4}>
                  <CFormLabel htmlFor="filter-rombel" className="small mb-1">Rombel</CFormLabel>
                  <CFormSelect id="filter-rombel" size="sm" value={filterRombel} onChange={(e) => { setFilterRombel(e.target.value); setTercentang(new Set()); }}>
                    <option value="">Semua rombel</option>
                    {daftarRombel.map((r) => <option key={r.id} value={r.id}>{r.nama} ({r.jumlah})</option>)}
                  </CFormSelect>
                </CCol>
                <CCol sm={4}>
                  <CFormLabel htmlFor="filter-ruang" className="small mb-1">Ruang ujian</CFormLabel>
                  <CFormSelect id="filter-ruang" size="sm" value={filterRuang} onChange={(e) => { setFilterRuang(e.target.value); setTercentang(new Set()); }}>
                    <option value="">Semua ruang</option>
                    {daftarRuang.map((r) => <option key={r.id} value={r.id}>{r.nama} ({r.jumlah})</option>)}
                  </CFormSelect>
                </CCol>
                <CCol sm={4}>
                  <CFormLabel htmlFor="filter-peserta" className="small mb-1">Saring nama / NIS / no. peserta</CFormLabel>
                  <CFormInput id="filter-peserta" size="sm" placeholder="Ketik untuk menyaring" value={filterTeks} onChange={(e) => setFilterTeks(e.target.value)} />
                </CCol>
              </CRow>

              {penempatanQ.isLoading && <CSpinner size="sm" />}
              {penempatanQ.isSuccess && semuaPeserta.length === 0 && (
                <p className="small text-body-secondary mb-0">Belum ada penempatan peserta pada periode ini.</p>
              )}
              {pesertaTampil.length > 0 && (
                <div style={{ maxHeight: 300, overflowY: 'auto' }}>
                  <CTable small hover responsive className="mb-0">
                    <CTableHead>
                      <CTableRow>
                        <CTableHeaderCell style={{ width: 34 }}>
                          <CFormCheck
                            aria-label="Pilih semua peserta yang tampil"
                            checked={semuaTampilTercentang}
                            onChange={(e) => setTercentang(e.target.checked ? new Set(pesertaTampil.map((p) => p.id_siswa)) : new Set())}
                          />
                        </CTableHeaderCell>
                        <CTableHeaderCell>No. Peserta</CTableHeaderCell>
                        <CTableHeaderCell>Nama</CTableHeaderCell>
                        <CTableHeaderCell>Rombel</CTableHeaderCell>
                        <CTableHeaderCell>Ruang / Kursi</CTableHeaderCell>
                        <CTableHeaderCell />
                      </CTableRow>
                    </CTableHead>
                    <CTableBody>
                      {pesertaTampil.map((p) => {
                        const sudah = idDiKeranjang.has(p.id_siswa);
                        return (
                          <CTableRow
                            key={p.id}
                            style={{ cursor: 'pointer' }}
                            onClick={() => toggleCentang(p.id_siswa, !tercentang.has(p.id_siswa))}
                          >
                            <CTableDataCell onClick={(e) => e.stopPropagation()}>
                              <CFormCheck
                                aria-label={`Centang ${p.nama_lengkap}`}
                                checked={tercentang.has(p.id_siswa)}
                                onChange={(e) => toggleCentang(p.id_siswa, e.target.checked)}
                              />
                            </CTableDataCell>
                            <CTableDataCell className="text-nowrap">{p.no_peserta}</CTableDataCell>
                            <CTableDataCell>{p.nama_lengkap} <span className="small text-body-secondary">({p.nis ?? '-'})</span></CTableDataCell>
                            <CTableDataCell>{p.nama_rombel ?? '-'}</CTableDataCell>
                            <CTableDataCell>{p.nama_ruangan} · #{p.no_kursi}</CTableDataCell>
                            <CTableDataCell className="text-end text-nowrap" onClick={(e) => e.stopPropagation()}>
                              {sudah ? (
                                <CBadge color="success">Di keranjang</CBadge>
                              ) : (
                                <CButton
                                  size="sm" color="secondary" variant="ghost"
                                  onClick={() => setKeranjang((prev) => tambahKeKeranjang(prev, [{
                                    id_siswa: p.id_siswa, nama_lengkap: p.nama_lengkap, nis: p.nis, nama_rombel: p.nama_rombel,
                                  }]))}
                                >
                                  + Keranjang
                                </CButton>
                              )}
                            </CTableDataCell>
                          </CTableRow>
                        );
                      })}
                    </CTableBody>
                  </CTable>
                </div>
              )}
            </CCardBody>
            <CCardFooter className="d-flex flex-wrap gap-2 align-items-center">
              <span title={tercentang.size === 0 ? 'Centang peserta di tabel terlebih dahulu' : undefined}>
                <CButton size="sm" color="primary" variant="outline" disabled={tercentang.size === 0} onClick={tambahTercentang}>
                  + Tambah dicentang ke keranjang{tercentang.size > 0 ? ` (${tercentang.size})` : ''}
                </CButton>
              </span>
              <span title={!filterRombel ? 'Pilih 1 rombel pada filter di atas' : undefined}>
                <CButton size="sm" color="secondary" variant="outline" disabled={!filterRombel} onClick={tambahSatuRombel}>
                  + Masukkan 1 rombel ke keranjang
                </CButton>
              </span>
              <span title={!filterRuang ? 'Pilih 1 ruang ujian pada filter di atas' : undefined}>
                <CButton size="sm" color="secondary" variant="outline" disabled={!filterRuang} onClick={tambahSatuRuang}>
                  + Masukkan 1 ruang ke keranjang
                </CButton>
              </span>
            </CCardFooter>
          </CCard>

          <CCard>
            <CCardHeader>Cari Siswa Langsung (Cetak Tunggal / Tambah ke Keranjang)</CCardHeader>
            <CCardBody>
              <CFormLabel htmlFor="cetak-cari-siswa" className="visually-hidden">Cari siswa</CFormLabel>
              <CFormInput id="cetak-cari-siswa" placeholder="Cari nama, NIS, atau NISN siswa (minimal 2 huruf)" value={kata} onChange={(e) => setKata(e.target.value)} />
              {cari.isFetching && <CSpinner size="sm" className="mt-2" />}
              {cari.data && (
                <CListGroup className="mt-2">
                  {cari.data.data.length === 0 && <CListGroupItem className="text-body-secondary">Tidak ditemukan</CListGroupItem>}
                  {cari.data.data.map((s) => (
                    <CListGroupItem key={s.id} className="d-flex justify-content-between align-items-center gap-2 flex-wrap">
                      <span>{s.nama_lengkap} <span className="small text-body-secondary">({s.nis ?? '-'})</span></span>
                      <div className="d-flex gap-2">
                        <CButton
                          size="sm" color="secondary" variant="outline" disabled={idDiKeranjang.has(s.id)}
                          onClick={() => setKeranjang((prev) => tambahKeKeranjang(prev, [{
                            id_siswa: s.id, nama_lengkap: s.nama_lengkap, nis: s.nis, nama_rombel: null,
                          }]))}
                        >
                          {idDiKeranjang.has(s.id) ? 'Di keranjang' : '+ Keranjang'}
                        </CButton>
                        <CButton size="sm" color="primary" variant="outline" onClick={() => { setSiswaTunggal(s); void muatKartuTunggal(s, idPeriode); }}>
                          Cetak 1 kartu
                        </CButton>
                      </div>
                    </CListGroupItem>
                  ))}
                </CListGroup>
              )}
            </CCardBody>
          </CCard>
        </CCol>

        <CCol lg={4}>
          <CCard className="h-100">
            <CCardHeader className="d-flex justify-content-between align-items-center">
              <span>Keranjang Cetak ({keranjang.length})</span>
              {keranjang.length > 0 && (
                <CButton size="sm" color="danger" variant="ghost" onClick={() => { setKeranjang([]); setHasilJamak(null); }}>
                  Kosongkan
                </CButton>
              )}
            </CCardHeader>
            <CCardBody className="d-flex flex-column">
              {keranjang.length === 0 ? (
                <p className="small text-body-secondary mb-3">
                  Centang siswa atau masukkan satu rombel dari tabel di samping untuk mencetak 6 kartu (90 × 80 mm) per halaman A4.
                </p>
              ) : (
                <CListGroup className="mb-3" style={{ maxHeight: 340, overflowY: 'auto' }}>
                  {keranjang.map((item) => (
                    <CListGroupItem key={item.id_siswa} className="d-flex justify-content-between align-items-center py-1 px-2">
                      <div className="small">
                        <div className="fw-semibold">{item.nama_lengkap}</div>
                        <div className="text-body-secondary">{item.nis ?? '-'}{item.nama_rombel ? ` · ${item.nama_rombel}` : ''}</div>
                      </div>
                      <CButton size="sm" color="secondary" variant="ghost" aria-label={`Hapus ${item.nama_lengkap}`}
                        onClick={() => setKeranjang((prev) => hapusDariKeranjang(prev, item.id_siswa))}>
                        ×
                      </CButton>
                    </CListGroupItem>
                  ))}
                </CListGroup>
              )}
              <div className="mt-auto">
                <CButton color="primary" className="w-100" disabled={keranjang.length === 0 || muat} onClick={() => void prosesKeranjang()}>
                  {muat ? 'Memproses kartu…' : `Siapkan Cetak Jamak (${keranjang.length})`}
                </CButton>
              </div>
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>

      {muat && <CSpinner size="sm" className="d-print-none" />}
      {galat && <CAlert color="warning" className="d-print-none">{galat}</CAlert>}

      {hasilJamak && (
        <>
          {hasilJamak.gagal.length > 0 && (
            <CAlert color="warning" className="d-print-none">
              <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-1">
                <div className="fw-semibold">{hasilJamak.gagal.length} siswa tidak dapat dicetak (terblokir / belum memenuhi syarat):</div>
                <CButton size="sm" color="warning" variant="outline" onClick={() => void salinDaftarTerblokir()}>
                  {tersalinBlokir ? 'Tersalin ✓' : 'Salin Daftar Terblokir'}
                </CButton>
              </div>
              <ul className="mb-0 small">
                {hasilJamak.gagal.map((g) => (
                  <li key={g.id_siswa}><strong>{g.nama_lengkap}</strong>{g.nis ? ` (${g.nis})` : ''}: {g.alasan}</li>
                ))}
              </ul>
            </CAlert>
          )}
          {hasilJamak.berhasil.length > 0 ? (
            <>
              <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3 d-print-none">
                <span className="small text-body-secondary">
                  Siap dicetak: <strong>{hasilJamak.berhasil.length} kartu</strong> ({jumlahHalamanA4} halaman A4 · 6 kartu 90 × 80 mm per halaman).
                </span>
                <CButton color="primary" onClick={() => window.print()}>
                  Cetak {hasilJamak.berhasil.length} Kartu
                </CButton>
              </div>
              <KartuUjianLembarJamak daftar={hasilJamak.berhasil} />
            </>
          ) : (
            <CAlert color="danger" className="d-print-none">Tidak ada kartu yang dapat dicetak dari keranjang ini.</CAlert>
          )}
        </>
      )}

      {kartuTunggal && (
        <>
          <KartuUjianCetak data={kartuTunggal} />
          <CButton color="primary" className="mt-3 d-print-none" onClick={() => window.print()}>Cetak</CButton>
        </>
      )}
    </>
  );
}
