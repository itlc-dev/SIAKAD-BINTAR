import {
  CAlert, CBadge, CButton, CDropdown, CDropdownDivider, CDropdownItem, CDropdownMenu, CDropdownToggle, CFormLabel, CFormSelect, CFormTextarea,
  CModal, CModalBody, CModalFooter, CModalHeader, CModalTitle, CSpinner, CTable,
} from '@coreui/react';
import { ALASAN_RESET_SANDI_LIST, JENJANG_LIST, ROLE_LIST, type AlasanResetSandi, type RiwayatResetSandi, type RoleAssignment, type RoleRef, type UnitJenjangRingkas } from '@siakad/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { host } from '../../../app/host';
import { useDialog } from '../../../components/ui/Dialogs';
import { hasRole } from '../../../lib/access';
import { ambil, ApiError, kirim, taruh, ubah } from '../../../lib/api-client';
import { tanggalIndonesia } from '../../../lib/format';
import { NAMA_ROLE, NAMA_UNIT } from '../../../lib/enums';
import { useSesi } from '../../auth/sesi';
import { MasterCrud, type MasterConfig } from '../../master/MasterCrud';
import type { UserBaris } from '../../master/tipe';
import { keIsian } from '../../master/util';
import { adaGlobalBukanSuperAdmin, barisAwal, bodyBuatUser, bodyReset, bodyRoles, bodyUbahUser, LABEL_ALASAN_RESET, periksaReset, periksaUser, type BarisRole } from '../payload';

const pesanGalat = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan pada server');
const labelRole = (r: RoleAssignment) =>
  `${NAMA_ROLE[r.role] ?? r.role} · ${r.jenjang ? NAMA_UNIT[r.jenjang] ?? r.jenjang : 'Semua'}`;

/**
 * ADM-04. AJ: tambah, ubah, aktifkan/nonaktifkan, hapus. SA: ditambah kelola role.
 * Payload mengikuti DTO (`../payload`, BUG-006). "Nonaktifkan" = `PATCH /users/:id { is_active: false }` (bisa dibalik),
 * "Hapus" = `DELETE /users/:id` (soft delete, akun hilang dan username dibebaskan; BUG-009). Generate akun massal tidak ada:
 * `POST /users/bulk-generate` adalah Tahap 2 (USL-012) dan belum dibuat (BUG-010).
 */
