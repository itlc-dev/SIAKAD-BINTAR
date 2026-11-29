import { adalahTautanPendek, resolvePetaLokasi } from './peta-lokasi';

describe('resolvePetaLokasi', () => {
  it('mengembalikan null untuk isi kosong atau bukan URL', () => {
    expect(resolvePetaLokasi('')).toBeNull();
    expect(resolvePetaLokasi(null)).toBeNull();
    expect(resolvePetaLokasi('Jl. Contoh No. 1')).toBeNull();
  });

  it('membaca koordinat dari pola @lat,lng', () => {
    const r = resolvePetaLokasi('https://www.google.com/maps/place/Sekolah/@3.7029,98.6587,17z/data=x');
    expect(r?.embedUrl).toContain('q=3.7029,98.6587');
    expect(r?.embedUrl).toContain('output=embed');
  });

  it('membaca koordinat dari pola !3d!4d tanpa @', () => {
    const r = resolvePetaLokasi('https://www.google.com/maps/place/Sekolah/data=!4m6!3m5!1s0x1:0x2!8m2!3d3.7!4d98.65');
    expect(r?.embedUrl).toContain('q=3.7,98.65');
  });

  it('memakai parameter q (teks) dan nama tempat dari /place/', () => {
    expect(resolvePetaLokasi('https://www.google.com/maps?q=Bina+Taruna+Medan')?.embedUrl).toContain(
      'q=Bina%20Taruna%20Medan',
    );
    expect(resolvePetaLokasi('https://www.google.com/maps/place/SMK+Bina+Taruna/data=abc')?.embedUrl).toContain(
      'q=SMK%20Bina%20Taruna',
    );
  });

  it('mengambil src dari kode iframe yang ditempel', () => {
    const r = resolvePetaLokasi('<iframe src="https://www.google.com/maps/embed?pb=!1m18" width="600"></iframe>');
    expect(r?.embedUrl).toBe('https://www.google.com/maps/embed?pb=!1m18');
  });

  it('tautan pendek memakai hasil penyelesaian bila tersedia, dan tombol tetap ke tautan asli', () => {
    const pendek = 'https://maps.app.goo.gl/abc123';
    expect(adalahTautanPendek(pendek)).toBe(true);
    expect(resolvePetaLokasi(pendek)?.embedUrl).toBe('');
    const r = resolvePetaLokasi(pendek, 'https://www.google.com/maps/place/Sekolah/@3.5,98.6,17z');
    expect(r?.embedUrl).toContain('q=3.5,98.6');
    expect(r?.openUrl).toBe(pendek);
  });
});
