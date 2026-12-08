import { CButton, CCard, CCardBody, CContainer } from '@coreui/react';
import CIcon from '@coreui/icons-react';
import { cilBan, cilWarning } from '@coreui/icons';
import { JENJANG_LIST, type AuthMe } from '@siakad/shared-types';
import { useNavigate } from 'react-router-dom';
import { host } from '../../../app/host';
import { bolehPortalYayasan, halamanAwalPortal, ingatPortal, NAMA_PORTAL, portalTersedia, urlUnit } from '../../../app/portal';
import { useSesi } from '../../auth/sesi';
import { NAMA_UNIT } from '../../../lib/enums';

/** PUB-06 Halaman Sistem: 404, 403, alamat tidak dikenal, salah jenjang, pemilih portal, belum ada halaman. */
export type JenisHalamanSistem = '404' | '403' | 'alamat-tidak-dikenal' | 'salah-jenjang' | 'pilih-portal' | 'belum-ada-halaman';

function Bingkai({ judul, children, ikon = cilWarning }: { judul: string; children: React.ReactNode; ikon?: string | string[] }) {
  return (
    <CContainer className="min-vh-100 d-flex align-items-center justify-content-center py-4">
      <CCard style={{ maxWidth: 520, width: '100%' }}>
        <CCardBody className="text-center p-4">
          <CIcon icon={ikon} className="text-body-secondary mb-3" style={{ width: 48, height: 48 }} />
          <h4>{judul}</h4>
          {children}
        </CCardBody>
      </CCard>
    </CContainer>
  );
}

/** Jenjang yang boleh dibuka user, untuk tautan "salah jenjang". Role Portal Yayasan (SUPER_ADMIN/YAYASAN/DEVELOPER) memakai tautan yayasan. */
function tautanTujuan(me: AuthMe) {
  const portalYayasan = bolehPortalYayasan(me);
  const jenjang = JENJANG_LIST.filter((j) => me.jenjang.includes(j));
  return { portalYayasan, jenjang };
}

export function HalamanSistemPage({ jenis }: { jenis: JenisHalamanSistem }) {
  const navigate = useNavigate();
  const { me, keluar } = useSesi();

  if (jenis === 'alamat-tidak-dikenal') {
    return (
      <Bingkai judul="Alamat tidak dikenal" ikon={cilBan}>
        <p className="mb-0">Alamat ini bukan alamat SIAKAD Bina Taruna. Gunakan alamat sekolah Anda, mis. sd.&lt;domain&gt; atau smp.&lt;domain&gt;.</p>
      </Bingkai>
    );
  }

  if (jenis === 'salah-jenjang' && me) {
    const { portalYayasan, jenjang } = tautanTujuan(me);
    const unitIni = host.jenjang ? NAMA_UNIT[host.jenjang] : 'Yayasan';
    return (
      <Bingkai judul="Akun Anda tidak terdaftar di sini" ikon={cilBan}>
        <p>
          Akun {me.nama_lengkap} tidak memiliki akses ke {host.mode === 'yayasan' ? 'Portal Yayasan' : `SIAKAD ${unitIni}`}.
          {jenjang.length > 0 ? ' Buka alamat jenjang Anda:' : portalYayasan ? ' Buka Portal Yayasan:' : ''}
        </p>
        <div className="d-flex flex-column gap-2 mb-3">
          {jenjang.map((j) => (
            <CButton key={j} color="primary" href={urlUnit(j)}>{`Buka SIAKAD ${NAMA_UNIT[j]}`}</CButton>
          ))}
          {portalYayasan && <CButton color="primary" href={urlUnit('admin')}>Buka Portal Yayasan</CButton>}
        </div>
        <CButton color="secondary" variant="outline" onClick={() => void keluar().then(() => navigate('/login'))}>Keluar</CButton>
      </Bingkai>
    );
  }

  if (jenis === 'pilih-portal' && me) {
    const portal = portalTersedia(me);
    const deskripsiPortal: Record<string, string> = {
      admin: 'Kelola data master, akademik, jadwal, penilaian, rapor, dan laporan unit',
      kasir: 'Loket shift kasir, pembayaran SPP, dispensasi kartu ujian, tagihan, dan laporan keuangan',
      siswa: 'Beranda, jadwal pelajaran, presensi, tagihan SPP, dan transkrip rapor',
      yayasan: 'Ringkasan lintas unit, laporan keuangan yayasan, pengaduan, dan audit log',
      perpustakaan: 'Katalog koleksi, sirkulasi peminjaman, dan pengembalian buku',
    };
    return (
      <Bingkai judul="Pilih portal">
        <p className="small text-body-secondary mb-3">Akun Anda memiliki akses ke beberapa portal. Pilih ruang kerja yang ingin dibuka:</p>
        <div className="d-flex flex-column gap-2 text-start">
          {portal.map((p) => (
            <CButton
              key={p}
              color="primary"
              variant="outline"
              className="text-start py-2 px-3"
              onClick={() => {
                ingatPortal(p);
                const tujuan = halamanAwalPortal(me, p);
                if (tujuan) void navigate(tujuan);
              }}
            >
              <div className="fw-semibold">{NAMA_PORTAL[p]}</div>
              {deskripsiPortal[p] && <div className="small text-body-secondary fw-normal">{deskripsiPortal[p]}</div>}
            </CButton>
          ))}
        </div>
      </Bingkai>
    );
  }

  if (jenis === 'belum-ada-halaman') {
    return (
      <Bingkai judul="Belum ada halaman">
        <p>Role akun Anda belum memiliki halaman yang dapat dibuka di aplikasi ini.</p>
        <CButton color="secondary" variant="outline" onClick={() => void keluar().then(() => navigate('/login'))}>Keluar</CButton>
      </Bingkai>
    );
  }

  if (jenis === '403') {
    return (
      <Bingkai judul="Akses ditolak" ikon={cilBan}>
        <p>Anda tidak memiliki akses ke halaman ini.</p>
        <CButton color="primary" onClick={() => void navigate('/')}>Kembali ke Beranda</CButton>
      </Bingkai>
    );
  }

  return (
    <Bingkai judul="Halaman tidak ditemukan">
      <p>Halaman yang Anda cari tidak ada atau sudah dipindahkan.</p>
      <CButton color="primary" onClick={() => void navigate('/')}>Kembali ke Beranda</CButton>
    </Bingkai>
  );
}
