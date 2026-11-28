import {
  CButton,
  CCol,
  CFormCheck,
  CFormInput,
  CFormLabel,
  CFormTextarea,
  CNav,
  CNavItem,
  CNavLink,
  CRow,
} from '@coreui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PengaturanSekolah } from '@bintar-cms/types';
import { useEffect, useState, type FormEvent } from 'react';
import { useDialog } from '../../components/ui/Dialogs';
import { FileUploader } from '../../components/ui/FileUploader';
import { PanelCard } from '../../components/ui/PanelCard';
import { resolveMediaUrl } from '../../lib/access';
import { ambil, ApiError, ubah } from '../../lib/api-client';

export function PengaturanPage() {
  const qc = useQueryClient();
  const dialog = useDialog();
  const [tab, setTab] = useState<'identitas' | 'profil' | 'faq' | 'tautan'>('identitas');
  const [draft, setDraft] = useState<PengaturanSekolah | null>(null);

  const { data } = useQuery({
    queryKey: ['cms', 'pengaturan'],
    queryFn: () => ambil<PengaturanSekolah>('/pengaturan').then((r) => r.data),
  });

  useEffect(() => {
    if (data) setDraft(structuredClone(data));
  }, [data]);

  const simpanMut = useMutation({
    mutationFn: (d: PengaturanSekolah) =>
      ubah<PengaturanSekolah>('/pengaturan', {
        nama_yayasan: d.nama_yayasan,
        subjudul_yayasan: d.subjudul_yayasan,
        nama_singkat: d.nama_singkat,
        tagline: d.tagline,
        logo_url: d.logo_url,
        hero_judul: d.hero_judul,
        hero_subjudul: d.hero_subjudul,
        hero_foto_url: d.hero_foto_url,
        tentang_judul: d.tentang_judul,
        tentang_foto_url: d.tentang_foto_url,
        tentang_paragraf: d.tentang_paragraf.filter((x) => x.trim()),
        visi: d.visi,
        misi: d.misi.filter((x) => x.trim()),
        sejarah: d.sejarah.filter((x) => x.judul.trim()),
        sejarah_foto_url: d.sejarah_foto_url,
        faq: d.faq.filter((x) => x.pertanyaan.trim()),
        email: d.email,
        nomor_admin: d.nomor_admin,
        alamat: d.alamat,
        jam_layanan: d.jam_layanan,
        peta_embed_url: d.peta_embed_url?.trim() || null,
        tampil_ppdb: d.tampil_ppdb,
        ppdb_teks_bilah: d.ppdb_teks_bilah,
        ppdb_judul_cta: d.ppdb_judul_cta,
        ppdb_deskripsi_cta: d.ppdb_deskripsi_cta,
        url_ppdb: d.url_ppdb,
        url_lacak_ppdb: d.url_lacak_ppdb,
        url_siakad: d.url_siakad,
        sosial_whatsapp: d.sosial_whatsapp,
        sosial_facebook: d.sosial_facebook,
        sosial_instagram: d.sosial_instagram,
        sosial_youtube: d.sosial_youtube,
        sosial_tiktok: d.sosial_tiktok,
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menyimpan pengaturan'),
  });

  if (!draft) return <p className="text-body-secondary">Memuat pengaturan…</p>;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (draft) simpanMut.mutate(draft);
  }

  return (
    <PanelCard judul="Pengaturan Sekolah, Profil & Tautan SIAKAD/PPDB">
      <CNav variant="tabs" className="mb-4">
        <CNavItem>
          <CNavLink active={tab === 'identitas'} onClick={() => setTab('identitas')} style={{ cursor: 'pointer' }}>
            Identitas &amp; Hero
          </CNavLink>
        </CNavItem>
        <CNavItem>
          <CNavLink active={tab === 'profil'} onClick={() => setTab('profil')} style={{ cursor: 'pointer' }}>
            Tentang, Visi, Misi &amp; Sejarah
          </CNavLink>
        </CNavItem>
        <CNavItem>
          <CNavLink active={tab === 'faq'} onClick={() => setTab('faq')} style={{ cursor: 'pointer' }}>
            FAQ
          </CNavLink>
        </CNavItem>
        <CNavItem>
          <CNavLink active={tab === 'tautan'} onClick={() => setTab('tautan')} style={{ cursor: 'pointer' }}>
            Kontak, Media Sosial &amp; Tautan
          </CNavLink>
        </CNavItem>
      </CNav>

      <form onSubmit={submit}>
        {tab === 'identitas' && (
          <>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Nama Yayasan</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  required
                  value={draft.nama_yayasan}
                  onChange={(e) => setDraft({ ...draft, nama_yayasan: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Subjudul &amp; Nama Singkat</CFormLabel>
              <CCol sm={4}>
                <CFormInput
                  required
                  value={draft.subjudul_yayasan}
                  onChange={(e) => setDraft({ ...draft, subjudul_yayasan: e.target.value })}
                />
              </CCol>
              <CCol sm={5}>
                <CFormInput
                  required
                  value={draft.nama_singkat}
                  onChange={(e) => setDraft({ ...draft, nama_singkat: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Tagline</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  required
                  value={draft.tagline}
                  onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Judul Hero</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  required
                  value={draft.hero_judul}
                  onChange={(e) => setDraft({ ...draft, hero_judul: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Subjudul Hero</CFormLabel>
              <CCol sm={9}>
                <CFormTextarea
                  rows={2}
                  required
                  value={draft.hero_subjudul}
                  onChange={(e) => setDraft({ ...draft, hero_subjudul: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Foto Latar Hero</CFormLabel>
              <CCol sm={9}>
                <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                  <CFormInput
                    value={draft.hero_foto_url}
                    onChange={(e) => setDraft({ ...draft, hero_foto_url: e.target.value })}
                    style={{ flex: 1 }}
                  />
                  <FileUploader
                    terima="GAMBAR"
                    label="Unggah Foto Hero"
                    onSelesai={(m) => setDraft({ ...draft, hero_foto_url: m.url_publik })}
                  />
                </div>
                {draft.hero_foto_url && (
                  <img
                    src={resolveMediaUrl(draft.hero_foto_url)}
                    alt="Foto hero"
                    className="cms-thumb"
                    style={{ maxWidth: 280 }}
                  />
                )}
              </CCol>
            </CRow>
          </>
        )}

        {tab === 'profil' && (
          <>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Judul Tentang (Beranda)</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  required
                  value={draft.tentang_judul}
                  onChange={(e) => setDraft({ ...draft, tentang_judul: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Foto Tentang (Beranda)</CFormLabel>
              <CCol sm={9}>
                <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                  <CFormInput
                    value={draft.tentang_foto_url}
                    onChange={(e) => setDraft({ ...draft, tentang_foto_url: e.target.value })}
                    style={{ flex: 1 }}
                  />
                  <FileUploader
                    terima="GAMBAR"
                    label="Unggah Foto Tentang"
                    onSelesai={(m) => setDraft({ ...draft, tentang_foto_url: m.url_publik })}
                  />
                </div>
                {draft.tentang_foto_url && (
                  <img
                    src={resolveMediaUrl(draft.tentang_foto_url)}
                    alt="Foto tentang sekolah"
                    className="cms-thumb"
                    style={{ maxWidth: 240 }}
                  />
                )}
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Paragraf Tentang</CFormLabel>
              <CCol sm={9} className="d-grid gap-2">
                {draft.tentang_paragraf.map((par, i) => (
                  <div key={i} className="d-flex gap-2 align-items-start">
                    <CFormTextarea
                      rows={2}
                      value={par}
                      onChange={(e) => {
                        const next = [...draft.tentang_paragraf];
                        next[i] = e.target.value;
                        setDraft({ ...draft, tentang_paragraf: next });
                      }}
                    />
                    <CButton
                      type="button"
                      size="sm"
                      color="danger"
                      variant="outline"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          tentang_paragraf: draft.tentang_paragraf.filter((_, idx) => idx !== i),
                        })
                      }
                    >
                      Hapus
                    </CButton>
                  </div>
                ))}
                <div>
                  <CButton
                    type="button"
                    size="sm"
                    color="secondary"
                    variant="outline"
                    onClick={() => setDraft({ ...draft, tentang_paragraf: [...draft.tentang_paragraf, ''] })}
                  >
                    + Tambah Paragraf
                  </CButton>
                </div>
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Visi</CFormLabel>
              <CCol sm={9}>
                <CFormTextarea rows={2} required value={draft.visi} onChange={(e) => setDraft({ ...draft, visi: e.target.value })} />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Misi</CFormLabel>
              <CCol sm={9} className="d-grid gap-2">
                {draft.misi.map((m, i) => (
                  <div key={i} className="d-flex gap-2">
                    <CFormInput
                      value={m}
                      onChange={(e) => {
                        const next = [...draft.misi];
                        next[i] = e.target.value;
                        setDraft({ ...draft, misi: next });
                      }}
                    />
                    <CButton
                      type="button"
                      size="sm"
                      color="danger"
                      variant="outline"
                      onClick={() => setDraft({ ...draft, misi: draft.misi.filter((_, idx) => idx !== i) })}
                    >
                      Hapus
                    </CButton>
                  </div>
                ))}
                <div>
                  <CButton
                    type="button"
                    size="sm"
                    color="secondary"
                    variant="outline"
                    onClick={() => setDraft({ ...draft, misi: [...draft.misi, ''] })}
                  >
                    + Tambah Misi
                  </CButton>
                </div>
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Tonggak Sejarah</CFormLabel>
              <CCol sm={9} className="d-grid gap-2">
                {draft.sejarah.map((s, i) => (
                  <div key={i} className="border p-2 rounded d-grid gap-2">
                    <div className="d-flex gap-2">
                      <CFormInput
                        placeholder="Tahun"
                        style={{ maxWidth: 110 }}
                        value={s.tahun}
                        onChange={(e) => {
                          const next = [...draft.sejarah];
                          next[i] = { ...next[i], tahun: e.target.value };
                          setDraft({ ...draft, sejarah: next });
                        }}
                      />
                      <CFormInput
                        placeholder="Judul tonggak"
                        value={s.judul}
                        onChange={(e) => {
                          const next = [...draft.sejarah];
                          next[i] = { ...next[i], judul: e.target.value };
                          setDraft({ ...draft, sejarah: next });
                        }}
                      />
                      <CButton
                        type="button"
                        size="sm"
                        color="danger"
                        variant="outline"
                        onClick={() => setDraft({ ...draft, sejarah: draft.sejarah.filter((_, idx) => idx !== i) })}
                      >
                        Hapus
                      </CButton>
                    </div>
                    <CFormInput
                      placeholder="Deskripsi singkat"
                      value={s.deskripsi}
                      onChange={(e) => {
                        const next = [...draft.sejarah];
                        next[i] = { ...next[i], deskripsi: e.target.value };
                        setDraft({ ...draft, sejarah: next });
                      }}
                    />
                  </div>
                ))}
                <div>
                  <CButton
                    type="button"
                    size="sm"
                    color="secondary"
                    variant="outline"
                    onClick={() =>
                      setDraft({ ...draft, sejarah: [...draft.sejarah, { tahun: '', judul: '', deskripsi: '' }] })
                    }
                  >
                    + Tambah Tonggak
                  </CButton>
                </div>
              </CCol>
            </CRow>
          </>
        )}

        {tab === 'faq' && (
          <CRow className="mb-3">
            <CFormLabel className="col-sm-3 col-form-label">Daftar FAQ</CFormLabel>
            <CCol sm={9} className="d-grid gap-3">
              {draft.faq.map((item, i) => (
                <div key={i} className="border p-3 rounded d-grid gap-2">
                  <div className="d-flex gap-2">
                    <CFormInput
                      placeholder="Pertanyaan"
                      value={item.pertanyaan}
                      onChange={(e) => {
                        const next = [...draft.faq];
                        next[i] = { ...next[i], pertanyaan: e.target.value };
                        setDraft({ ...draft, faq: next });
                      }}
                    />
                    <CButton
                      type="button"
                      size="sm"
                      color="danger"
                      variant="outline"
                      onClick={() => setDraft({ ...draft, faq: draft.faq.filter((_, idx) => idx !== i) })}
                    >
                      Hapus
                    </CButton>
                  </div>
                  <CFormTextarea
                    rows={2}
                    placeholder="Jawaban"
                    value={item.jawaban}
                    onChange={(e) => {
                      const next = [...draft.faq];
                      next[i] = { ...next[i], jawaban: e.target.value };
                      setDraft({ ...draft, faq: next });
                    }}
                  />
                </div>
              ))}
              <div>
                <CButton
                  type="button"
                  size="sm"
                  color="secondary"
                  variant="outline"
                  onClick={() => setDraft({ ...draft, faq: [...draft.faq, { pertanyaan: '', jawaban: '' }] })}
                >
                  + Tambah Pertanyaan FAQ
                </CButton>
              </div>
            </CCol>
          </CRow>
        )}

        {tab === 'tautan' && (
          <>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Email &amp; Nomor Admin</CFormLabel>
              <CCol sm={5}>
                <CFormInput
                  type="email"
                  placeholder="info@sekolah.sch.id"
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                />
              </CCol>
              <CCol sm={4}>
                <CFormInput
                  placeholder="08xx-xxxx-xxxx"
                  value={draft.nomor_admin}
                  onChange={(e) => setDraft({ ...draft, nomor_admin: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Alamat &amp; Jam Layanan</CFormLabel>
              <CCol sm={5}>
                <CFormInput
                  placeholder="Alamat lengkap sekolah"
                  value={draft.alamat}
                  onChange={(e) => setDraft({ ...draft, alamat: e.target.value })}
                />
              </CCol>
              <CCol sm={4}>
                <CFormInput
                  placeholder="Senin - Jumat, 07.30 - 15.00"
                  value={draft.jam_layanan}
                  onChange={(e) => setDraft({ ...draft, jam_layanan: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Lokasi Google Maps</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  placeholder="https://maps.app.goo.gl/..."
                  value={draft.peta_embed_url ?? ''}
                  onChange={(e) => setDraft({ ...draft, peta_embed_url: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Tampilkan Bilah PPDB</CFormLabel>
              <CCol sm={9} className="pt-1">
                <CFormCheck
                  id="set-tampil-ppdb"
                  label="Tampilkan bilah informasi dan tombol PPDB di halaman publik"
                  checked={draft.tampil_ppdb}
                  onChange={(e) => setDraft({ ...draft, tampil_ppdb: e.target.checked })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Teks Bilah PPDB</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  value={draft.ppdb_teks_bilah}
                  onChange={(e) => setDraft({ ...draft, ppdb_teks_bilah: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">URL PPDB &amp; Lacak</CFormLabel>
              <CCol sm={5}>
                <CFormInput
                  placeholder="https://ppdb.sekolah.sch.id"
                  value={draft.url_ppdb}
                  onChange={(e) => setDraft({ ...draft, url_ppdb: e.target.value })}
                />
              </CCol>
              <CCol sm={4}>
                <CFormInput
                  placeholder="https://ppdb.sekolah.sch.id/lacak"
                  value={draft.url_lacak_ppdb}
                  onChange={(e) => setDraft({ ...draft, url_lacak_ppdb: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">URL Login SIAKAD</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  placeholder="https://siakad.sekolah.sch.id"
                  value={draft.url_siakad}
                  onChange={(e) => setDraft({ ...draft, url_siakad: e.target.value })}
                />
              </CCol>
            </CRow>

            <hr className="my-4" />
            <h6 className="fw-semibold mb-3">Tautan Media Sosial (Footer)</h6>

            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">WhatsApp</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  placeholder="https://wa.me/628... (kosongkan untuk otomatis dari Nomor Admin)"
                  value={draft.sosial_whatsapp ?? ''}
                  onChange={(e) => setDraft({ ...draft, sosial_whatsapp: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Facebook</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  placeholder="https://facebook.com/namahalaman"
                  value={draft.sosial_facebook ?? ''}
                  onChange={(e) => setDraft({ ...draft, sosial_facebook: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">Instagram</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  placeholder="https://instagram.com/namaakun"
                  value={draft.sosial_instagram ?? ''}
                  onChange={(e) => setDraft({ ...draft, sosial_instagram: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">YouTube (Opsional)</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  placeholder="https://youtube.com/@namachannel"
                  value={draft.sosial_youtube ?? ''}
                  onChange={(e) => setDraft({ ...draft, sosial_youtube: e.target.value })}
                />
              </CCol>
            </CRow>
            <CRow className="mb-3">
              <CFormLabel className="col-sm-3 col-form-label">TikTok (Opsional)</CFormLabel>
              <CCol sm={9}>
                <CFormInput
                  placeholder="https://tiktok.com/@namaakun"
                  value={draft.sosial_tiktok ?? ''}
                  onChange={(e) => setDraft({ ...draft, sosial_tiktok: e.target.value })}
                />
              </CCol>
            </CRow>
          </>
        )}

        <div className="d-flex justify-content-end pt-3 border-top">
          <CButton type="submit" color="primary" disabled={simpanMut.isPending}>
            {simpanMut.isPending ? 'Menyimpan…' : 'Simpan Pengaturan'}
          </CButton>
        </div>
      </form>
    </PanelCard>
  );
}
