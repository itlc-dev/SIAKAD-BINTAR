import { CAlert, CButton, CFormFeedback, CFormLabel, CSpinner } from '@coreui/react';
import { SANDI_MIN_PANJANG } from '@siakad/shared-types';
import { useState, type FormEvent } from 'react';
import { host } from '../../../app/host';
import { InputSandi } from '../../../components/ui/InputSandi';
import { ApiError } from '../../../lib/api-client';
import { NAMA_UNIT } from '../../../lib/enums';
import { KerangkaAutentikasi } from '../KerangkaAutentikasi';
import { periksaFormSandi, type FieldSandi as Field } from '../sandi';
import { useSesi } from '../sesi';

/**
 * Aktivasi akun (T2-08, TAHAP_2_AKUN.md §5; BUG-090, BUG-091). Dirender WajibLogin menggantikan seluruh portal selama
 * `me.must_change_password` true, jadi AppShell dan menu tidak pernah tampil sebelum akun aktif.
 */
export function GantiSandiPage() {
  const { me, gantiSandi, keluar } = useSesi();
  const [lama, setLama] = useState('');
  const [baru, setBaru] = useState('');
  const [ulang, setUlang] = useState('');
  const [galat, setGalat] = useState<Partial<Record<Field, string>>>({});
  const [umum, setUmum] = useState<string | null>(null);
  const [kirim, setKirim] = useState(false);
  const unit = host.jenjang ? NAMA_UNIT[host.jenjang] : 'Yayasan';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const g = periksaFormSandi(lama, baru, ulang);
    setGalat(g);
    setUmum(null);
    if (Object.keys(g).length) return;
    setKirim(true);
    try {
      await gantiSandi(lama, baru);
      // Berhasil: me.must_change_password=false, WajibLogin merender portal biasa.
    } catch (err) {
      if (err instanceof ApiError && err.errors?.length) {
        const dariServer: Partial<Record<Field, string>> = {};
        for (const x of err.errors) if (x.field === 'sandi_lama' || x.field === 'sandi_baru') dariServer[x.field] ??= x.message;
        setGalat(dariServer);
      } else {
        setUmum(err instanceof ApiError ? err.message : 'Terjadi kesalahan pada server');
      }
    } finally {
      setKirim(false);
    }
  }

  const input = (id: Field, label: string, nilai: string, ubah: (v: string) => void, auto: string) => (
    <div className="mb-3">
      <CFormLabel htmlFor={id}>{label}</CFormLabel>
      <InputSandi id={id} autoComplete={auto} value={nilai} invalid={!!galat[id]} onChange={ubah} />
      {galat[id] && <CFormFeedback invalid className="d-block">{galat[id]}</CFormFeedback>}
    </div>
  );

  const subjudul = host.mode === 'sso'
    ? 'Aktivasi Akun · SSO Bina Taruna'
    : host.mode === 'siakad'
      ? 'Aktivasi Akun · SIAKAD Bina Taruna'
      : host.mode === 'yayasan'
        ? 'Aktivasi Akun · Portal Yayasan'
        : `Aktivasi Akun · SIAKAD ${unit}`;

  return (
    <KerangkaAutentikasi
      subjudul={subjudul}
      onSubmit={(e) => void submit(e)}
    >
      <p className="text-body-secondary text-center">
        Halo, <strong>{me?.nama_lengkap}</strong>. Sebelum memakai SIAKAD, ganti kata sandi awal Anda dengan kata sandi baru.
      </p>
      <CAlert color="info" className="py-2 small">
        Minimal {SANDI_MIN_PANJANG} karakter, tidak sama dengan kata sandi awal, NISN, atau tanggal lahir.
      </CAlert>
      {umum && <CAlert color="danger" className="py-2">{umum}</CAlert>}
      {input('sandi_lama', 'Kata sandi saat ini', lama, setLama, 'current-password')}
      {input('sandi_baru', 'Kata sandi baru', baru, setBaru, 'new-password')}
      {input('ulang', 'Ulangi kata sandi baru', ulang, setUlang, 'new-password')}
      <CButton type="submit" color="primary" className="w-100 mb-2" disabled={kirim}>
        {kirim && <CSpinner size="sm" className="me-2" />}SIMPAN DAN AKTIFKAN AKUN
      </CButton>
      <CButton type="button" color="link" className="w-100" onClick={() => void keluar()}>Keluar</CButton>
    </KerangkaAutentikasi>
  );
}