export function UserPage() {
  const me = useSesi((s) => s.me);
  const [roleUser, setRoleUser] = useState<UserBaris | null>(null);
  const [resetUser, setResetUser] = useState<UserBaris | null>(null);
  const bolehRole = me !== null && hasRole(me, ['SUPER_ADMIN'], null);
  const adalahDev = me !== null && hasRole(me, ['DEVELOPER'], null);
  const targetDev = (u: UserBaris) => u.roles.some((r) => r.role === 'DEVELOPER');

  const konfig: MasterConfig<UserBaris> = {
    judul: 'Data User',
    placeholderCari: 'Nama, username, email, NIS, atau NISN',
    item: 'User',
    kunci: 'users',
    path: '/users',
    // Jenjang: hanya SA yang bisa memilih; AJ terkunci ke jenjangnya (X-Jenjang dari host). Filter jenjang dikirim ke server.
    filter: [
      ...(bolehRole ? [{ param: 'jenjang', label: 'Jenjang:', pilihan: JENJANG_LIST.map((j) => ({ nilai: j, label: NAMA_UNIT[j] ?? j })) }] : []),
      { param: 'role', label: 'Role:', pilihan: ROLE_LIST.map((r) => ({ nilai: r, label: NAMA_ROLE[r] })) },
      { param: 'is_active', label: 'Status:', pilihan: [{ nilai: 'true', label: 'Aktif' }, { nilai: 'false', label: 'Nonaktif' }] },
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
    // `username` dan `password` hanya saat tambah: `UpdateUserDto` tidak memilikinya.
    fields: (_nilai, mode) => [
      ...(mode === 'tambah' ? [{ nama: 'username', label: 'Username', wajib: true, maxLength: 50, placeholder: 'huruf kecil, angka, titik, _ atau -' }] : []),
      { nama: 'nama_lengkap', label: 'Nama Lengkap', wajib: true, maxLength: 150 },
      { nama: 'email', label: 'Email', maxLength: 255 },
      { nama: 'no_hp', label: 'No HP', maxLength: 20 },
      ...(mode === 'tambah' ? [{ nama: 'password', label: 'Kata Sandi', tipe: 'password' as const, wajib: true, maxLength: 72, placeholder: '8-72 karakter' }] : []),
    ],
    awal: { username: '', nama_lengkap: '', email: '', no_hp: '', password: '' },
    periksa: periksaUser,
    keBody: (n, mode) => (mode === 'tambah' ? { ...bodyBuatUser(n) } : { ...bodyUbahUser(n) }),
    dariBaris: (u) => ({ nama_lengkap: u.nama_lengkap, email: keIsian(u.email), no_hp: keIsian(u.no_hp) }),
    hapus: {
      label: 'Hapus',
      tombol: 'Ya, Hapus Akun!',
      pesan: (u) =>
        `Akun ${u.nama_lengkap} akan DIHAPUS, bukan dinonaktifkan: tidak bisa login lagi, hilang dari daftar ini, dan username-nya bisa dipakai akun baru. Untuk menonaktifkan sementara, pakai tombol Nonaktifkan.`,
    },
    roleUbah: ['ADMIN_JENJANG'],
    bolehKelolaBaris: (u) => !targetDev(u) || adalahDev,
    catatanForm: 'Kata sandi awal diserahkan langsung ke pemilik akun. Username tidak bisa diubah setelah dibuat.',
    aksiBaris: (u) => (targetDev(u) && !adalahDev ? null : (
      <MenuAksiUser
        user={u}
        bisaReset={u.id !== me?.id}
        bisaKelolaRole={bolehRole && !targetDev(u)}
        onReset={() => setResetUser(u)}
        onKelolaRole={() => setRoleUser(u)}
      />
    )),
  };

  return (
    <>
      <h4 className="mb-3">Manajemen User & Role</h4>
      <MasterCrud config={konfig} />
      {roleUser && <KelolaRoleModal user={roleUser} onTutup={() => setRoleUser(null)} />}
      {resetUser && <ResetSandiModal user={resetUser} onTutup={() => setResetUser(null)} />}
    </>
  );
}

/** Menu dropdown "Aksi ▾" untuk aksi sekunder baris user agar tombol destruktif tidak bersebelahan langsung (UX-WF-B7). */
function MenuAksiUser(p: {
  user: UserBaris;
  bisaReset: boolean;
  bisaKelolaRole: boolean;
  onReset: () => void;
  onKelolaRole: () => void;
}) {
  const dialog = useDialog();
  const qc = useQueryClient();
  const ganti = useMutation({
    mutationFn: (aktif: boolean) => ubah<UserBaris>(`/users/${p.user.id}`, { is_active: aktif }),
    onSuccess: async (_r, aktif) => {
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'users'] });
      dialog.sukses(aktif ? 'Akun diaktifkan' : 'Akun dinonaktifkan');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  async function klikToggleAktif() {
    if (p.user.is_active) {
      const ya = await dialog.konfirmasi({ pesan: `Akun ${p.user.nama_lengkap} tidak bisa login selama dinonaktifkan. Data dan riwayatnya tetap ada dan akun bisa diaktifkan lagi.`, tombol: 'Ya, Nonaktifkan!' });
      if (!ya) return;
    }
    ganti.mutate(!p.user.is_active);
  }

  return (
    <CDropdown variant="btn-group" direction="dropstart">
      <CDropdownToggle size="sm" color="secondary" variant="outline" disabled={ganti.isPending}>
        Aksi
      </CDropdownToggle>
      <CDropdownMenu>
        {p.bisaKelolaRole && (
          <CDropdownItem as="button" type="button" onClick={p.onKelolaRole}>
            Kelola Role
          </CDropdownItem>
        )}
        <CDropdownItem as="button" type="button" onClick={() => void klikToggleAktif()}>
          {p.user.is_active ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
        </CDropdownItem>
        {p.bisaReset && (
          <>
            <CDropdownDivider />
            <CDropdownItem as="button" type="button" className="text-danger" onClick={p.onReset}>
              Reset Sandi
            </CDropdownItem>
          </>
        )}
      </CDropdownMenu>
    </CDropdown>
  );
}

/**
 * Reset sandi oleh admin (T2-05, T2-09, BUG-035: "lupa sandi" diselesaikan admin). Sandi kembali ke tanggal lahir `ddmmyyyy`, akun wajib
 * ganti sandi saat login, semua sesi dicabut. Riwayat reset (tanpa sandi) tampil di bawah.
 */
function ResetSandiModal({ user, onTutup }: { user: UserBaris; onTutup: () => void }) {
  const [alasan, setAlasan] = useState<AlasanResetSandi | ''>('');
  const [catatan, setCatatan] = useState('');
  const [salah, setSalah] = useState<string | null>(null);
  const dialog = useDialog();
  const qc = useQueryClient();
  const riwayat = useQuery({ queryKey: ['YAYASAN', 'users', user.id, 'riwayat-reset'], queryFn: () => ambil<RiwayatResetSandi[]>(`/users/${user.id}/riwayat-reset`) });
  const reset = useMutation({
    mutationFn: (a: AlasanResetSandi) => kirim<null>(`/users/${user.id}/reset-sandi`, bodyReset(a, catatan)),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ['YAYASAN', 'users', user.id, 'riwayat-reset'] });
      onTutup();
      dialog.sukses(r.message);
    },
    onError: (e) => setSalah(pesanGalat(e)),
  });

  function kirimReset() {
    const g = periksaReset(alasan, catatan);
    setSalah(g);
    if (!g && alasan) reset.mutate(alasan);
  }

  return (
    <CModal visible backdrop="static" onClose={onTutup}>
      <CModalHeader><CModalTitle>Reset Sandi · {user.nama_lengkap}</CModalTitle></CModalHeader>
      <CModalBody>
        <CAlert color="warning" className="small">
          Sandi akan kembali ke <b>tanggal lahir (ddmmyyyy)</b> pemilik akun, mis. lahir 5 November 2007 menjadi 05112007. Pemilik akun wajib
          mengganti sandi saat login berikutnya, dan semua sesi yang sedang aktif akan keluar.
        </CAlert>
        <CFormLabel htmlFor="alasan-reset">Alasan</CFormLabel>
        <CFormSelect id="alasan-reset" value={alasan} onChange={(e) => setAlasan(e.target.value as AlasanResetSandi | '')}>
          <option value="">Pilih alasan…</option>
          {ALASAN_RESET_SANDI_LIST.map((a) => <option key={a} value={a}>{LABEL_ALASAN_RESET[a]}</option>)}
        </CFormSelect>
        <CFormLabel htmlFor="catatan-reset" className="mt-2">Catatan {alasan === 'LAINNYA' && <span className="text-danger">*</span>}</CFormLabel>
        <CFormTextarea id="catatan-reset" rows={2} maxLength={500} value={catatan} onChange={(e) => setCatatan(e.target.value)} />
        {salah && <CAlert color="danger" className="mt-2 mb-0 py-2">{salah}</CAlert>}
        <div className="fw-semibold mt-3 mb-1">Riwayat reset</div>
        {riwayat.isLoading ? <CSpinner size="sm" /> : riwayat.isError ? (
          <div className="small text-danger">{pesanGalat(riwayat.error)}</div>
        ) : riwayat.data?.data.length ? (
          <CTable small bordered className="mb-0">
            <thead><tr><th>Tanggal</th><th>Alasan</th><th>Oleh</th></tr></thead>
            <tbody>
              {riwayat.data.data.map((r) => (
                <tr key={r.id}><td>{tanggalIndonesia(r.created_at)}</td><td>{LABEL_ALASAN_RESET[r.alasan]}{r.catatan ? ` · ${r.catatan}` : ''}</td><td>{r.nama_admin}</td></tr>
              ))}
            </tbody>
          </CTable>
        ) : <div className="small text-body-secondary">Belum pernah direset.</div>}
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={onTutup} disabled={reset.isPending}>Batal</CButton>
        <CButton color="danger" onClick={kirimReset} disabled={reset.isPending}>{reset.isPending ? <CSpinner size="sm" /> : 'Reset Sandi'}</CButton>
      </CModalFooter>
    </CModal>
  );
}

