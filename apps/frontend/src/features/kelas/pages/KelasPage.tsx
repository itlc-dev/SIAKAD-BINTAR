import { CBadge, CButton } from '@coreui/react';
import { adalahSmk, TINGKAT_JENJANG } from '@siakad/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { host } from '../../../app/host';
import type { FieldDef, NilaiForm } from '../../../components/ui/FormBuilder';
import { ambilSemua } from '../../master/semua';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import type { Kelas, Ruangan } from '../../master/tipe';
import { angkaNullable, angkaOpsional, keIsian, teks, teksNullable, teksOpsional } from '../../master/util';
import { daftarTemplateKelas } from '../api';
import { pilihanNamaKelas, placeholderNamaKelas } from '../template-kelas';
import { TemplateKelasModal } from '../TemplateKelasModal';

const FASE_LIST = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

function faseUntukTingkat(tingkat: string): string {
  const t = Number(tingkat);
  if (!Number.isInteger(t)) return '';
  if (t <= 2) return 'A';
  if (t <= 4) return 'B';
  if (t <= 6) return 'C';
  if (t <= 9) return 'D';
  if (t === 10) return 'E';
  return t <= 12 ? 'F' : '';
}

/** ADM-11. Kontrak nyata (PR #123): `tingkat` dan `program_keahlian` tidak bisa diubah setelah dibuat, ruangan dipilih lewat `id_ruangan`. */
export function KelasPage() {
  const jenjang = host.jenjang;
  const adaProgram = adalahSmk(jenjang);
  const tingkatSah = jenjang ? TINGKAT_JENJANG[jenjang] : [];
  const [modalTemplate, setModalTemplate] = useState(false);

  // Ruangan dari tabel `ruangan` (PR #114, GET /inventaris/ruangan). Kegagalan memuat tidak memblokir form: pilihan kosong.
  const ruangan = useQuery({
    queryKey: [jenjang ?? 'YAYASAN', 'ruangan', 'pilihan'],
    queryFn: () => ambilSemua<Ruangan>('/inventaris/ruangan'),
  });
  const daftarRuangan = ruangan.data?.data;

  // Template akhiran/paralel nama kelas per jenjang (GET /kelas/template).
  const templateQ = useQuery({
    queryKey: [jenjang ?? 'YAYASAN', 'template-kelas'],
    queryFn: () => daftarTemplateKelas(),
  });
  const daftarTemplate = templateQ.data?.data;

  const konfig = useMemo<MasterConfig<Kelas>>(() => {
    const namaRuangan = new Map((daftarRuangan ?? []).map((r) => [r.id, r.nama_ruangan]));
    const templates = daftarTemplate ?? [];
    const jumlahAktif = templates.filter((t) => t.is_active).length;
    return {
      judul: 'Data Kelas',
      item: 'Kelas',
      kunci: 'kelas',
      path: '/kelas',
      paramCari: 'q',
      catatanForm: jumlahAktif === 0 ? 'Belum ada template kelas aktif. Klik tombol "Template Kelas" di halaman Kelas terlebih dahulu.' : undefined,
      aksiHeader: (
        <CButton size="sm" color="secondary" variant="outline" onClick={() => setModalTemplate(true)}>
          Template Kelas
        </CButton>
      ),
      filter: { param: 'tingkat', label: 'Tingkat:', pilihan: tingkatSah.map((t) => ({ nilai: t, label: t })) },
      kolom: [
        { judul: 'Nama Kelas', sel: (k) => k.nama_kelas },
        { judul: 'Tingkat', rata: 'tengah', sel: (k) => k.tingkat },
        { judul: 'Fase', rata: 'tengah', sel: (k) => k.fase ?? '-' },
        ...(adaProgram ? [{ judul: 'Peminatan', rata: 'tengah' as const, sel: (k: Kelas) => k.program_keahlian ?? '-' }] : []),
        { judul: 'Ruangan', sel: (k) => (k.id_ruangan ? (namaRuangan.get(k.id_ruangan) ?? '-') : '-') },
        { judul: 'Kapasitas', rata: 'kanan', sel: (k) => k.kapasitas ?? '-' },
        { judul: 'Aktif', rata: 'tengah', sel: (k) => <CBadge color={k.is_active ? 'success' : 'secondary'}>{k.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
      ],
      fields: (nilai, mode): FieldDef[] => {
        const tingkat = teks(nilai.tingkat);
        const program = teks(nilai.program_keahlian);
        const opsiNama = pilihanNamaKelas({
          tingkat,
          programKeahlian: program,
          adaProgram,
          templates,
          nilaiSaatIni: mode === 'ubah' ? teks(nilai.nama_kelas) : undefined,
        });
        return [
          { nama: 'tingkat', label: 'Tingkat', tipe: 'select', wajib: true, dikunci: mode === 'ubah', pilihan: tingkatSah.map((t) => ({ nilai: t, label: t })) },
          // Fase otomatis dari tingkat (terkunci): server yang menentukan, klien tidak mengirimnya.
          { nama: 'fase', label: 'Fase (otomatis)', tipe: 'select', dikunci: true, pilihan: FASE_LIST.map((f) => ({ nilai: f, label: f })) },
          ...(adaProgram
            ? [{ nama: 'program_keahlian', label: 'Peminatan (kompetensi keahlian, mis. TKR)', wajib: true, dikunci: mode === 'ubah', maxLength: 20 }]
            : []),
          {
            nama: 'nama_kelas',
            label: 'Nama Kelas',
            tipe: 'select',
            wajib: true,
            pilihan: opsiNama,
            kosong: placeholderNamaKelas(tingkat, program, adaProgram, jumlahAktif),
            dikunci: opsiNama.length === 0,
          },
          { nama: 'id_ruangan', label: 'Ruangan', tipe: 'select', pilihan: (daftarRuangan ?? []).map((r) => ({ nilai: r.id, label: `${r.kode_ruangan} · ${r.nama_ruangan}` })) },
          { nama: 'kapasitas', label: 'Kapasitas', tipe: 'number', wajib: true, min: 1, max: 100 },
          ...(mode === 'ubah' ? [{ nama: 'is_active', label: 'Aktif', tipe: 'switch' as const }] : []),
        ];
      },
      awal: { nama_kelas: '', tingkat: '', fase: '', program_keahlian: '', id_ruangan: '', kapasitas: '', is_active: true },
      // Fase otomatis dari tingkat; ubah tingkat/peminatan mengosongkan nama_kelas agar tidak mengirim kombinasi lama.
      efek: (nama, nilai): NilaiForm => {
        if (nama === 'tingkat' && typeof nilai === 'string') return { fase: faseUntukTingkat(nilai), nama_kelas: '' };
        if (nama === 'program_keahlian') return { nama_kelas: '' };
        return {};
      },
      keBody: (n, mode) =>
        mode === 'tambah'
          ? {
              nama_kelas: teks(n.nama_kelas),
              tingkat: teks(n.tingkat),
              program_keahlian: adaProgram ? teks(n.program_keahlian).toUpperCase() : undefined, // jenjang lain: tidak dikirim, server menyimpan NULL
              kapasitas: angkaOpsional(n.kapasitas),
              id_ruangan: teksOpsional(n.id_ruangan),
            }
          : {
              // Mode ubah: kolom opsional yang dikosongkan dikirim null supaya benar-benar terhapus (BUG-036).
              nama_kelas: teks(n.nama_kelas),
              kapasitas: angkaNullable(n.kapasitas),
              id_ruangan: teksNullable(n.id_ruangan),
              is_active: n.is_active === true,
            },
      dariBaris: (k) => ({
        nama_kelas: k.nama_kelas, tingkat: k.tingkat, fase: keIsian(k.fase), program_keahlian: keIsian(k.program_keahlian),
        id_ruangan: keIsian(k.id_ruangan), kapasitas: keIsian(k.kapasitas), is_active: k.is_active,
      }),
      hapus: { pesan: (k) => `Kelas ${k.nama_kelas} tidak akan tampil lagi. Kelas yang sudah punya rombel sebaiknya dinonaktifkan, bukan dihapus.` },
      roleUbah: ['ADMIN_JENJANG'],
    };
  }, [adaProgram, daftarRuangan, daftarTemplate, tingkatSah]);

  return (
    <>
      <h4 className="mb-3">Kelas</h4>
      <MasterCrud config={konfig} />
      <TemplateKelasModal
        visible={modalTemplate}
        onClose={() => setModalTemplate(false)}
        adaProgram={adaProgram}
        contohTingkat={tingkatSah[0] ?? '7'}
      />
    </>
  );
}
