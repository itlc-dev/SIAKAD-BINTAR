import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { bacaHashAsetBawaan } from './publikasi.service';

describe('bacaHashAsetBawaan', () => {
  it('menghitung hash SHA-256 10 karakter hanya untuk berkas gambar/ikon di folder aset', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bintar-aset-'));
    try {
      writeFileSync(join(dir, 'logo-bintar.png'), Buffer.from('isi-v1'));
      writeFileSync(join(dir, 'catatan.txt'), Buffer.from('abaikan'));

      const awal = bacaHashAsetBawaan(dir);
      expect(Object.keys(awal)).toEqual(['assets/logo-bintar.png']);
      expect(awal['assets/logo-bintar.png']).toMatch(/^[a-f0-9]{10}$/);

      // Konten berubah -> hash wajib ikut berubah
      writeFileSync(join(dir, 'logo-bintar.png'), Buffer.from('isi-v2'));
      const sesudah = bacaHashAsetBawaan(dir);
      expect(sesudah['assets/logo-bintar.png']).toMatch(/^[a-f0-9]{10}$/);
      expect(sesudah['assets/logo-bintar.png']).not.toBe(awal['assets/logo-bintar.png']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('mengembalikan objek kosong jika folder aset tidak ada', () => {
    expect(bacaHashAsetBawaan(join(tmpdir(), 'folder-tidak-ada-bintar'))).toEqual({});
  });

  it('membaca seluruh aset bawaan nyata termasuk aset footer, foto-bintar, dan logo program', () => {
    const assetsDir = resolve(process.cwd(), '../../assets-bawaan');
    const hashes = bacaHashAsetBawaan(assetsDir);
    expect(hashes['assets/logo-bintar.png']).toMatch(/^[a-f0-9]{10}$/);
    expect(hashes['assets/logo-bintar-putih.png']).toMatch(/^[a-f0-9]{10}$/);
    expect(hashes['assets/powered-by-itlc.png']).toMatch(/^[a-f0-9]{10}$/);
    expect(hashes['assets/foto-gerbang.jpeg']).toMatch(/^[a-f0-9]{10}$/);
    expect(hashes['assets/foto-bintar.jpeg']).toMatch(/^[a-f0-9]{10}$/);
    expect(hashes['assets/logo-program-sd.png']).toMatch(/^[a-f0-9]{10}$/);
  });
});
