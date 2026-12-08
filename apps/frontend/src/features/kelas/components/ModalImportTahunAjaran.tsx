import {
  CAlert, CBadge, CButton, CFormCheck, CFormLabel, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner, CTable,
} from '@coreui/react';
import {
  labelSemester, type EntitasImportTa, type HasilImportTahunAjaran,
} from '@siakad/shared-types';
import { useMutation } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ApiError } from '../../../lib/api-client';
import type { Semester, TahunAjaran } from '../../master/tipe';
import { importTahunAjaran } from '../api';

export interface ModalImportTahunAjaranProps {
  visible: boolean;
  taTujuan: TahunAjaran | null;
  semuaTA: TahunAjaran[];
  semuaSemester: Semester[];
  onClose: () => void;
  onSelesai: () => void;
}

const OPSI_ENTITAS: { id: EntitasImportTa; label: string; ket: string; butuh?: EntitasImportTa[] }[] = [
  { id: 'semester', label: 'Semester (Ganjil & Genap)', ket: 'Membuat semester yang belum ada mengikuti rentang TA tujuan' },
  { id: 'kurikulum_berlaku', label: 'Kurikulum Berlaku', ket: 'Pemetaan Kurikulum Merdeka / K13 per tingkat' },
  { id: 'interval_predikat', label: 'Interval Predikat', ket: 'Rentang nilai A/B/C/D (scope yang sudah ada dilewati)' },
  { id: 'bobot_nilai', label: 'Konfigurasi Bobot Nilai & KKM', ket: 'Aturan pembobotan khusus semester asal' },
  { id: 'slot_jam', label: 'Slot Jam Pelajaran', ket: 'Susunan jam bel sekolah per hari' },
  { id: 'rombel', label: 'Rombel', ket: 'Kelas aktif + wali kelas aktif (sekretaris dikosongkan)', butuh: ['kurikulum_berlaku'] },
  { id: 'pengampu', label: 'Pengampu Mapel', ket: 'Guru aktif & mapel aktif per rombel', butuh: ['rombel', 'kurikulum_berlaku'] },
  { id: 'jadwal', label: 'Jadwal Pelajaran', ket: 'Jadwal mingguan berdasarkan rombel, pengampu & slot cocok', butuh: ['slot_jam', 'rombel', 'pengampu', 'kurikulum_berlaku'] },
];

const DEFAULT_ENTITAS: EntitasImportTa[] = ['semester', 'kurikulum_berlaku', 'interval_predikat', 'bobot_nilai', 'slot_jam', 'rombel', 'pengampu', 'jadwal'];

/**
 * Wizard Import Data dari Tahun Ajaran Sebelumnya (FITUR-01 + AUD-06).
 * Mendukung auto-dependency checkbox, pratinjau `dry_run: true`, dan eksekusi idempoten.
 */