/** Dialog "Kelola role" (SA): memuat `GET /roles` dan `GET /unit-jenjang` dulu, karena body butuh UUID keduanya. */
function KelolaRoleModal({ user, onTutup }: { user: UserBaris; onTutup: () => void }) {
  const roleQ = useQuery({ queryKey: ['YAYASAN', 'roles'], queryFn: () => ambil<RoleRef[]>('/roles'), staleTime: 5 * 60_000 });
  const unitQ = useQuery({ queryKey: ['YAYASAN', 'unit-jenjang'], queryFn: () => ambil<UnitJenjangRingkas[]>('/unit-jenjang'), staleTime: 5 * 60_000 });

  return (
    <CModal visible size="lg" backdrop="static" onClose={onTutup}>
      <CModalHeader><CModalTitle>Kelola Role · {user.nama_lengkap}</CModalTitle></CModalHeader>
      {roleQ.data && unitQ.data ? (
        <FormRole user={user} daftarRole={roleQ.data.data} daftarUnit={unitQ.data.data} onTutup={onTutup} />
      ) : (
        <>
          <CModalBody>
            {roleQ.isError || unitQ.isError ? <CAlert color="danger" className="mb-0">{pesanGalat(roleQ.error ?? unitQ.error)}</CAlert> : <CSpinner />}
          </CModalBody>
          <CModalFooter><CButton color="secondary" variant="outline" onClick={onTutup}>Tutup</CButton></CModalFooter>
        </>
      )}
    </CModal>
  );
}

