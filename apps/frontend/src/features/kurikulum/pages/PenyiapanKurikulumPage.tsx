import { CBadge, CButton, CFormSelect } from '@coreui/react';
import { adalahSmk, TINGKAT_JENJANG, type KurikulumBerlaku, type PilihanKurikulum } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { host } from '../../../app/host';
import type { FieldDef } from '../../../components/ui/FormBuilder';
import { useDialog } from '../../../components/ui/Dialogs';
import { ApiError } from '../../../lib/api-client';
import { daftarTahunAjaran } from '../../kelas/api';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import { keIsian, teks, teksOpsional } from '../../master/util';
import { buatKurikulumBerlaku, daftarKurikulumBerlaku, pilihanKurikulum } from '../api';

const KUNCI = 'kurikulum-berlaku';

/**
 * ADM-45 Kurikulum Berlaku (BUG-106). Kurikulum default rombel baru per tahun ajaran, tingkat, dan peminatan (SMK). Tanpa baris di sini,
 * rombel di tahun ajaran baru ditolak "Kurikulum untuk tingkat N pada tahun ajaran ini belum diatur". Kontrak hanya GET, POST, dan PATCH
 * (kurikulum saja yang bisa diganti), jadi tidak ada Hapus. Rombel yang sudah ada tidak berubah. "Salin" menyalin seluruh baris tahun ajaran
 * sumber lewat POST biasa; yang sudah ada dilewati.
 */
