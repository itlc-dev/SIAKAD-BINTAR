import { describe, expect, it } from 'vitest';
import { fotoUnggahan, inisial, lengkapiTipeFoto, MAKS_FOTO_BYTE, periksaBerkasFoto, tipeDariNama } from './foto';

describe('periksaBerkasFoto', () => {
  it('JPG dan PNG di bawah batas lolos', () => {
    expect(periksaBerkasFoto({ type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(periksaBerkasFoto({ type: 'image/png', size: MAKS_FOTO_BYTE })).toBeNull();
  });

  it('tipe lain ditolak, termasuk PDF dan GIF', () => {
    expect(periksaBerkasFoto({ type: 'application/pdf', size: 1000 })).toMatch(/JPG atau PNG/);
    expect(periksaBerkasFoto({ type: 'image/gif', size: 1000 })).toMatch(/JPG atau PNG/);
    expect(periksaBerkasFoto({ type: '', size: 1000 })).toMatch(/JPG atau PNG/);
  });

  it('kosong dan terlalu besar ditolak', () => {
    expect(periksaBerkasFoto({ type: 'image/png', size: 0 })).toMatch(/kosong/);
    expect(periksaBerkasFoto({ type: 'image/png', size: MAKS_FOTO_BYTE + 1 })).toMatch(/maksimal 5 MB/);
  });
});

describe('fotoUnggahan', () => {
  it('mengenali foto unggahan SIAKAD, bukan URL luar atau kosong', () => {
    expect(fotoUnggahan('auth/me/foto?v=11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(fotoUnggahan('https://lh3.googleusercontent.com/a/x')).toBe(false);
    expect(fotoUnggahan(null)).toBe(false);
    expect(fotoUnggahan(undefined)).toBe(false);
    expect(fotoUnggahan('')).toBe(false);
  });
});

describe('inisial', () => {
  it('dua huruf pertama dari dua kata pertama', () => {
    expect(inisial('Putri Nasution')).toBe('PN');
    expect(inisial('  budi   santoso  wijaya ')).toBe('BS');
    expect(inisial('Madonna')).toBe('M');
    expect(inisial('')).toBe('');
  });
});

describe('lengkapiTipeFoto', () => {
  it('tipe dari ekstensi, tanpa membedakan huruf besar', () => {
    expect(tipeDariNama('a.jpg')).toBe('image/jpeg');
    expect(tipeDariNama('A.JPEG')).toBe('image/jpeg');
    expect(tipeDariNama('foto.saya.PNG')).toBe('image/png');
    expect(tipeDariNama('dokumen.pdf')).toBeNull();
    expect(tipeDariNama('png')).toBeNull();
  });

  it('File.type kosong diisi dari ekstensi; tipe yang sudah ada tidak diubah', () => {
    const kosong = new File(['x'], 'foto.png', { type: '' });
    expect(lengkapiTipeFoto(kosong).type).toBe('image/png');
    expect(lengkapiTipeFoto(kosong).name).toBe('foto.png');
    const ada = new File(['x'], 'foto.png', { type: 'image/jpeg' });
    expect(lengkapiTipeFoto(ada)).toBe(ada);
  });

  it('ekstensi tak dikenal tetap kosong, jadi ditolak pemeriksaan tipe', () => {
    const f = lengkapiTipeFoto(new File(['x'], 'berkas.exe', { type: '' }));
    expect(f.type).toBe('');
    expect(periksaBerkasFoto(f)).toMatch(/JPG atau PNG/);
  });
});
