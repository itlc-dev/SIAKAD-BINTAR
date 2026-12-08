/**
 * Unit jenjang = satu schema database = satu sekolah. SMK dipecah menjadi dua sekolah terpisah (kepala sekolah, kop, dan tanda
 * tangan masing-masing): SMKTR (Teknik/Rekayasa, SMK lama) dan SMKBM (Bisnis/Manajemen). Kode tanpa garis bawah karena dipakai
 * sebagai label subdomain (`smktr.<domain>`), nama schema (`schema_smktr`), dan nilai `X-Jenjang`.
 *
 * DEMO = sekolah FIKTIF untuk demo dan presentasi (`demo.<domain>`, `schema_demo`), bukan satuan pendidikan nyata. Strukturnya
 * seperti SMA (tingkat 10-12, Merdeka dan K13, tanpa peminatan) dan datanya hanya dari `database/seeds/demo/`. Di produksi
 * schema-nya ada tetapi kosong dan unitnya `is_active = false` (daftar jenjang di backend belum menyaring unit nonaktif, jadi
 * laporan lintas jenjang tetap memuat satu baris DEMO bernilai nol).
 */
export const JENJANG_LIST = ['SD', 'SMP', 'MTS', 'SMA', 'SMKTR', 'SMKBM', 'DEMO'] as const;
export type Jenjang = (typeof JENJANG_LIST)[number];

/** Unit yang berjenis SMK: punya peminatan (`program_keahlian`), PKL, dan UKK. */
export const JENJANG_SMK = ['SMKTR', 'SMKBM'] as const;
export type JenjangSmk = (typeof JENJANG_SMK)[number];

export const adalahSmk = (jenjang: string | null | undefined): jenjang is JenjangSmk =>
  (JENJANG_SMK as readonly string[]).includes(jenjang ?? '');

/**
 * Daftar role sistem.
 * - DEVELOPER (PRM-01 / K-02): level 110 (di atas SUPER_ADMIN), baca semua audit log, bulk generate, rollback; tanpa hak tulis uang/nilai.
 * - YAYASAN: level 95, pengurus/pimpinan yayasan lintas jenjang, non-bypass (khusus Portal Yayasan tanpa manajemen user/role dan tanpa portal unit).
 * - PUSTAKAWAN (S2): pengelola Perpustakaan Yayasan (`perpustakaan.`) lintas jenjang di `schema_yayasan`.
 * - SEKRETARIS_KELAS (KEP-25): akun khusus pengisi absensi harian satu rombel, ditautkan lewat `rombel.id_user_sekretaris`.
 */
export const ROLE_LIST = ['DEVELOPER', 'SUPER_ADMIN', 'YAYASAN', 'ADMIN_JENJANG', 'KEPALA_SEKOLAH', 'WAKIL_KEPALA_SEKOLAH', 'GURU', 'WALI_KELAS',
  'GURU_BK', 'STAF_TU', 'PUSTAKAWAN', 'KASIR', 'BENDAHARA', 'SISWA', 'ORANG_TUA', 'SEKRETARIS_KELAS'] as const;
export type Role = (typeof ROLE_LIST)[number];
