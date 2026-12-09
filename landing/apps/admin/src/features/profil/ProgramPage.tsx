import {
  CBadge,
  CButton,
  CCard,
  CCardBody,
  CCardHeader,
  CCol,
  CFormInput,
  CFormLabel,
  CFormTextarea,
  CRow,
} from '@coreui/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ItemGaleri, ItemPeminatan, ProgramJenjang, UpdateProgramRequest } from '@bintar-cms/types';
import { useEffect, useState, type FormEvent } from 'react';
import { useDialog } from '../../components/ui/Dialogs';
import { FileUploader } from '../../components/ui/FileUploader';
import { PanelCard } from '../../components/ui/PanelCard';
import { formatUkuran, resolveMediaUrl } from '../../lib/access';
import { ambil, ApiError, ubah } from '../../lib/api-client';
import { useSesi } from '../auth/sesi';

export function ProgramPage() {
  const { user } = useSesi();
  const qc = useQueryClient();
  const dialog = useDialog();

  const { data: listProgram } = useQuery({
    queryKey: ['cms', 'program'],
    queryFn: () => ambil<ProgramJenjang[]>('/program').then((r) => r.data),
  });

  const [selectedSlug, setSelectedSlug] = useState<string>('');
  const [draft, setDraft] = useState<ProgramJenjang | null>(null);

  useEffect(() => {
    if (!listProgram?.length) return;
    if (!selectedSlug) {
      const def =
        user?.role === 'OPERATOR_JENJANG' && user.jenjang_slug
          ? user.jenjang_slug
          : listProgram[0].slug;
      setSelectedSlug(def);
    }
  }, [listProgram, selectedSlug, user]);

  useEffect(() => {
    const found = listProgram?.find((p) => p.slug === selectedSlug) ?? null;
    setDraft(found ? structuredClone(found) : null);
  }, [listProgram, selectedSlug]);

  const simpanMut = useMutation({
    mutationFn: (d: ProgramJenjang) => {
      const body: UpdateProgramRequest = {
        nama: d.nama,
        judul: d.judul,
        ringkas: d.ringkas,
        hero_foto_url: d.hero_foto_url?.trim() || null,
        tujuan: d.tujuan,
        butir_tujuan: d.butir_tujuan.filter((x) => x.trim()),
        peminatan: d.peminatan.filter((x) => x.nama.trim()),
        galeri: d.galeri.filter((x) => x.url.trim()),
        brosur_url: d.brosur_url?.trim() || null,
        brosur_nama: d.brosur_nama?.trim() || null,
        brosur_ukuran: d.brosur_ukuran?.trim() || null,
        operator_nama: d.operator_nama,
        operator_wa: d.operator_wa,
        operator_email: d.operator_email,
      };
      return ubah<ProgramJenjang>(`/program/${d.slug}`, body);
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['cms'] });
      dialog.sukses(res.message);
    },
    onError: (err) => dialog.gagal(err instanceof ApiError ? err.message : 'Gagal menyimpan program'),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (draft) simpanMut.mutate(draft);
  }

  const bolehEdit = Boolean(draft?.boleh_ubah);

  return (
    <CRow className="g-4">
      <CCol lg={3}>
        <CCard>
          <CCardHeader>
            <strong>Unit Jenjang</strong>
          </CCardHeader>
          <CCardBody className="p-2 d-grid gap-1">
            {listProgram?.map((p) => (
              <button
                key={p.slug}
                type="button"
                className={`btn text-start d-flex justify-content-between align-items-center ${
                  p.slug === selectedSlug ? 'btn-primary' : 'btn-light'
                }`}
                onClick={() => setSelectedSlug(p.slug)}
              >
                <span>
                  <strong>{p.kode}</strong>
                  <small className="d-block opacity-75">{p.nama}</small>
                </span>
                {!p.boleh_ubah && <CBadge color="secondary">Baca</CBadge>}
              </button>
            ))}
          </CCardBody>
        </CCard>
      </CCol>

      <CCol lg={9}>
        {draft && (
          <PanelCard
            judul={`Editor Program: ${draft.kode}`}
            aksi={!bolehEdit ? <CBadge color="secondary">Mode Baca Saja</CBadge> : undefined}
          >
            <form onSubmit={submit}>
              <fieldset disabled={!bolehEdit}>
                <CRow className="mb-3">
                  <CFormLabel className="col-sm-3 col-form-label">Judul Halaman</CFormLabel>
                  <CCol sm={9}>
                    <CFormInput
                      required
                      value={draft.judul}
                      onChange={(e) => setDraft({ ...draft, judul: e.target.value })}
                    />
                  </CCol>
                </CRow>

                <CRow className="mb-3">
                  <CFormLabel className="col-sm-3 col-form-label">Kalimat Ringkas</CFormLabel>
                  <CCol sm={9}>
                    <CFormTextarea
                      rows={2}
                      required
                      value={draft.ringkas}
                      onChange={(e) => setDraft({ ...draft, ringkas: e.target.value })}
                    />
                  </CCol>
                </CRow>

                <CRow className="mb-3">
                  <CFormLabel className="col-sm-3 col-form-label">Foto Header (Kanan)</CFormLabel>
                  <CCol sm={9}>
                    <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                      <CFormInput
                        placeholder="Kosongkan untuk latar dekoratif bawaan, atau unggah gambar"
                        value={draft.hero_foto_url ?? ''}
                        style={{ flex: 1 }}
                        onChange={(e) =>
                          setDraft({ ...draft, hero_foto_url: e.target.value.trim() ? e.target.value : null })
                        }
                      />
                      {bolehEdit && (
                        <FileUploader
                          terima="GAMBAR"
                          label={draft.hero_foto_url ? 'Ganti Foto' : 'Unggah Foto'}
                          onSelesai={(m) => setDraft({ ...draft, hero_foto_url: m.url_publik })}
                        />
                      )}
                      {bolehEdit && draft.hero_foto_url && (
                        <CButton
                          type="button"
                          size="sm"
                          color="danger"
                          variant="outline"
                          onClick={() => setDraft({ ...draft, hero_foto_url: null })}
                        >
                          Hapus Foto
                        </CButton>
                      )}
                    </div>
                    {draft.hero_foto_url ? (
                      <img
                        src={resolveMediaUrl(draft.hero_foto_url)}
                        alt={`Foto header ${draft.kode}`}
                        className="cms-thumb"
                        style={{ maxWidth: 280, maxHeight: 160, objectFit: 'cover', objectPosition: 'center 35%' }}
                      />
                    ) : (
                      <small className="text-body-secondary d-block">
                        Belum ada foto. Sisi kanan header halaman program akan menampilkan latar dekoratif warna jenjang.
                      </small>
                    )}
                  </CCol>
                </CRow>

                <CRow className="mb-3">
                  <CFormLabel className="col-sm-3 col-form-label">Tujuan Jenjang</CFormLabel>
                  <CCol sm={9}>
                    <CFormTextarea
                      rows={3}
                      required
                      value={draft.tujuan}
                      onChange={(e) => setDraft({ ...draft, tujuan: e.target.value })}
                    />
                  </CCol>
                </CRow>

                <CRow className="mb-3">
                  <CFormLabel className="col-sm-3 col-form-label">Butir Tujuan</CFormLabel>
                  <CCol sm={9} className="d-grid gap-2">
                    {draft.butir_tujuan.map((butir, i) => (
                      <div key={i} className="d-flex gap-2">
                        <CFormInput
                          value={butir}
                          onChange={(e) => {
                            const next = [...draft.butir_tujuan];
                            next[i] = e.target.value;
                            setDraft({ ...draft, butir_tujuan: next });
                          }}
                        />
                        {bolehEdit && (
                          <CButton
                            type="button"
                            color="danger"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                butir_tujuan: draft.butir_tujuan.filter((_, idx) => idx !== i),
                              })
                            }
                          >
                            Hapus
                          </CButton>
                        )}
                      </div>
                    ))}
                    {bolehEdit && (
                      <div>
                        <CButton
                          type="button"
                          size="sm"
                          color="secondary"
                          variant="outline"
                          onClick={() => setDraft({ ...draft, butir_tujuan: [...draft.butir_tujuan, ''] })}
                        >
                          + Tambah Butir
                        </CButton>
                      </div>
                    )}
                  </CCol>
                </CRow>

                {['sma', 'smk-tr', 'smk-bm'].includes(draft.slug) && (
                  <CRow className="mb-3">
                    <CFormLabel className="col-sm-3 col-form-label">
                      {draft.slug === 'sma' ? 'Peminatan' : 'Kompetensi Keahlian'}
                    </CFormLabel>
                    <CCol sm={9} className="d-grid gap-2">
                      {draft.peminatan.map((item: ItemPeminatan, i: number) => (
                        <div key={i} className="d-flex flex-wrap gap-2">
                          <CFormInput
                            placeholder="Nama peminatan/kompetensi"
                            value={item.nama}
                            style={{ flex: '1 1 180px' }}
                            onChange={(e) => {
                              const next = [...draft.peminatan];
                              next[i] = { ...next[i], nama: e.target.value };
                              setDraft({ ...draft, peminatan: next });
                            }}
                          />
                          <CFormInput
                            placeholder="Keterangan singkat (opsional)"
                            value={item.keterangan}
                            style={{ flex: '2 1 240px' }}
                            onChange={(e) => {
                              const next = [...draft.peminatan];
                              next[i] = { ...next[i], keterangan: e.target.value };
                              setDraft({ ...draft, peminatan: next });
                            }}
                          />
                          {bolehEdit && (
                            <CButton
                              type="button"
                              size="sm"
                              color="danger"
                              variant="outline"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  peminatan: draft.peminatan.filter((_, idx) => idx !== i),
                                })
                              }
                            >
                              Hapus
                            </CButton>
                          )}
                        </div>
                      ))}
                      {bolehEdit && (
                        <div>
                          <CButton
                            type="button"
                            size="sm"
                            color="secondary"
                            variant="outline"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                peminatan: [...draft.peminatan, { nama: '', keterangan: '' }],
                              })
                            }
                          >
                            + Tambah Item
                          </CButton>
                        </div>
                      )}
                    </CCol>
                  </CRow>
                )}

                <CRow className="mb-3">
                  <CFormLabel className="col-sm-3 col-form-label">Galeri Foto Kegiatan</CFormLabel>
                  <CCol sm={9} className="d-grid gap-2">
                    {draft.galeri.map((g: ItemGaleri, i: number) => (
                      <div key={i} className="d-flex flex-wrap gap-2 align-items-center border p-2 rounded">
                        <img
                          src={resolveMediaUrl(g.url)}
                          alt={g.keterangan}
                          style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 4 }}
                        />
                        <CFormInput
                          value={g.keterangan}
                          placeholder="Keterangan foto"
                          style={{ flex: 1 }}
                          onChange={(e) => {
                            const next = [...draft.galeri];
                            next[i] = { ...next[i], keterangan: e.target.value };
                            setDraft({ ...draft, galeri: next });
                          }}
                        />
                        {bolehEdit && (
                          <CButton
                            type="button"
                            size="sm"
                            color="danger"
                            variant="outline"
                            onClick={() =>
                              setDraft({ ...draft, galeri: draft.galeri.filter((_, idx) => idx !== i) })
                            }
                          >
                            Hapus
                          </CButton>
                        )}
                      </div>
                    ))}
                    {bolehEdit && (
                      <div>
                        <FileUploader
                          terima="GAMBAR"
                          label="+ Unggah Foto Kegiatan"
                          onSelesai={(m) =>
                            setDraft({
                              ...draft,
                              galeri: [...draft.galeri, { url: m.url_publik, keterangan: m.nama_asli }],
                            })
                          }
                        />
                      </div>
                    )}
                  </CCol>
                </CRow>

                <CRow className="mb-3">
                  <CFormLabel className="col-sm-3 col-form-label">Brosur PDF</CFormLabel>
                  <CCol sm={9}>
                    <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                      <CFormInput
                        placeholder="URL Brosur (/uploads/...)"
                        value={draft.brosur_url ?? ''}
                        style={{ flex: 1 }}
                        onChange={(e) => setDraft({ ...draft, brosur_url: e.target.value })}
                      />
                      {bolehEdit && (
                        <FileUploader
                          terima="PDF"
                          label="Unggah PDF Brosur"
                          onSelesai={(m) =>
                            setDraft({
                              ...draft,
                              brosur_url: m.url_publik,
                              brosur_nama: m.nama_asli,
                              brosur_ukuran: formatUkuran(m.ukuran_byte),
                            })
                          }
                        />
                      )}
                    </div>
                    <div className="d-flex gap-2">
                      <CFormInput
                        placeholder="Nama berkas brosur"
                        value={draft.brosur_nama ?? ''}
                        onChange={(e) => setDraft({ ...draft, brosur_nama: e.target.value })}
                      />
                      <CFormInput
                        placeholder="Ukuran (mis. 2,4 MB)"
                        value={draft.brosur_ukuran ?? ''}
                        style={{ maxWidth: 160 }}
                        onChange={(e) => setDraft({ ...draft, brosur_ukuran: e.target.value })}
                      />
                    </div>
                  </CCol>
                </CRow>

                <CRow className="mb-3">
                  <CFormLabel className="col-sm-3 col-form-label">Kontak Operator</CFormLabel>
                  <CCol sm={9} className="d-grid gap-2">
                    <CFormInput
                      placeholder="Nama operator"
                      value={draft.operator_nama}
                      onChange={(e) => setDraft({ ...draft, operator_nama: e.target.value })}
                    />
                    <CRow className="g-2">
                      <CCol sm={6}>
                        <CFormInput
                          placeholder="Nomor WhatsApp"
                          value={draft.operator_wa}
                          onChange={(e) => setDraft({ ...draft, operator_wa: e.target.value })}
                        />
                      </CCol>
                      <CCol sm={6}>
                        <CFormInput
                          type="email"
                          placeholder="Email operator"
                          value={draft.operator_email}
                          onChange={(e) => setDraft({ ...draft, operator_email: e.target.value })}
                        />
                      </CCol>
                    </CRow>
                  </CCol>
                </CRow>

                {bolehEdit && (
                  <div className="d-flex justify-content-end">
                    <CButton type="submit" color="primary" disabled={simpanMut.isPending}>
                      {simpanMut.isPending ? 'Menyimpan…' : 'Simpan Perubahan Program'}
                    </CButton>
                  </div>
                )}
              </fieldset>
            </form>
          </PanelCard>
        )}
      </CCol>
    </CRow>
  );
}