/** Satu baris `{ id_role, id_unit_jenjang }`; jenjang kosong = "Semua jenjang" (null). Simpan mengirim seluruh daftar. */
function FormRole(p: { user: UserBaris; daftarRole: RoleRef[]; daftarUnit: UnitJenjangRingkas[]; onTutup: () => void }) {
  const [awal] = useState(() => barisAwal(p.user.roles, p.daftarRole, p.daftarUnit));
  const [baris, setBaris] = useState<BarisRole[]>(awal.baris);
  const dialog = useDialog();
  const qc = useQueryClient();

  const simpan = useMutation({
    mutationFn: () => taruh<unknown>(`/users/${p.user.id}/roles`, bodyRoles(baris)),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [host.jenjang ?? 'YAYASAN', 'users'] });
      p.onTutup();
      dialog.sukses('Data berhasil disimpan');
    },
    onError: (e) => dialog.gagal(pesanGalat(e)),
  });

  const ubahBaris = (i: number, d: Partial<BarisRole>) => setBaris((b) => b.map((x, n) => (n === i ? { ...x, ...d } : x)));
  const kosong = baris.some((b) => b.id_role === '');
  // Role yang tidak dikenali referensi tidak ikut dimuat; menyimpan akan menggantinya. Minta SA menyadarinya.
  const bawaHilang = awal.hilang > 0;

  return (
    <>
      <CModalBody>
        {bawaHilang && (
          <CAlert color="danger">
            {awal.hilang} role pada akun ini tidak ada di daftar referensi dan tidak ditampilkan. Menyimpan akan menghapusnya dari akun.
          </CAlert>
        )}
        {adaGlobalBukanSuperAdmin(baris, p.daftarRole) && (
          <CAlert color="warning">
            Role selain Super Admin dengan "Semua jenjang" berlaku di kelima jenjang sekaligus. Pastikan itu memang yang dimaksud.
          </CAlert>
        )}
        {baris.map((b, i) => (
          // Baris tidak punya id stabil, jadi indeks dipakai sebagai kunci (daftar hanya berubah lewat tombol di bawah).
          <div key={i} className="d-flex gap-2 mb-2">
            <CFormSelect aria-label={`Role ${i + 1}`} value={b.id_role} onChange={(e) => ubahBaris(i, { id_role: e.target.value })}>
              <option value="">Pilih role…</option>
              {p.daftarRole.filter((r) => r.nama_role !== 'DEVELOPER').map((r) => <option key={r.id} value={r.id}>{NAMA_ROLE[r.nama_role] ?? r.nama_role}</option>)}
            </CFormSelect>
            <CFormSelect aria-label={`Jenjang ${i + 1}`} value={b.id_unit_jenjang} onChange={(e) => ubahBaris(i, { id_unit_jenjang: e.target.value })}>
              <option value="">Semua jenjang</option>
              {p.daftarUnit.map((u) => <option key={u.id} value={u.id}>{NAMA_UNIT[u.kode_jenjang] ?? u.nama_jenjang}</option>)}
            </CFormSelect>
            <CButton color="danger" variant="outline" onClick={() => setBaris((d) => d.filter((_, n) => n !== i))}>Hapus</CButton>
          </div>
        ))}
        <CButton
          size="sm"
          color="primary"
          variant="outline"
          onClick={() => setBaris((d) => [...d, { id_role: '', id_unit_jenjang: p.daftarUnit.find((u) => u.kode_jenjang === host.jenjang)?.id ?? '' }])}
        >
          + Tambah role
        </CButton>
      </CModalBody>
      <CModalFooter>
        <CButton color="secondary" variant="outline" onClick={p.onTutup} disabled={simpan.isPending}>Batal</CButton>
        <CButton color="primary" disabled={simpan.isPending || kosong} onClick={() => simpan.mutate()}>
          {simpan.isPending && <CSpinner size="sm" className="me-2" />}Simpan
        </CButton>
      </CModalFooter>
    </>
  );
}
