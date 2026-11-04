import { bersihkanUsername, pilihUsername, POLA_USERNAME, usernameDariEmail } from './username';

describe('aturan username (KEP-06)', () => {
  it('mengambil prefix email dan membersihkannya', () => {
    expect(usernameDariEmail('Yosua.V@Gmail.com')).toBe('yosua.v');
    expect(usernameDariEmail('bu guru+tag@x.id')).toBe('buguru');
    expect(usernameDariEmail('budi+sekolah@x.id')).toBe('budi');
  });

  it('memakai prefix bila bebas, lalu prefix2, prefix3 saat bentrok', () => {
    const ada = new Set<string>();
    const dipilih = [1, 2, 3].map(() => {
      const u = pilihUsername('budi', ada);
      ada.add(u);
      return u;
    });
    expect(dipilih).toEqual(['budi', 'budi2', 'budi3']);
  });

  it('melewati celah angka dan menolak dasar yang terlalu pendek', () => {
    expect(pilihUsername('budi', new Set(['budi', 'budi2', 'budi4']))).toBe('budi3');
    expect(() => pilihUsername('ab', new Set())).toThrow(/terlalu pendek/);
  });

  it('hasil selalu lolos POLA_USERNAME (maks 50 karakter) walau dasarnya panjang', () => {
    const u = pilihUsername('x'.repeat(80), new Set(['x'.repeat(45)]));
    expect(u).toBe(`${'x'.repeat(45)}2`);
    expect(POLA_USERNAME.test(u)).toBe(true);
    expect(bersihkanUsername('  __Aneh!!  ')).toBe('aneh');
  });
});
