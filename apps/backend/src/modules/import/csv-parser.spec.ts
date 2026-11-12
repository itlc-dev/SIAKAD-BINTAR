import { CsvError, CsvStreamParser } from './csv-parser';

function urai(...potongan: string[]): string[][] {
  const hasil: string[][] = [];
  const p = new CsvStreamParser((cells) => hasil.push(cells));
  for (const t of potongan) p.write(t);
  p.end();
  return hasil;
}

describe('CsvStreamParser', () => {
  it('membaca baris sederhana dengan pemisah koma, CRLF, dan tanpa baris baru di akhir', () => {
    expect(urai('a,b,c\r\n1,2,3\r\n4,5,6')).toEqual([['a', 'b', 'c'], ['1', '2', '3'], ['4', '5', '6']]);
  });

  it('mengenali pemisah titik koma (Excel Indonesia) dan tab dari baris header', () => {
    expect(urai('nisn;nama\n1;Budi, S.\n')).toEqual([['nisn', 'nama'], ['1', 'Budi, S.']]);
    expect(urai('nisn\tnama\n1\tBudi\n')).toEqual([['nisn', 'nama'], ['1', 'Budi']]);
  });

  it('membuang BOM UTF-8 di awal berkas', () => {
    expect(urai('\uFEFFnisn,nama\n1,Budi')).toEqual([['nisn', 'nama'], ['1', 'Budi']]);
  });

  it('sel berkutip: pemisah, baris baru, dan kutip ganda di dalamnya', () => {
    expect(urai('a,b\n"x,y","baris1\nbaris2"\n"dia bilang ""halo""",z\n')).toEqual([
      ['a', 'b'], ['x,y', 'baris1\nbaris2'], ['dia bilang "halo"', 'z'],
    ]);
  });

  it('sel kosong dipertahankan dan baris kosong dilewati', () => {
    expect(urai('a,b,c\n\n1,,3\n,,\n\n')).toEqual([['a', 'b', 'c'], ['1', '', '3'], ['', '', '']]);
    expect(urai('a,b\n"",x\n')).toEqual([['a', 'b'], ['', 'x']]);
  });

  it('tahan terhadap pemotongan di mana pun, termasuk di tengah kutip dan di antara CR dan LF', () => {
    const teks = 'nisn,nama,ket\r\n1,"Bu""di","a\r\nb"\r\n2,Sari,\r\n';
    const utuh = urai(teks);
    for (let i = 1; i < teks.length; i++) expect(urai(teks.slice(0, i), teks.slice(i))).toEqual(utuh);
    for (let i = 0; i < teks.length; i++) expect(urai(...teks.split('').slice(0, i), teks.slice(i))).toEqual(utuh);
    expect(utuh).toEqual([['nisn', 'nama', 'ket'], ['1', 'Bu"di', 'a\r\nb'], ['2', 'Sari', '']]);
  });

  /** Nomor baris fisik tiap rekaman, untuk teks yang dipotong-potong sesuai `potongan`. */
  function nomor(...potongan: string[]): number[] {
    const hasil: number[] = [];
    const p = new CsvStreamParser((_c, n) => hasil.push(n));
    for (const t of potongan) p.write(t);
    p.end();
    return hasil;
  }

  it('nomor baris = baris fisik di berkas (header = 1): baris kosong yang dilewati ikut dihitung (BUG-021)', () => {
    expect(nomor('a\n\n1\n2\n')).toEqual([1, 3, 4]);
    expect(nomor('a\r\n\r\n\r\n1\r\n2')).toEqual([1, 4, 5]);
    expect(nomor('a\r\r1\r')).toEqual([1, 3]);
  });

  it('nomor baris: sel berkutip berisi baris baru menghabiskan beberapa baris fisik (BUG-021)', () => {
    // Rekaman kedua mulai di baris 2 dan berakhir di baris 4; rekaman ketiga di baris 5.
    expect(nomor('a,b\n1,"x\r\ny\nz"\n2,w\n')).toEqual([1, 2, 5]);
  });

  it('nomor baris tidak berubah oleh pemotongan di mana pun, termasuk di antara CR dan LF', () => {
    const teks = 'nisn,nama,ket\r\n\r\n1,"Bu""di","a\r\nb"\r\n\r\n2,Sari,\r\n';
    const utuh = nomor(teks);
    expect(utuh).toEqual([1, 3, 6]);
    for (let i = 1; i < teks.length; i++) expect(nomor(teks.slice(0, i), teks.slice(i))).toEqual(utuh);
    for (let i = 0; i < teks.length; i++) expect(nomor(...teks.split('').slice(0, i), teks.slice(i))).toEqual(utuh);
  });

  it('kutip yang tidak ditutup sampai akhir berkas ditolak', () => {
    expect(() => urai('a,b\n1,"tidak ditutup\n2,3')).toThrow(CsvError);
  });

  it('berkas kosong atau hanya spasi baris tidak menghasilkan baris', () => {
    expect(urai('')).toEqual([]);
    expect(urai('\n\r\n')).toEqual([]);
  });
});