export function ModalImportTahunAjaran({
  visible, taTujuan, semuaTA, semuaSemester, onClose, onSelesai,
}: ModalImportTahunAjaranProps) {
  const kandidatAsal = useMemo(
    () => semuaTA.filter((t) => t.id !== taTujuan?.id).sort((a, b) => b.tgl_mulai.localeCompare(a.tgl_mulai)),
    [semuaTA, taTujuan],
  );
  const [idAsal, setIdAsal] = useState('');
  const [idSemAsal, setIdSemAsal] = useState('');
  const [idSemTujuan, setIdSemTujuan] = useState('');
  const [dipilih, setDipilih] = useState<EntitasImportTa[]>(DEFAULT_ENTITAS);
  const [pratinjau, setPratinjau] = useState<HasilImportTahunAjaran | null>(null);
  const [hasilAkhir, setHasilAkhir] = useState<HasilImportTahunAjaran | null>(null);
  const [galat, setGalat] = useState<string | null>(null);

  const taAsalAktif = kandidatAsal.find((t) => t.id === idAsal) ?? kandidatAsal[0] ?? null;
  const semAsalOpsi = useMemo(
    () => (taAsalAktif ? semuaSemester.filter((s) => s.id_tahun_ajaran === taAsalAktif.id).sort((a, b) => a.semester_ke - b.semester_ke) : []),
    [semuaSemester, taAsalAktif],
  );
  const semTujuanOpsi = useMemo(
    () => (taTujuan ? semuaSemester.filter((s) => s.id_tahun_ajaran === taTujuan.id).sort((a, b) => a.semester_ke - b.semester_ke) : []),
    [semuaSemester, taTujuan],
  );

  const semAsalEff = semAsalOpsi.some((s) => s.id === idSemAsal) ? idSemAsal : (semAsalOpsi[0]?.id ?? '');
  const semTujuanEff = semTujuanOpsi.some((s) => s.id === idSemTujuan) ? idSemTujuan : (semTujuanOpsi[0]?.id ?? '');

  const toggleEntitas = (id: EntitasImportTa, checked: boolean) => {
    setPratinjau(null);
    setHasilAkhir(null);
    setGalat(null);
    setDipilih((prev) => {
      const set = new Set(prev);
      if (checked) {
        set.add(id);
        const def = OPSI_ENTITAS.find((o) => o.id === id);
        for (const dep of def?.butuh ?? []) set.add(dep);
      } else {
        set.delete(id);
        for (const o of OPSI_ENTITAS) {
          if (o.butuh?.includes(id)) set.delete(o.id);
        }
      }
      return OPSI_ENTITAS.map((o) => o.id).filter((x) => set.has(x));
    });
  };

  const jalankan = useMutation({
    mutationFn: (dryRun: boolean) => {
      if (!taTujuan || !taAsalAktif) throw new Error('Pilih tahun ajaran asal terlebih dahulu');
      return importTahunAjaran(taTujuan.id, {
        id_tahun_ajaran_asal: taAsalAktif.id,
        id_semester_asal: semAsalEff || undefined,
        id_semester_tujuan: semTujuanEff || undefined,
        entitas: dipilih,
        dry_run: dryRun,
      });
    },
    onSuccess: (res, dryRun) => {
      setGalat(null);
      if (dryRun) {
        setPratinjau(res.data);
      } else {
        setHasilAkhir(res.data);
        setPratinjau(null);
        onSelesai();
      }
    },
    onError: (err) => {
      setGalat(err instanceof ApiError ? err.message : 'Gagal menjalankan import tahun ajaran');
    },
  });

  const tutup = () => {
    if (jalankan.isPending) return;
    setPratinjau(null);
    setHasilAkhir(null);
    setGalat(null);
    onClose();
  };

  const tabelHasil = hasilAkhir ?? pratinjau;

  return (
    <CModal visible={visible && taTujuan !== null} onClose={tutup} size="lg" alignment="center" backdrop="static">
      <CModalHeader>
        <CModalTitle>Import dari Tahun Ajaran Sebelumnya · {taTujuan?.kode}</CModalTitle>
      </CModalHeader>
      <CModalBody>
        {kandidatAsal.length === 0 ? (
          <CAlert color="warning" className="mb-0 small">Belum ada tahun ajaran lain yang dapat dijadikan sumber import.</CAlert>
        ) : (
          <>
            <p className="small text-body-secondary mb-3">
              Salin struktur & konfigurasi akademik secara idempoten ke <strong>{taTujuan?.kode}</strong>. Data yang sudah ada di tahun ajaran tujuan akan dilewati (tidak ditimpa).
            </p>
            {galat && <CAlert color="danger" className="small py-2">{galat}</CAlert>}
            {hasilAkhir && (
              <CAlert color="success" className="small py-2">
                Import selesai: <strong>{hasilAkhir.total_tersalin}</strong> entri tersalin, <strong>{hasilAkhir.total_dilewati}</strong> dilewati.
              </CAlert>
            )}

            <div className="row g-2 mb-3">
              <div className="col-md-4">
                <CFormLabel className="small mb-1">Tahun Ajaran Asal</CFormLabel>
                <CFormSelect
                  size="sm"
                  value={taAsalAktif?.id ?? ''}
                  onChange={(e) => { setIdAsal(e.target.value); setPratinjau(null); setHasilAkhir(null); }}
                  disabled={jalankan.isPending}
                >
                  {kandidatAsal.map((t) => (
                    <option key={t.id} value={t.id}>{t.kode}{t.is_active ? ' (aktif)' : ''}</option>
                  ))}
                </CFormSelect>
              </div>
              <div className="col-md-4">
                <CFormLabel className="small mb-1">Semester Asal</CFormLabel>
                <CFormSelect
                  size="sm"
                  value={semAsalEff}
                  onChange={(e) => { setIdSemAsal(e.target.value); setPratinjau(null); }}
                  disabled={jalankan.isPending || semAsalOpsi.length === 0}
                >
                  {semAsalOpsi.length === 0 ? <option value="">Belum ada semester</option> : semAsalOpsi.map((s) => (
                    <option key={s.id} value={s.id}>{labelSemester(s)}</option>
                  ))}
                </CFormSelect>
              </div>
              <div className="col-md-4">
                <CFormLabel className="small mb-1">Semester Tujuan</CFormLabel>
                <CFormSelect
                  size="sm"
                  value={semTujuanEff}
                  onChange={(e) => { setIdSemTujuan(e.target.value); setPratinjau(null); }}
                  disabled={jalankan.isPending || semTujuanOpsi.length === 0}
                >
                  {semTujuanOpsi.length === 0 ? <option value="">Otomatis dari import semester</option> : semTujuanOpsi.map((s) => (
                    <option key={s.id} value={s.id}>{labelSemester(s)}</option>
                  ))}
                </CFormSelect>
              </div>
            </div>

            <div className="mb-3">
              <div className="small fw-semibold mb-2">Data yang disalin (ketergantungan otomatis dipilih):</div>
              <div className="row g-2">
                {OPSI_ENTITAS.map((o) => (
                  <div key={o.id} className="col-md-6">
                    <div className="border rounded p-2 h-100">
                      <CFormCheck
                        id={`imp-${o.id}`}
                        checked={dipilih.includes(o.id)}
                        disabled={jalankan.isPending}
                        onChange={(e) => toggleEntitas(o.id, e.target.checked)}
                        label={<span className="fw-medium small">{o.label}</span>}
                      />
                      <div className="small text-body-secondary ps-4">{o.ket}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {tabelHasil && (
              <div className="mt-3">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="small fw-semibold">
                    {tabelHasil.dry_run ? 'Pratinjau Dampak (belum disimpan)' : 'Ringkasan Hasil Import'}
                  </span>
                  <CBadge color={tabelHasil.dry_run ? 'info' : 'success'}>
                    {tabelHasil.total_tersalin} tersalin · {tabelHasil.total_dilewati} dilewati
                  </CBadge>
                </div>
                <CTable small bordered className="mb-0 small">
                  <thead>
                    <tr>
                      <th>Entitas</th>
                      <th className="text-end" style={{ width: 90 }}>Tersalin</th>
                      <th className="text-end" style={{ width: 90 }}>Dilewati</th>
                      <th>Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tabelHasil.ringkasan.map((r) => (
                      <tr key={r.entitas}>
                        <td>{r.label}</td>
                        <td className="text-end fw-semibold text-success">{r.tersalin}</td>
                        <td className="text-end text-body-secondary">{r.dilewati}</td>
                        <td className="text-body-secondary">{r.catatan ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </CTable>
              </div>
            )}
          </>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" disabled={jalankan.isPending} onClick={tutup}>
          {hasilAkhir ? 'Tutup' : 'Batal'}
        </CButton>
        {kandidatAsal.length > 0 && (
          <>
            <CButton
              color="info"
              variant="outline"
              disabled={jalankan.isPending || dipilih.length === 0}
              title={dipilih.length === 0 ? 'Pilih minimal 1 entitas' : undefined}
              onClick={() => jalankan.mutate(true)}
            >
              {jalankan.isPending && jalankan.variables === true ? <CSpinner size="sm" /> : 'Pratinjau'}
            </CButton>
            <CButton
              color="primary"
              disabled={jalankan.isPending || dipilih.length === 0}
              title={dipilih.length === 0 ? 'Pilih minimal 1 entitas' : undefined}
              onClick={() => jalankan.mutate(false)}
            >
              {jalankan.isPending && jalankan.variables === false ? 'Mengimpor…' : 'Jalankan Import'}
            </CButton>
          </>
        )}
      </CModalFooter>
    </CModal>
  );
}
