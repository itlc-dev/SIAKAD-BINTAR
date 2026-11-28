-- database/seeds/referensi/jenjang/18_template_surat.sql (Bayu, F5-03 / ADM-27).
-- Dijalankan pada tiap schema_{sd|smp|mts|sma|smktr|smkbm}. IDEMPOTEN.
-- Tiga template surat resmi bawaan: Surat Keterangan Aktif, Surat Keterangan Mutasi/Pindah Sekolah, dan Surat Berkelakuan Baik.
INSERT INTO template_surat (kode_template, nama_template, jenis_surat, template_html, placeholder_fields, is_active)
VALUES
  (
    'SK_AKTIF_BELAJAR',
    'Surat Keterangan Aktif Belajar',
    'KETERANGAN_AKTIF',
    '<h3 style="text-align:center;text-decoration:underline;margin-bottom:2px;">SURAT KETERANGAN AKTIF BELAJAR</h3>'
    || '<p style="text-align:center;margin-top:0;">Nomor: {{no_surat}}</p>'
    || '<p>Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, menerangkan dengan sebenarnya bahwa:</p>'
    || '<table>'
    || '<tr><td style="width:32%;">Nama Lengkap</td><td style="width:3%;">:</td><td><strong>{{nama_siswa}}</strong></td></tr>'
    || '<tr><td>NIS / NISN</td><td>:</td><td>{{nis}} / {{nisn}}</td></tr>'
    || '<tr><td>Tempat, Tanggal Lahir</td><td>:</td><td>{{tempat_lahir}}, {{tanggal_lahir}}</td></tr>'
    || '<tr><td>Kelas / Rombel</td><td>:</td><td>{{kelas}} / {{rombel}}</td></tr>'
    || '<tr><td>Alamat</td><td>:</td><td>{{alamat_siswa}}</td></tr>'
    || '</table>'
    || '<p>Adalah benar peserta didik yang terdaftar dan aktif mengikuti kegiatan pembelajaran pada {{nama_sekolah}} Tahun Ajaran {{tahun_ajaran}} ({{semester}}).</p>'
    || '<p>Surat keterangan ini diberikan untuk keperluan: <strong>{{keperluan}}</strong>.</p>'
    || '<p>Demikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.</p>',
    '["no_surat","nama_sekolah","nama_siswa","nis","nisn","tempat_lahir","tanggal_lahir","kelas","rombel","alamat_siswa","tahun_ajaran","semester","keperluan"]'::jsonb,
    true
  ),
  (
    'SK_MUTASI_KELUAR',
    'Surat Keterangan Pindah / Mutasi Siswa',
    'MUTASI',
    '<h3 style="text-align:center;text-decoration:underline;margin-bottom:2px;">SURAT KETERANGAN PINDAH SEKOLAH</h3>'
    || '<p style="text-align:center;margin-top:0;">Nomor: {{no_surat}}</p>'
    || '<p>Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, menerangkan bahwa peserta didik berikut:</p>'
    || '<table>'
    || '<tr><td style="width:32%;">Nama Lengkap</td><td style="width:3%;">:</td><td><strong>{{nama_siswa}}</strong></td></tr>'
    || '<tr><td>NIS / NISN</td><td>:</td><td>{{nis}} / {{nisn}}</td></tr>'
    || '<tr><td>Kelas / Rombel Terakhir</td><td>:</td><td>{{kelas}} / {{rombel}}</td></tr>'
    || '<tr><td>Tanggal Mutasi</td><td>:</td><td>{{tanggal_mutasi}}</td></tr>'
    || '<tr><td>Sekolah Tujuan</td><td>:</td><td>{{sekolah_asal_tujuan}}</td></tr>'
    || '<tr><td>Alasan Pindah</td><td>:</td><td>{{alasan_mutasi}}</td></tr>'
    || '</table>'
    || '<p>Sesuai permohonan orang tua/wali, peserta didik tersebut telah mengajukan pindah sekolah dari {{nama_sekolah}} pada Tahun Ajaran {{tahun_ajaran}}.</p>'
    || '<p>Demikian surat keterangan pindah sekolah ini dibuat agar dapat dipergunakan pada sekolah tujuan sebagaimana mestinya.</p>',
    '["no_surat","nama_sekolah","nama_siswa","nis","nisn","kelas","rombel","tanggal_mutasi","sekolah_asal_tujuan","alasan_mutasi","tahun_ajaran"]'::jsonb,
    true
  ),
  (
    'SK_BERKELAKUAN_BAIK',
    'Surat Keterangan Berkelakuan Baik',
    'BERKELAKUAN_BAIK',
    '<h3 style="text-align:center;text-decoration:underline;margin-bottom:2px;">SURAT KETERANGAN BERKELAKUAN BAIK</h3>'
    || '<p style="text-align:center;margin-top:0;">Nomor: {{no_surat}}</p>'
    || '<p>Yang bertanda tangan di bawah ini, Kepala {{nama_sekolah}}, menerangkan bahwa:</p>'
    || '<table>'
    || '<tr><td style="width:32%;">Nama Lengkap</td><td style="width:3%;">:</td><td><strong>{{nama_siswa}}</strong></td></tr>'
    || '<tr><td>NIS / NISN</td><td>:</td><td>{{nis}} / {{nisn}}</td></tr>'
    || '<tr><td>Kelas / Rombel</td><td>:</td><td>{{kelas}} / {{rombel}}</td></tr>'
    || '</table>'
    || '<p>Selama menempuh pendidikan di {{nama_sekolah}}, peserta didik yang bersangkutan tercatat berkelakuan baik dan tidak pernah melanggar tata tertib sekolah.</p>'
    || '<p>Surat keterangan ini diterbitkan untuk keperluan: <strong>{{keperluan}}</strong>.</p>',
    '["no_surat","nama_sekolah","nama_siswa","nis","nisn","kelas","rombel","keperluan"]'::jsonb,
    true
  )
ON CONFLICT (kode_template) DO NOTHING;