export function PenyiapanKurikulumPage() {
  const jenjang = host.jenjang;
  const adaProgram = adalahSmk(jenjang);
  const tingkatSah = jenjang ? TINGKAT_JENJANG[jenjang] : [];
  const kunci = jenjang ?? 'YAYASAN';
  const dialog = useDialog();
  const qc = useQueryClient();
  const [pilih, setPilih] = useState('');
  const [sumber, setSumber] = useState('');

  // GET /tahun-ajaran hanya untuk Admin Jenjang, jadi halaman ini juga hanya untuk Admin Jenjang.
  const ta = useQuery({ queryKey: [kunci, 'tahun-ajaran'], queryFn: daftarTahunAjaran });
  const daftarTa = useMemo(() => [...(ta.data?.data ?? [])].sort((a, b) => (a.tgl_mulai < b.tgl_mulai ? 1 : -1)), [ta.data]);
  const idTa = pilih || daftarTa.find((t) => t.is_active)?.id || daftarTa[0]?.id || '';
  const lain = daftarTa.filter((t) => t.id !== idTa);
  const idSumber = lain.some((t) => t.id === sumber) ? sumber : (lain[0]?.id ?? '');

  const kurikulum = useQuery({ queryKey: [kunci, KUNCI, 'pilihan'], queryFn: pilihanKurikulum });
  const daftarKurikulum: PilihanKurikulum[] = kurikulum.data?.data ?? [];

  const salin = useMutation({
    mutationFn: async () => {
      const asal = (await daftarKurikulumBerlaku(idSumber)).data;
      if (asal.length === 0) throw new ApiError(422, 'Tahun ajaran sumber belum punya kurikulum berlaku', null, null);
      let baru = 0;
      let dilewati = 0;
      for (const b of asal) {
        try {
          await buatKurikulumBerlaku({
            id_tahun_ajaran: idTa, tingkat: b.tingkat, id_kurikulum: b.id_kurikulum, ...(b.program_keahlian ? { program_keahlian: b.program_keahlian } : {}),
          });
          baru += 1;
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) dilewati += 1;
          else throw e;
        }
      }
      return { baru, dilewati };
    },
    onSuccess: async ({ baru, dilewati }) => {
      await qc.invalidateQueries({ queryKey: [kunci, KUNCI] });
      dialog.sukses(dilewati ? `${baru} ditambahkan, ${dilewati} sudah ada` : `${baru} kurikulum berlaku disalin`);
    },
    onError: async (err) => {
      await qc.invalidateQueries({ queryKey: [kunci, KUNCI] });
      dialog.gagal(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');
    },
  });

  const konfig = useMemo<MasterConfig<KurikulumBerlaku>>(() => ({
    judul: 'Kurikulum per Tingkat',
    item: 'Kurikulum Berlaku',
    kunci: KUNCI,
    path: '/kurikulum/berlaku',
    paramTetap: { id_tahun_ajaran: idTa || undefined },
    tanpaCari: true,
    kolom: [
      { judul: 'Tingkat', rata: 'tengah', sel: (b) => b.tingkat },
      ...(adaProgram ? [{ judul: 'Peminatan', rata: 'tengah' as const, sel: (b: KurikulumBerlaku) => b.program_keahlian ?? 'Semua' }] : []),
      { judul: 'Kurikulum', sel: (b) => (b.nama_kurikulum ? `${b.nama_kurikulum} (${b.kode_kurikulum ?? '-'})` : '-') },
      {
        judul: 'Rombel Terkait',
        rata: 'tengah',
        sel: (b) => {
          if (b.rombel_total === undefined) return '-';
          if (b.rombel_total === 0) return <CBadge color="secondary">Belum ada rombel</CBadge>;
          const cocok = b.rombel_cocok ?? 0;
          return cocok === b.rombel_total
            ? <CBadge color="success">{cocok}/{b.rombel_total} sinkron</CBadge>
            : <CBadge color="warning">{cocok}/{b.rombel_total} sinkron</CBadge>;
        },
      },
    ],
    fields: (_nilai, mode): FieldDef[] => [
      { nama: 'tingkat', label: 'Tingkat', tipe: 'select', wajib: true, dikunci: mode === 'ubah', pilihan: tingkatSah.map((t) => ({ nilai: t, label: t })) },
      ...(adaProgram
        ? [{ nama: 'program_keahlian', label: 'Peminatan (kosong = semua peminatan)', maxLength: 20, dikunci: mode === 'ubah' }]
        : []),
      { nama: 'id_kurikulum', label: 'Kurikulum', tipe: 'select', wajib: true, pilihan: daftarKurikulum.map((k) => ({ nilai: k.id, label: `${k.nama} (${k.kode})` })) },
      { nama: 'terapkan_ke_rombel', label: 'Terapkan ke rombel yang ada', tipe: 'switch' },
    ],
    awal: { tingkat: '', program_keahlian: '', id_kurikulum: '', terapkan_ke_rombel: true },
    periksa: () => (idTa ? [] : [{ field: 'tingkat', message: 'Pilih tahun ajaran dulu' }]),
    keBody: (n, mode) => (mode === 'ubah'
      ? { id_kurikulum: teks(n.id_kurikulum), terapkan_ke_rombel: n.terapkan_ke_rombel === true }
      : {
          id_tahun_ajaran: idTa, tingkat: teks(n.tingkat), id_kurikulum: teks(n.id_kurikulum),
          program_keahlian: adaProgram ? (teksOpsional(n.program_keahlian) ?? undefined)?.toUpperCase() : undefined,
          terapkan_ke_rombel: n.terapkan_ke_rombel === true,
        }),
    dariBaris: (b) => ({ tingkat: b.tingkat, program_keahlian: keIsian(b.program_keahlian), id_kurikulum: b.id_kurikulum, terapkan_ke_rombel: true }),
    roleUbah: ['ADMIN_JENJANG', 'WAKIL_KEPALA_SEKOLAH'],
    catatanForm: 'Aktifkan "Terapkan ke rombel yang ada" agar rombel aktif/mendatang pada tingkat ini langsung ikut diperbarui. Rombel yang sudah memiliki rapor terkunci atau rapor kurikulum berbeda akan dilewati secara aman.',
    onSukses: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: [kunci, 'rombel'] }),
        qc.invalidateQueries({ queryKey: [kunci, 'pengampu'] }),
        qc.invalidateQueries({ queryKey: [kunci, 'penilaian'] }),
        qc.invalidateQueries({ queryKey: [kunci, 'rapor'] }),
      ]);
    },
  }), [idTa, adaProgram, tingkatSah, daftarKurikulum, qc, kunci]);

  return (
    <>
      <h4 className="mb-3">Kurikulum Berlaku</h4>
      <div className="d-flex flex-wrap align-items-center gap-3 mb-3">
        <label className="d-flex align-items-center gap-2">
          Tahun ajaran:
          <CFormSelect size="sm" value={idTa} onChange={(e) => setPilih(e.target.value)} style={{ width: 'auto' }}>
            {daftarTa.map((t) => (
              <option key={t.id} value={t.id}>{t.kode}{t.is_active ? ' (aktif)' : ''}</option>
            ))}
          </CFormSelect>
        </label>
        {lain.length > 0 && (
          <span className="d-flex align-items-center gap-2">
            Salin dari:
            <CFormSelect size="sm" value={idSumber} onChange={(e) => setSumber(e.target.value)} style={{ width: 'auto' }}>
              {lain.map((t) => (
                <option key={t.id} value={t.id}>{t.kode}</option>
              ))}
            </CFormSelect>
            <CButton size="sm" color="primary" variant="outline" disabled={salin.isPending || !idTa || !idSumber} onClick={() => salin.mutate()}>
              Salin ke tahun ajaran ini
            </CButton>
          </span>
        )}
      </div>
      {ta.isError ? <p className="text-danger">Daftar tahun ajaran tidak dapat dimuat.</p> : <MasterCrud config={konfig} />}
    </>
  );
}
