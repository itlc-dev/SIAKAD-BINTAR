import { CAlert, CBadge, CButton, CFormSelect, CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner } from '@coreui/react';
import { JENJANG_LIST, ROLE_LIST, type Jenjang, type Role } from '@siakad/shared-types';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { hasRole } from '../../../lib/access';
import { ApiError, http, kirim } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { NAMA_ROLE, NAMA_UNIT } from '../../../lib/enums';
import { useSesi } from '../../auth/sesi';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import type { UserBaris } from '../../master/tipe';
import { keIsian, teks, teksOpsional } from '../../master/util';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const labelRole = (r: { role: string; jenjang: string | null }) =>
  `${NAMA_ROLE[r.role as Role] ?? r.role} · ${r.jenjang ? NAMA_UNIT[r.jenjang] ?? r.jenjang : 'Semua'}`;

/** ADM-04. AJ: tambah, ubah, nonaktifkan, generate massal. SA: ditambah kelola role. Username dan password awal belum dikontrakkan (GAP-02). */
export function UserPage() {
  const me = useSesi((s) => s.me);
  const [roleUser, setRoleUser] = useState<UserBaris | null>(null);
  const [massal, setMassal] = useState(false);
  const bolehRole = me !== null && hasRole(me, ['SUPER_ADMIN'], null);
  const bolehMassal = host.jenjang !== null; // butuh X-Jenjang: hanya di subdomain jenjang

  const konfig: MasterConfig<UserBaris> = {
    judul: 'Data User',
    item: 'User',
    kunci: 'users',
    path: '/users',
    // Backend GET /users hanya menerima jenjang, role, page, dan limit; parameter lain ditolak 400, jadi tidak ada kotak cari.
    tanpaCari: true,
    // Jenjang: hanya SA yang bisa memilih; AJ terkunci ke jenjangnya (X-Jenjang dari host). Filter jenjang dikirim ke server.
    filter: [
      ...(bolehRole ? [{ param: 'jenjang', label: 'Jenjang:', pilihan: JENJANG_LIST.map((j) => ({ nilai: j, label: NAMA_UNIT[j] ?? j })) }] : []),
      { param: 'role', label: 'Role:', pilihan: ROLE_LIST.map((r) => ({ nilai: r, label: NAMA_ROLE[r] })) },
    ],
    kolom: [
      { judul: 'Nama Lengkap', sel: (u) => u.nama_lengkap },
      { judul: 'Username', sel: (u) => u.username },
      { judul: 'Email', sel: (u) => u.email ?? '-' },
      { judul: 'No HP', sel: (u) => u.no_hp ?? '-' },
      {
        judul: 'Role',
        sel: (u) => (u.roles.length === 0 ? '-' : u.roles.map((r) => <CBadge key={`${r.role}-${r.jenjang}`} color="info" className="me-1">{labelRole(r)}</CBadge>)),
      },
      { judul: 'Status', rata: 'tengah', sel: (u) => <CBadge color={u.is_active ? 'success' : 'secondary'}>{u.is_active ? 'Aktif' : 'Nonaktif'}</CBadge> },
      { judul: 'Login Terakhir', sel: (u) => (u.last_login_at ? tanggalIndonesia(u.last_login_at) : 'Belum pernah') },
    ],
    fields: [
      { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
      { nama: 'email', label: 'Email', maxLength: 150 },
      { nama: 'no_hp', label: 'No HP', maxLength: 20 },
    ],
    awal: { nama_lengkap: '', email: '', no_hp: '' },
    keBody: (n) => ({ nama_lengkap: teks(n.nama_lengkap), email: teksOpsional(n.email), no_hp: teksOpsional(n.no_hp) }),
    dariBaris: (u) => ({ nama_lengkap: u.nama_lengkap, email: keIsian(u.email), no_hp: keIsian(u.no_hp) }),
    // Soft delete: label "Nonaktifkan", bukan "Hapus".
    hapus: {
      label: 'Nonaktifkan',
      tombol: 'Ya, Nonaktifkan!',
      pesan: (u) => `Akun ${u.nama_lengkap} tidak bisa login lagi. Data riwayatnya tetap tersimpan.`,
    },
    roleUbah: ['ADMIN_JENJANG'],
    catatanForm: 'Username dan kata sandi awal ditetapkan setelah kontraknya jelas (GAP-02).',
    aksiHeader: bolehMassal && (
      <CButton size="sm" color="secondary" variant="outline" onClick={() => setMassal(true)}>Generate akun massal</CButton>
    ),
    aksiBaris: (u) =>
      bolehRole ? <CButton size="sm" color="secondary" variant="outline" onClick={() => setRoleUser(u)}>Kelola role</CButton> : null,
  };

  return (
    <>
      <h4 className="mb-3">Manajemen User & Role</h4>
      <MasterCrud config={konfig} />
      {roleUser && <KelolaRoleModal user={roleUser} onTutup={() => setRoleUser(null)} />}
      {massal && <GenerateMassalModal onTutup={() => setMassal(false)} />}
    </>
  );
}

interface BarisRole { role: string; jenjang: string }

/** Satu baris `{ role, jenjang }`; jenjang kosong = "Semua jenjang" (`id_unit_jenjang` null). Simpan mengirim seluruh daftar. */
function KelolaRoleModal({ user, onTutup }: { user: UserBaris; onTutup: () => void }) {
  const [baris, setBaris] = useState<BarisRole[]>(user.roles.map((r) => ({ role: r.role, jenjang: r.jenjang ?? '' })));
  const dialog = useDialog();
  const qc = useQueryClient();

  const simpan = useMutation({
    mutationFn: () => http.put(`/users/${user.id}/roles`, { roles: baris.map((b) => ({ role: b.role, jenjang: (b.jenjang || null) as Jenjang | null })) }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'users'] });
      onTutup();
      dialog.sukses('Data berhasil disimpan');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const ubah = (i: number, p: Partial<BarisRole>) => setBaris((d) => d.map((b, n) => (n === i ? { ...b, ...p } : b)));
  // Delta D1: role global untuk selain SUPER_ADMIN berlaku di kelima jenjang.
  const globalBukanSA = baris.some((b) => b.jenjang === '' && b.role !== '' && b.role !== 'SUPER_ADMIN');
  const kosong = baris.some((b) => b.role === '');

  return (
    <CModal visible size="lg" backdrop="static" onClose={onTutup}>
      <CModalHeader><CModalTitle>Kelola Role · {user.nama_lengkap}</CModalTitle></CModalHeader>
      <CModalBody>
        {globalBukanSA && (
          <CAlert color="warning">
            Role selain Super Admin dengan "Semua jenjang" berlaku di kelima jenjang sekaligus. Pastikan itu memang yang dimaksud.
          </CAlert>
        )}
        {baris.map((b, i) => (
          // Baris tidak punya id stabil, jadi indeks dipakai sebagai kunci (daftar hanya berubah lewat tombol di bawah).
          <div key={i} className="d-flex gap-2 mb-2">
            <CFormSelect aria-label={`Role ${i + 1}`} value={b.role} onChange={(e) => ubah(i, { role: e.target.value })}>
              <option value="">Pilih role…</option>
              {ROLE_LIST.map((r) => <option key={r} value={r}>{NAMA_ROLE[r]}</option>)}
            </CFormSelect>
            <CFormSelect aria-label={`Jenjang ${i + 1}`} value={b.jenjang} onChange={(e) => ubah(i, { jenjang: e.target.value })}>
              <option value="">Semua jenjang</option>
              {JENJANG_LIST.map((j) => <option key={j} value={j}>{NAMA_UNIT[j] ?? j}</option>)}
            </CFormSelect>
            <CButton color="danger" variant="outline" onClick={() => setBaris((d) => d.filter((_, n) => n !== i))}>Hapus</CButton>
          </div>
        ))}
        <CButton size="sm" color="primary" variant="outline" onClick={() => setBaris((d) => [...d, { role: '', jenjang: host.jenjang ?? '' }])}>+ Tambah role</CButton>
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={onTutup} disabled={simpan.isPending}>Batal</CButton>
        <CButton color="primary" disabled={simpan.isPending || kosong} onClick={() => simpan.mutate()}>
          {simpan.isPending && <CSpinner size="sm" className="me-2" />}Simpan
        </CButton>
      </CModalFooter>
    </CModal>
  );
}

interface LaporanMassal { dibuat: number; dilewati: number; gagal: { alasan: string; jumlah: number }[] }

/** Generate akun dari siswa, guru, atau orang tua. Laporan hasil tidak memuat password (cara penyerahannya belum ada, GAP-02). */
function GenerateMassalModal({ onTutup }: { onTutup: () => void }) {
  const [sumber, setSumber] = useState('');
  const [laporan, setLaporan] = useState<LaporanMassal | null>(null);
  const dialog = useDialog();
  const qc = useQueryClient();

  const generate = useMutation({
    mutationFn: () => kirim<LaporanMassal>('/users/bulk-generate', { sumber }),
    onSuccess: async (r) => {
      setLaporan(r.data);
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'users'] });
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  async function jalankan() {
    const ya = await dialog.konfirmasi({
      pesan: `Akun dibuat untuk semua ${sumber.toLowerCase()} jenjang ${NAMA_UNIT[host.jenjang ?? ''] ?? ''} yang belum punya akun. Lanjutkan?`,
      tombol: 'Ya, Buat Akun!',
    });
    if (ya) generate.mutate();
  }

  return (
    <CModal visible backdrop="static" onClose={onTutup}>
      <CModalHeader><CModalTitle>Generate Akun Massal</CModalTitle></CModalHeader>
      <CModalBody>
        {laporan ? (
          <>
            <CAlert color="success">{laporan.dibuat} akun dibuat. {laporan.dilewati} dilewati (sudah punya akun).</CAlert>
            {laporan.gagal.length > 0 && (
              <CAlert color="danger" className="mb-0">
                Gagal:
                <ul className="mb-0">{laporan.gagal.map((g) => <li key={g.alasan}>{g.jumlah} · {g.alasan}</li>)}</ul>
              </CAlert>
            )}
          </>
        ) : (
          <CFormSelect aria-label="Sumber akun" value={sumber} onChange={(e) => setSumber(e.target.value)}>
            <option value="">Pilih sumber…</option>
            <option value="SISWA">Siswa</option>
            <option value="GURU">Guru</option>
            <option value="ORTU">Orang tua</option>
          </CFormSelect>
        )}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={onTutup} disabled={generate.isPending}>{laporan ? 'Tutup' : 'Batal'}</CButton>
        {!laporan && (
          <CButton color="primary" disabled={!sumber || generate.isPending} onClick={() => void jalankan()}>
            {generate.isPending && <CSpinner size="sm" className="me-2" />}Generate
          </CButton>
        )}
      </CModalFooter>
    </CModal>
  );
}
